import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

export const TABLES = {
  COLLECTION_POINTS: process.env.COLLECTION_POINTS_TABLE || "CollectionPoints",
  SHELTERS: process.env.SHELTERS_TABLE || "Shelters",
  CLAIMS: process.env.CLAIMS_TABLE || "Claims",
};

/**
 * Resolves the DynamoDB endpoint for SAM Local containers, host scripts, or AWS cloud.
 */
export function resolveDynamoEndpoint(endpointOverride) {
  if (endpointOverride) return endpointOverride;
  if (process.env.DYNAMODB_ENDPOINT) return process.env.DYNAMODB_ENDPOINT;
  if (process.env.AWS_SAM_LOCAL === "true") return "http://dynamodb-local:8000";
  return undefined;
}

/**
 * Creates configured DynamoDB low-level and Document clients.
 */
export function createDynamoClients(endpointOverride) {
  const endpoint = resolveDynamoEndpoint(endpointOverride);
  const config = endpoint
    ? {
        endpoint,
        region: "ap-south-1",
        credentials: {
          accessKeyId: "local",
          secretAccessKey: "local",
        },
      }
    : {};

  const client = new DynamoDBClient(config);
  const docClient = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });

  return { client, docClient, endpoint };
}

export const { client: dynamoClient, docClient } = createDynamoClients();

/**
 * Scans an entire DynamoDB table cleanly across any pagination boundaries.
 */
export async function scanAll(tableName, client = docClient) {
  const items = [];
  let exclusiveStartKey;

  do {
    const result = await client.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    if (result.Items?.length) {
      items.push(...result.Items);
    }
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return items;
}
