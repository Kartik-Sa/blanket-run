import { BatchWriteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { scanAll } from "./dynamo.mjs";

export function buildSeedDataset(now = new Date()) {
  const iso = (offsetMinutes = 0) =>
    new Date(now.getTime() + offsetMinutes * 60_000).toISOString();

  const collectionPoints = [
    {
      pointId: "cp-sector-17-hub",
      name: "Sector 17 Hub",
      area: "Sector 17 Plaza, Chandigarh",
      itemType: "Heavy Wool Blankets",
      availableQty: 25,
      updatedAt: iso(-30),
    },
    {
      pointId: "cp-sector-15-express",
      name: "Sector 15 Express Bundle",
      area: "Sector 15 Market, Chandigarh",
      itemType: "Heavy Wool Blankets",
      availableQty: 5,
      updatedAt: iso(-20),
    },
    {
      pointId: "cp-pgi-sector-12",
      name: "PGI Sector 12 Relief Desk",
      area: "PGI Chowk, Sector 12",
      itemType: "Thermal Kits",
      availableQty: 18,
      updatedAt: iso(-15),
    },
    {
      pointId: "cp-industrial-depot",
      name: "Industrial Area Phase-1 Depot",
      area: "Phase 1, Chandigarh",
      itemType: "Quilted Winter Jackets",
      availableQty: 14,
      updatedAt: iso(-10),
    },
  ];

  const shelters = [
    {
      shelterId: "sh-civil-hospital",
      name: "Civil Hospital Night Shelter",
      area: "Sector 16 Civil Hospital Gate",
      itemType: "Heavy Wool Blankets",
      neededQty: 30,
      fulfilledQty: 10,
      urgency: "CRITICAL",
      updatedAt: iso(-25),
    },
    {
      shelterId: "sh-isbt-rain-basera",
      name: "ISBT Rain Basera",
      area: "Sector 17 Bus Terminus",
      itemType: "Heavy Wool Blankets",
      neededQty: 25,
      fulfilledQty: 5,
      urgency: "CRITICAL",
      updatedAt: iso(-18),
    },
    {
      shelterId: "sh-railway-station",
      name: "Railway Station Shelter",
      area: "Platform 1 Waiting Hall",
      itemType: "Thermal Kits",
      neededQty: 20,
      fulfilledQty: 6,
      urgency: "NEEDED_TODAY",
      updatedAt: iso(-12),
    },
    {
      shelterId: "sh-sector-22-hall",
      name: "Sector 22 Community Hall",
      area: "Sector 22C Park Pavilion",
      itemType: "Heavy Wool Blankets",
      neededQty: 15,
      fulfilledQty: 5,
      urgency: "NEEDED_TODAY",
      updatedAt: iso(-8),
    },
  ];

  const claims = [
    {
      claimId: "clm-demo-1",
      pointId: "cp-sector-17-hub",
      pointName: "Sector 17 Hub",
      itemType: "Heavy Wool Blankets",
      shelterId: "sh-civil-hospital",
      shelterName: "Civil Hospital Night Shelter",
      volunteerName: "Aarav Sharma",
      qty: 10,
      status: "DELIVERED",
      needsRedirect: false,
      redirectReason: "",
      createdAt: iso(-55),
      updatedAt: iso(-25),
    },
    {
      claimId: "clm-demo-2",
      pointId: "cp-sector-17-hub",
      pointName: "Sector 17 Hub",
      itemType: "Heavy Wool Blankets",
      shelterId: "sh-isbt-rain-basera",
      shelterName: "ISBT Rain Basera",
      volunteerName: "Priya Nair",
      qty: 5,
      status: "PICKED_UP",
      needsRedirect: false,
      redirectReason: "",
      createdAt: iso(-20),
      updatedAt: iso(-10),
    },
    {
      claimId: "clm-demo-3",
      pointId: "cp-pgi-sector-12",
      pointName: "PGI Sector 12 Relief Desk",
      itemType: "Thermal Kits",
      shelterId: "sh-railway-station",
      shelterName: "Railway Station Shelter",
      volunteerName: "Rohan Verma",
      qty: 6,
      status: "DELIVERED",
      needsRedirect: false,
      redirectReason: "",
      createdAt: iso(-40),
      updatedAt: iso(-12),
    },
    {
      claimId: "clm-demo-4",
      pointId: "cp-sector-17-hub",
      pointName: "Sector 17 Hub",
      itemType: "Heavy Wool Blankets",
      shelterId: "sh-sector-22-hall",
      shelterName: "Sector 22 Community Hall",
      volunteerName: "Meera Kapoor",
      qty: 5,
      status: "DELIVERED",
      needsRedirect: false,
      redirectReason: "",
      createdAt: iso(-35),
      updatedAt: iso(-8),
    },
  ];

  return { collectionPoints, shelters, claims };
}

async function clearTable(docClient, tableName, keyName) {
  const existing = await scanAll(tableName, docClient);
  if (!existing.length) return 0;

  for (let i = 0; i < existing.length; i += 25) {
    const chunk = existing.slice(i, i + 25);
    await docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [tableName]: chunk.map((item) => ({
            DeleteRequest: { Key: { [keyName]: item[keyName] } },
          })),
        },
      })
    );
  }
  return existing.length;
}

async function putItems(docClient, tableName, items) {
  for (const item of items) {
    await docClient.send(
      new PutCommand({
        TableName: tableName,
        Item: item,
      })
    );
  }
}

export async function resetAndSeedTables(docClient, tables) {
  await Promise.all([
    clearTable(docClient, tables.COLLECTION_POINTS, "pointId"),
    clearTable(docClient, tables.SHELTERS, "shelterId"),
    clearTable(docClient, tables.CLAIMS, "claimId"),
  ]);

  const dataset = buildSeedDataset();
  await Promise.all([
    putItems(docClient, tables.COLLECTION_POINTS, dataset.collectionPoints),
    putItems(docClient, tables.SHELTERS, dataset.shelters),
    putItems(docClient, tables.CLAIMS, dataset.claims),
  ]);

  return dataset;
}

export async function seedIfEmpty(docClient, tables) {
  const [points, shelters, claims] = await Promise.all([
    scanAll(tables.COLLECTION_POINTS, docClient),
    scanAll(tables.SHELTERS, docClient),
    scanAll(tables.CLAIMS, docClient),
  ]);

  if (points.length > 0 || shelters.length > 0 || claims.length > 0) {
    return {
      seeded: false,
      counts: {
        collectionPoints: points.length,
        shelters: shelters.length,
        claims: claims.length,
      },
    };
  }

  const dataset = buildSeedDataset();
  await Promise.all([
    putItems(docClient, tables.COLLECTION_POINTS, dataset.collectionPoints),
    putItems(docClient, tables.SHELTERS, dataset.shelters),
    putItems(docClient, tables.CLAIMS, dataset.claims),
  ]);

  return {
    seeded: true,
    counts: {
      collectionPoints: dataset.collectionPoints.length,
      shelters: dataset.shelters.length,
      claims: dataset.claims.length,
    },
  };
}
