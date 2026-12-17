import { scanAll, TABLES } from "../lib/dynamo.mjs";
import { HttpError, ok, serverError } from "../lib/http.mjs";
import {
  ACTIVE_CLAIM_STATUSES,
  getSuggestedAlternates,
  sortClaims,
  sortShelters,
} from "../lib/reliefLogic.mjs";

export async function handler() {
  try {
    const [rawPoints, rawShelters, rawClaims] = await Promise.all([
      scanAll(TABLES.COLLECTION_POINTS),
      scanAll(TABLES.SHELTERS),
      scanAll(TABLES.CLAIMS),
    ]);

    const collectionPoints = [...rawPoints].sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""))
    );
    const shelters = sortShelters(rawShelters);
    const claims = sortClaims(rawClaims).map((claim) =>
      claim.needsRedirect || ACTIVE_CLAIM_STATUSES.has(claim.status)
        ? {
            ...claim,
            suggestedAlternates: getSuggestedAlternates(
              shelters,
              claim.itemType,
              claim.shelterId
            ),
          }
        : claim
    );

    const summary = {
      totalAvailableQty: collectionPoints.reduce((s, p) => s + (p.availableQty || 0), 0),
      totalNeededRemaining: shelters.reduce(
        (s, sh) =>
          sh.urgency === "FULFILLED"
            ? s
            : s + Math.max(0, (sh.neededQty || 0) - (sh.fulfilledQty || 0)),
        0
      ),
      totalDeliveredQty: shelters.reduce((s, sh) => s + (sh.fulfilledQty || 0), 0),
      activeRunsCount: claims.filter((c) => ACTIVE_CLAIM_STATUSES.has(c.status)).length,
      inTransitQty: claims
        .filter((c) => ACTIVE_CLAIM_STATUSES.has(c.status))
        .reduce((s, c) => s + (c.qty || 0), 0),
      redirectAlertsCount: claims.filter(
        (c) => ACTIVE_CLAIM_STATUSES.has(c.status) && c.needsRedirect
      ).length,
      criticalSheltersCount: shelters.filter((s) => s.urgency === "CRITICAL").length,
    };

    return ok({
      collectionPoints,
      shelters,
      claims,
      summary,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return serverError(err);
    }
    return serverError(err);
  }
}
