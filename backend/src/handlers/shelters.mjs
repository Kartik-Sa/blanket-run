import { GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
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
  getSuggestedAlternates,
  reconcileShelterRedirects,
  sortShelters,
  URGENCY_LEVELS,
} from "../lib/reliefLogic.mjs";

export async function handler(event) {
  try {
    const { method, pathParameters } = getRouteInfo(event);

    if (method === "GET") {
      const shelters = sortShelters(await scanAll(TABLES.SHELTERS));
      return ok({ shelters });
    }

    if (method === "POST") {
      const body = parseBody(event);
      const name = String(body.name || "").trim();
      const area = String(body.area || "").trim();
      const itemType = String(body.itemType || "Heavy Wool Blankets").trim();
      const neededQty = Number(body.neededQty);
      const urgency = String(body.urgency || "NEEDED_TODAY").trim();

      if (!name || !area || !itemType) {
        return badRequest("name, area, and itemType are required.");
      }
      if (!Number.isInteger(neededQty) || neededQty < 1) {
        return badRequest("neededQty must be a positive integer.");
      }
      if (!URGENCY_LEVELS.includes(urgency)) {
        return badRequest(`urgency must be one of: ${URGENCY_LEVELS.join(", ")}`);
      }

      const item = {
        shelterId: body.shelterId ? String(body.shelterId).trim() : slugifyId("sh", name),
        name,
        area,
        itemType,
        neededQty,
        fulfilledQty: 0,
        urgency,
        updatedAt: new Date().toISOString(),
      };

      await docClient.send(
        new PutCommand({
          TableName: TABLES.SHELTERS,
          Item: item,
          ConditionExpression: "attribute_not_exists(shelterId)",
        })
      );

      return created({ shelter: item });
    }

    if (method === "PATCH") {
      const shelterId = pathParameters.shelterId;
      if (!shelterId) {
        return badRequest("shelterId path parameter is required.");
      }

      const body = parseBody(event);
      const existingRes = await docClient.send(
        new GetCommand({
          TableName: TABLES.SHELTERS,
          Key: { shelterId },
        })
      );
      const existing = existingRes.Item;
      if (!existing) {
        return notFound(`Shelter '${shelterId}' not found.`);
      }

      const nextNeededQty =
        body.neededQty !== undefined ? Number(body.neededQty) : existing.neededQty;
      if (!Number.isInteger(nextNeededQty) || nextNeededQty < 0) {
        return badRequest("neededQty must be a non-negative integer.");
      }

      let nextUrgency =
        body.urgency !== undefined ? String(body.urgency).trim() : existing.urgency;
      if (!URGENCY_LEVELS.includes(nextUrgency)) {
        return badRequest(`urgency must be one of: ${URGENCY_LEVELS.join(", ")}`);
      }
      if (
        body.urgency === undefined &&
        (existing.fulfilledQty || 0) >= nextNeededQty &&
        nextNeededQty > 0
      ) {
        nextUrgency = "FULFILLED";
      }

      const nextItemType =
        body.itemType !== undefined ? String(body.itemType).trim() : existing.itemType;
      if (!nextItemType) {
        return badRequest("itemType cannot be empty.");
      }

      const nextName =
        body.name !== undefined ? String(body.name).trim() : existing.name;
      const nextArea =
        body.area !== undefined ? String(body.area).trim() : existing.area;
      if (!nextName || !nextArea) {
        return badRequest("name and area cannot be empty.");
      }

      const now = new Date().toISOString();
      const updatedRes = await docClient.send(
        new UpdateCommand({
          TableName: TABLES.SHELTERS,
          Key: { shelterId },
          UpdateExpression:
            "SET #name = :name, area = :area, itemType = :itemType, neededQty = :neededQty, urgency = :urgency, updatedAt = :now",
          ExpressionAttributeNames: { "#name": "name" },
          ExpressionAttributeValues: {
            ":name": nextName,
            ":area": nextArea,
            ":itemType": nextItemType,
            ":neededQty": nextNeededQty,
            ":urgency": nextUrgency,
            ":now": now,
          },
          ReturnValues: "ALL_NEW",
        })
      );

      const updatedShelter = updatedRes.Attributes;
      const [allClaims, allShelters] = await Promise.all([
        scanAll(TABLES.CLAIMS),
        scanAll(TABLES.SHELTERS),
      ]);

      const reconciliation = await reconcileShelterRedirects(
        docClient,
        TABLES.CLAIMS,
        updatedShelter,
        allClaims
      );
      const suggestedAlternates = getSuggestedAlternates(
        allShelters,
        updatedShelter.itemType,
        shelterId
      );

      return ok({
        shelter: updatedShelter,
        reconciliation,
        suggestedAlternates,
      });
    }

    return badRequest(`Unsupported method: ${method}`);
  } catch (err) {
    if (err instanceof HttpError) {
      return badRequest(err.message, err.details);
    }
    if (err.name === "ConditionalCheckFailedException") {
      return conflict("Shelter already exists.");
    }
    return serverError(err);
  }
}
