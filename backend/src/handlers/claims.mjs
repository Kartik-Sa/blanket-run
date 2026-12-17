import {
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, scanAll, TABLES } from "../lib/dynamo.mjs";
import {
  badRequest,
  conflict,
  created,
  getRouteInfo,
  HttpError,
  notFound,
  ok,
  parseBody,
  serverError,
  slugifyId,
} from "../lib/http.mjs";
import {
  ACTIVE_CLAIM_STATUSES,
  reconcileShelterRedirects,
  sortClaims,
} from "../lib/reliefLogic.mjs";

export async function handler(event) {
  try {
    const { method, pathParameters } = getRouteInfo(event);

    if (method === "GET") {
      const claims = sortClaims(await scanAll(TABLES.CLAIMS));
      return ok({ claims });
    }

    if (method === "POST") {
      const body = parseBody(event);
      const pointId = String(body.pointId || "").trim();
      const shelterId = String(body.shelterId || "").trim();
      const volunteerName = String(body.volunteerName || "").trim();
      const qty = Number(body.qty);

      if (!pointId || !shelterId || !volunteerName) {
        return badRequest("pointId, shelterId, and volunteerName are required.");
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        return badRequest("qty must be a positive integer.");
      }

      const [pointRes, shelterRes] = await Promise.all([
        docClient.send(
          new GetCommand({ TableName: TABLES.COLLECTION_POINTS, Key: { pointId } })
        ),
        docClient.send(
          new GetCommand({ TableName: TABLES.SHELTERS, Key: { shelterId } })
        ),
      ]);

      const point = pointRes.Item;
      const shelter = shelterRes.Item;
      if (!point) return notFound(`Collection point '${pointId}' not found.`);
      if (!shelter) return notFound(`Shelter '${shelterId}' not found.`);
      if (shelter.urgency === "FULFILLED") {
        return badRequest(
          `Shelter '${shelter.name}' is already FULFILLED. Choose a shelter with active need.`
        );
      }

      const now = new Date().toISOString();
      const claim = {
        claimId: slugifyId("clm", volunteerName),
        pointId: point.pointId,
        pointName: point.name,
        itemType: point.itemType,
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        volunteerName,
        qty,
        status: "CLAIMED",
        needsRedirect: false,
        redirectReason: "",
        createdAt: now,
        updatedAt: now,
      };

      try {
        await docClient.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Update: {
                  TableName: TABLES.COLLECTION_POINTS,
                  Key: { pointId },
                  UpdateExpression:
                    "SET availableQty = availableQty - :qty, updatedAt = :now",
                  ConditionExpression:
                    "attribute_exists(pointId) AND availableQty >= :qty",
                  ExpressionAttributeValues: {
                    ":qty": qty,
                    ":now": now,
                  },
                },
              },
              {
                Put: {
                  TableName: TABLES.CLAIMS,
                  Item: claim,
                  ConditionExpression: "attribute_not_exists(claimId)",
                },
              },
            ],
          })
        );
      } catch (err) {
        const isCondFailed =
          err.name === "TransactionCanceledException" &&
          err.CancellationReasons?.some((r) => r.Code === "ConditionalCheckFailed");

        if (isCondFailed) {
          const freshPoint = await docClient.send(
            new GetCommand({ TableName: TABLES.COLLECTION_POINTS, Key: { pointId } })
          );
          const remainingQty = freshPoint.Item?.availableQty ?? 0;
          return conflict({
            error: "CONFLICT",
            message: "Double-claim prevented by DynamoDB ConditionExpression.",
            remainingQty,
          });
        }
        throw err;
      }

      return created({ claim });
    }

    if (method === "PATCH") {
      const claimId = pathParameters.claimId;
      if (!claimId) {
        return badRequest("claimId path parameter is required.");
      }

      const body = parseBody(event);
      const action = String(body.action || body.status || "").trim().toUpperCase();
      if (!action) {
        return badRequest(
          "action is required (PICKED_UP, DELIVERED, RELEASED, FLAG_REDIRECT, REDIRECT)."
        );
      }

      const claimRes = await docClient.send(
        new GetCommand({ TableName: TABLES.CLAIMS, Key: { claimId } })
      );
      const claim = claimRes.Item;
      if (!claim) return notFound(`Claim '${claimId}' not found.`);

      const now = new Date().toISOString();

      if (action === "PICKED_UP") {
        try {
          const updated = await docClient.send(
            new UpdateCommand({
              TableName: TABLES.CLAIMS,
              Key: { claimId },
              UpdateExpression: "SET #st = :pickedUp, updatedAt = :now",
              ConditionExpression: "#st = :claimed",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":pickedUp": "PICKED_UP",
                ":claimed": "CLAIMED",
                ":now": now,
              },
              ReturnValues: "ALL_NEW",
            })
          );
          return ok({ claim: updated.Attributes });
        } catch (err) {
          if (err.name === "ConditionalCheckFailedException") {
            return conflict(`Claim '${claimId}' cannot transition to PICKED_UP from ${claim.status}.`);
          }
          throw err;
        }
      }

      if (action === "DELIVERED") {
        if (!ACTIVE_CLAIM_STATUSES.has(claim.status)) {
          return conflict(`Claim '${claimId}' is already ${claim.status}.`);
        }

        const shelterRes = await docClient.send(
          new GetCommand({
            TableName: TABLES.SHELTERS,
            Key: { shelterId: claim.shelterId },
          })
        );
        const shelter = shelterRes.Item;
        if (!shelter) {
          return notFound(`Destination shelter '${claim.shelterId}' not found.`);
        }

        const expectedFulfilled = shelter.fulfilledQty || 0;
        const nextFulfilled = expectedFulfilled + claim.qty;
        const nextUrgency =
          nextFulfilled >= (shelter.neededQty || 0) ? "FULFILLED" : shelter.urgency;

        try {
          await docClient.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Update: {
                    TableName: TABLES.CLAIMS,
                    Key: { claimId },
                    UpdateExpression:
                      "SET #st = :delivered, needsRedirect = :falseVal, redirectReason = :empty, updatedAt = :now",
                    ConditionExpression: "#st IN (:claimed, :pickedUp)",
                    ExpressionAttributeNames: { "#st": "status" },
                    ExpressionAttributeValues: {
                      ":delivered": "DELIVERED",
                      ":claimed": "CLAIMED",
                      ":pickedUp": "PICKED_UP",
                      ":falseVal": false,
                      ":empty": "",
                      ":now": now,
                    },
                  },
                },
                {
                  Update: {
                    TableName: TABLES.SHELTERS,
                    Key: { shelterId: shelter.shelterId },
                    UpdateExpression:
                      "SET fulfilledQty = :nextFulfilled, urgency = :nextUrgency, updatedAt = :now",
                    ConditionExpression:
                      "attribute_exists(shelterId) AND fulfilledQty = :expectedFulfilled",
                    ExpressionAttributeValues: {
                      ":nextFulfilled": nextFulfilled,
                      ":nextUrgency": nextUrgency,
                      ":expectedFulfilled": expectedFulfilled,
                      ":now": now,
                    },
                  },
                },
              ],
            })
          );
        } catch (err) {
          if (err.name === "TransactionCanceledException") {
            return conflict("Concurrent update prevented delivery transition; please retry.");
          }
          throw err;
        }

        const updatedShelter = {
          ...shelter,
          fulfilledQty: nextFulfilled,
          urgency: nextUrgency,
          updatedAt: now,
        };
        const allClaims = await scanAll(TABLES.CLAIMS);
        await reconcileShelterRedirects(docClient, TABLES.CLAIMS, updatedShelter, allClaims);

        const freshClaim = await docClient.send(
          new GetCommand({ TableName: TABLES.CLAIMS, Key: { claimId } })
        );
        return ok({ claim: freshClaim.Item, shelter: updatedShelter });
      }

      if (action === "RELEASED") {
        try {
          await docClient.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Update: {
                    TableName: TABLES.CLAIMS,
                    Key: { claimId },
                    UpdateExpression:
                      "SET #st = :released, needsRedirect = :falseVal, redirectReason = :empty, updatedAt = :now",
                    ConditionExpression: "#st IN (:claimed, :pickedUp)",
                    ExpressionAttributeNames: { "#st": "status" },
                    ExpressionAttributeValues: {
                      ":released": "RELEASED",
                      ":claimed": "CLAIMED",
                      ":pickedUp": "PICKED_UP",
                      ":falseVal": false,
                      ":empty": "",
                      ":now": now,
                    },
                  },
                },
                {
                  Update: {
                    TableName: TABLES.COLLECTION_POINTS,
                    Key: { pointId: claim.pointId },
                    UpdateExpression:
                      "SET availableQty = availableQty + :qty, updatedAt = :now",
                    ConditionExpression: "attribute_exists(pointId)",
                    ExpressionAttributeValues: {
                      ":qty": claim.qty,
                      ":now": now,
                    },
                  },
                },
              ],
            })
          );
        } catch (err) {
          if (err.name === "TransactionCanceledException") {
            return conflict(`Claim '${claimId}' cannot be released from ${claim.status}.`);
          }
          throw err;
        }

        const freshClaim = await docClient.send(
          new GetCommand({ TableName: TABLES.CLAIMS, Key: { claimId } })
        );
        return ok({ claim: freshClaim.Item });
      }

      if (action === "FLAG_REDIRECT") {
        if (!ACTIVE_CLAIM_STATUSES.has(claim.status)) {
          return conflict(`Only active claims can be flagged for redirect.`);
        }
        const reason =
          String(body.redirectReason || "").trim() ||
          "Coordinator requested redirect to another shelter";

        const updated = await docClient.send(
          new UpdateCommand({
            TableName: TABLES.CLAIMS,
            Key: { claimId },
            UpdateExpression:
              "SET needsRedirect = :trueVal, redirectReason = :reason, updatedAt = :now",
            ExpressionAttributeValues: {
              ":trueVal": true,
              ":reason": reason,
              ":now": now,
            },
            ReturnValues: "ALL_NEW",
          })
        );
        return ok({ claim: updated.Attributes });
      }

      if (action === "REDIRECT") {
        if (!ACTIVE_CLAIM_STATUSES.has(claim.status)) {
          return conflict(`Only active claims can be redirected.`);
        }
        const targetShelterId = String(body.targetShelterId || "").trim();
        if (!targetShelterId) {
          return badRequest("targetShelterId is required for REDIRECT.");
        }
        if (targetShelterId === claim.shelterId) {
          return badRequest("targetShelterId must differ from the current shelterId.");
        }

        const targetRes = await docClient.send(
          new GetCommand({
            TableName: TABLES.SHELTERS,
            Key: { shelterId: targetShelterId },
          })
        );
        const targetShelter = targetRes.Item;
        if (!targetShelter) {
          return notFound(`Target shelter '${targetShelterId}' not found.`);
        }
        if (targetShelter.urgency === "FULFILLED") {
          return badRequest(`Target shelter '${targetShelter.name}' is already FULFILLED.`);
        }

        const updated = await docClient.send(
          new UpdateCommand({
            TableName: TABLES.CLAIMS,
            Key: { claimId },
            UpdateExpression:
              "SET shelterId = :sid, shelterName = :sname, needsRedirect = :falseVal, redirectReason = :empty, updatedAt = :now",
            ConditionExpression: "#st IN (:claimed, :pickedUp)",
            ExpressionAttributeNames: { "#st": "status" },
            ExpressionAttributeValues: {
              ":sid": targetShelter.shelterId,
              ":sname": targetShelter.name,
              ":falseVal": false,
              ":empty": "",
              ":claimed": "CLAIMED",
              ":pickedUp": "PICKED_UP",
              ":now": now,
            },
            ReturnValues: "ALL_NEW",
          })
        );
        return ok({ claim: updated.Attributes });
      }

      return badRequest(`Unknown claim action '${action}'.`);
    }

    return badRequest(`Unsupported method: ${method}`);
  } catch (err) {
    if (err instanceof HttpError) {
      return badRequest(err.message, err.details);
    }
    return serverError(err);
  }
}
