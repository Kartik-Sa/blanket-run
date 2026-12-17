import { docClient, TABLES } from "../lib/dynamo.mjs";
import { ok, serverError } from "../lib/http.mjs";
import { resetAndSeedTables } from "../lib/seedData.mjs";

export async function handler() {
  try {
    const dataset = await resetAndSeedTables(docClient, TABLES);
    return ok({
      ok: true,
      message: "Demo data reset and seeded.",
      counts: {
        collectionPoints: dataset.collectionPoints.length,
        shelters: dataset.shelters.length,
        claims: dataset.claims.length,
      },
    });
  } catch (err) {
    return serverError(err);
  }
}
