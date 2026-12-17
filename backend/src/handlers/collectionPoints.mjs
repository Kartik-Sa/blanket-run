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

export async function handler(event) {
  try {
    const { method, pathParameters } = getRouteInfo(event);

    if (method === "GET") {
      const points = await scanAll(TABLES.COLLECTION_POINTS);
      points.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      return ok({ collectionPoints: points });
    }

    if (method === "POST") {
      const body = parseBody(event);
      const name = String(body.name || "").trim();
      const area = String(body.area || "").trim();
      const itemType = String(body.itemType || "Heavy Wool Blankets").trim();
      const availableQty = Number(body.availableQty ?? 0);

      if (!name || !area || !itemType) {
        return badRequest("name, area, and itemType are required.");
      }
      if (!Number.isInteger(availableQty) || availableQty < 0) {
        return badRequest("availableQty must be a non-negative integer.");
      }

      const item = {
        pointId: body.pointId ? String(body.pointId).trim() : slugifyId("cp", name),
        name,
        area,
        itemType,
        availableQty,
        updatedAt: new Date().toISOString(),
      };

      await docClient.send(
        new PutCommand({
          TableName: TABLES.COLLECTION_POINTS,
          Item: item,
          ConditionExpression: "attribute_not_exists(pointId)",
        })
      );

      return created({ collectionPoint: item });
    }

    if (method === "PATCH") {
      const pointId = pathParameters.pointId;
      if (!pointId) {
        return badRequest("pointId path parameter is required.");
      }

      const body = parseBody(event);
      const existingRes = await docClient.send(
        new GetCommand({
          TableName: TABLES.COLLECTION_POINTS,
          Key: { pointId },
        })
      );
      if (!existingRes.Item) {
        return notFound(`Collection point '${pointId}' not found.`);
      }

      const now = new Date().toISOString();

      if (body.deltaQty !== undefined) {
        const deltaQty = Number(body.deltaQty);
        if (!Number.isInteger(deltaQty) || deltaQty === 0) {
          return badRequest("deltaQty must be a non-zero integer.");
        }

        try {
          const updated = await docClient.send(
            new UpdateCommand({
              TableName: TABLES.COLLECTION_POINTS,
              Key: { pointId },
              UpdateExpression:
                "SET availableQty = availableQty + :delta, updatedAt = :now",
              ConditionExpression:
                deltaQty < 0
                  ? "attribute_exists(pointId) AND availableQty >= :required"
                  : "attribute_exists(pointId)",
              ExpressionAttributeValues: {
                ":delta": deltaQty,
                ":now": now,
                ...(deltaQty < 0 ? { ":required": Math.abs(deltaQty) } : {}),
              },
              ReturnValues: "ALL_NEW",
            })
          );
          return ok({ collectionPoint: updated.Attributes });
        } catch (err) {
          if (err.name === "ConditionalCheckFailedException") {
            return conflict("Insufficient stock for requested negative adjustment.");
          }
          throw err;
        }
      }

      const sets = ["updatedAt = :now"];
      const values = { ":now": now };
      const names = {};

      if (body.availableQty !== undefined) {
        const qty = Number(body.availableQty);
        if (!Number.isInteger(qty) || qty < 0) {
          return badRequest("availableQty must be a non-negative integer.");
        }
        sets.push("availableQty = :qty");
        values[":qty"] = qty;
      }
      if (body.name !== undefined) {
        const name = String(body.name).trim();
        if (!name) return badRequest("name cannot be empty.");
        names["#name"] = "name";
        sets.push("#name = :name");
        values[":name"] = name;
      }
      if (body.area !== undefined) {
        const area = String(body.area).trim();
        if (!area) return badRequest("area cannot be empty.");
        sets.push("area = :area");
        values[":area"] = area;
      }
      if (body.itemType !== undefined) {
        const itemType = String(body.itemType).trim();
        if (!itemType) return badRequest("itemType cannot be empty.");
        sets.push("itemType = :itemType");
        values[":itemType"] = itemType;
      }

      const updated = await docClient.send(
        new UpdateCommand({
          TableName: TABLES.COLLECTION_POINTS,
          Key: { pointId },
          UpdateExpression: `SET ${sets.join(", ")}`,
          ExpressionAttributeValues: values,
          ...(Object.keys(names).length ? { ExpressionAttributeNames: names } : {}),
          ReturnValues: "ALL_NEW",
        })
      );

      return ok({ collectionPoint: updated.Attributes });
    }

    return badRequest(`Unsupported method: ${method}`);
  } catch (err) {
    if (err instanceof HttpError) {
      return badRequest(err.message, err.details);
    }
    if (err.name === "ConditionalCheckFailedException") {
      return conflict("Collection point already exists.");
    }
    return serverError(err);
  }
}
