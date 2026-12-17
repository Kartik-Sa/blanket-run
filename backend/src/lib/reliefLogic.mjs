import { UpdateCommand } from "@aws-sdk/lib-dynamodb";

export const URGENCY_LEVELS = ["CRITICAL", "NEEDED_TODAY", "FULFILLED"];
export const URGENCY_ORDER = {
  CRITICAL: 0,
  NEEDED_TODAY: 1,
  FULFILLED: 2,
};

export const ACTIVE_CLAIM_STATUSES = new Set(["CLAIMED", "PICKED_UP"]);
const AUTO_REDIRECT_PREFIXES = ["Shelter marked FULFILLED", "Excess supply:"];

export function sortShelters(shelters) {
  return [...shelters].sort((a, b) => {
    const urgDiff = (URGENCY_ORDER[a.urgency] ?? 9) - (URGENCY_ORDER[b.urgency] ?? 9);
    if (urgDiff !== 0) return urgDiff;
    const remA = Math.max(0, (a.neededQty || 0) - (a.fulfilledQty || 0));
    const remB = Math.max(0, (b.neededQty || 0) - (b.fulfilledQty || 0));
    if (remB !== remA) return remB - remA;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
}

export function sortClaims(claims) {
  return [...claims].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

/**
 * Returns open alternate shelters that still need supplies, prioritizing exact itemType matches.
 */
export function getSuggestedAlternates(shelters, itemType, excludeShelterId) {
  return sortShelters(
    shelters.filter((s) => {
      if (s.shelterId === excludeShelterId) return false;
      if (s.urgency === "FULFILLED") return false;
      return Math.max(0, (s.neededQty || 0) - (s.fulfilledQty || 0)) > 0;
    })
  )
    .sort((a, b) => {
      const aMatch = a.itemType === itemType ? 0 : 1;
      const bMatch = b.itemType === itemType ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return 0;
    })
    .map((s) => ({
      shelterId: s.shelterId,
      name: s.name,
      area: s.area,
      itemType: s.itemType,
      neededQty: s.neededQty,
      fulfilledQty: s.fulfilledQty,
      remainingNeed: Math.max(0, s.neededQty - s.fulfilledQty),
      urgency: s.urgency,
    }));
}

/**
 * Reconciles active (CLAIMED / PICKED_UP) claims for a shelter whenever neededQty,
 * fulfilledQty, or urgency changes. Flags excess claims with needsRedirect = true when
 * fulfilledQty + totalInTransitQty > neededQty or urgency === "FULFILLED".
 */
export async function reconcileShelterRedirects(docClient, claimsTable, shelter, allClaims) {
  const activeClaims = allClaims
    .filter((c) => c.shelterId === shelter.shelterId && ACTIVE_CLAIM_STATUSES.has(c.status))
    .sort((a, b) => {
      // Keep PICKED_UP runs first (already physically in transit), then earliest claims
      if (a.status !== b.status) {
        return a.status === "PICKED_UP" ? -1 : 1;
      }
      return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    });

  const totalInTransitQty = activeClaims.reduce((sum, c) => sum + (c.qty || 0), 0);
  const isFulfilled = shelter.urgency === "FULFILLED";
  const allowedInTransit = isFulfilled
    ? 0
    : Math.max(0, (shelter.neededQty || 0) - (shelter.fulfilledQty || 0));
  const hasExcessSupply =
    isFulfilled || (shelter.fulfilledQty || 0) + totalInTransitQty > (shelter.neededQty || 0);

  let keptQty = 0;
  const flaggedClaimIds = [];
  const clearedClaimIds = [];
  const now = new Date().toISOString();

  for (const claim of activeClaims) {
    const qty = claim.qty || 0;
    const fitsCapacity = !isFulfilled && keptQty + qty <= allowedInTransit;

    if (hasExcessSupply && !fitsCapacity) {
      const reason = isFulfilled
        ? `Shelter marked FULFILLED (${shelter.name} no longer needs supplies)`
        : `Excess supply: ${shelter.fulfilledQty} delivered + ${totalInTransitQty} in-transit exceeds ${shelter.neededQty} needed`;

      if (!claim.needsRedirect || claim.redirectReason !== reason) {
        await docClient.send(
          new UpdateCommand({
            TableName: claimsTable,
            Key: { claimId: claim.claimId },
            UpdateExpression:
              "SET needsRedirect = :trueVal, redirectReason = :reason, updatedAt = :now",
            ExpressionAttributeValues: {
              ":trueVal": true,
              ":reason": reason,
              ":now": now,
            },
          })
        );
      }
      flaggedClaimIds.push(claim.claimId);
    } else {
      keptQty += qty;
      const wasAutoFlagged =
        claim.needsRedirect &&
        AUTO_REDIRECT_PREFIXES.some((prefix) => String(claim.redirectReason || "").startsWith(prefix));

      if (wasAutoFlagged) {
        await docClient.send(
          new UpdateCommand({
            TableName: claimsTable,
            Key: { claimId: claim.claimId },
            UpdateExpression:
              "SET needsRedirect = :falseVal, redirectReason = :empty, updatedAt = :now",
            ExpressionAttributeValues: {
              ":falseVal": false,
              ":empty": "",
              ":now": now,
            },
          })
        );
        clearedClaimIds.push(claim.claimId);
      }
    }
  }

  return {
    totalInTransitQty,
    flaggedClaimIds,
    clearedClaimIds,
  };
}
