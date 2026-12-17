import {
  CreateTableCommand,
  DescribeTableCommand,
  ListTablesCommand,
} from "@aws-sdk/client-dynamodb";
import { createDynamoClients, TABLES } from "../src/lib/dynamo.mjs";
import { resetAndSeedTables, seedIfEmpty } from "../src/lib/seedData.mjs";

const endpoint = process.env.DYNAMODB_ENDPOINT || "http://localhost:8000";
const resetFlag = process.argv.includes("--reset");

const TABLE_DEFINITIONS = [
  { TableName: TABLES.COLLECTION_POINTS, KeyName: "pointId" },
  { TableName: TABLES.SHELTERS, KeyName: "shelterId" },
  { TableName: TABLES.CLAIMS, KeyName: "claimId" },
];

async function waitForTableActive(client, tableName) {
  for (let i = 0; i < 20; i += 1) {
    const res = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (res.Table?.TableStatus === "ACTIVE") return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for table ${tableName} to become ACTIVE.`);
}

async function ensureTables(client) {
  const listed = await client.send(new ListTablesCommand({}));
  const existing = new Set(listed.TableNames || []);

  for (const def of TABLE_DEFINITIONS) {
    if (existing.has(def.TableName)) {
      console.log(`[ok] Table '${def.TableName}' already exists.`);
      continue;
    }

    await client.send(
      new CreateTableCommand({
        TableName: def.TableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [{ AttributeName: def.KeyName, AttributeType: "S" }],
        KeySchema: [{ AttributeName: def.KeyName, KeyType: "HASH" }],
      })
    );
    await waitForTableActive(client, def.TableName);
    console.log(`[created] Table '${def.TableName}' (PK: ${def.KeyName}).`);
  }
}

async function main() {
  console.log(`Connecting to DynamoDB Local at ${endpoint} (region: ap-south-1)...`);
  const { client, docClient } = createDynamoClients(endpoint);

  await ensureTables(client);

  if (resetFlag) {
    const dataset = await resetAndSeedTables(docClient, TABLES);
    console.log(
      `[reset] Seeded ${dataset.collectionPoints.length} collection points, ${dataset.shelters.length} shelters, ${dataset.claims.length} claims.`
    );
  } else {
    const result = await seedIfEmpty(docClient, TABLES);
    if (result.seeded) {
      console.log(
        `[seeded] Inserted ${result.counts.collectionPoints} collection points, ${result.counts.shelters} shelters, ${result.counts.claims} claims.`
      );
    } else {
      console.log(
        `[skip] Tables already contain data (${result.counts.collectionPoints} points, ${result.counts.shelters} shelters, ${result.counts.claims} claims). Use --reset to re-seed.`
      );
    }
  }
}

main().catch((err) => {
  console.error("Failed to initialize local DynamoDB:", err);
  process.exit(1);
});
