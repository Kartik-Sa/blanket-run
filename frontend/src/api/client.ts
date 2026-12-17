import type {
  Claim,
  CollectionPoint,
  OverviewResponse,
  Shelter,
  UrgencyLevel,
} from "../types/domain";

export const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const msg =
      typeof data.message === "string"
        ? data.message
        : `Request failed with status ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }

  return data as T;
}

export function fetchOverview(): Promise<OverviewResponse> {
  return request<OverviewResponse>("/overview");
}

export function resetDemoData(): Promise<{ ok: boolean; message: string }> {
  return request<{ ok: boolean; message: string }>("/seed", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function createCollectionPoint(input: {
  name: string;
  area: string;
  itemType: string;
  availableQty: number;
}): Promise<{ collectionPoint: CollectionPoint }> {
  return request<{ collectionPoint: CollectionPoint }>("/collection-points", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateCollectionPoint(
  pointId: string,
  patch: {
    deltaQty?: number;
    availableQty?: number;
    name?: string;
    area?: string;
    itemType?: string;
  }
): Promise<{ collectionPoint: CollectionPoint }> {
  return request<{ collectionPoint: CollectionPoint }>(
    `/collection-points/${encodeURIComponent(pointId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export function createShelter(input: {
  name: string;
  area: string;
  itemType: string;
  neededQty: number;
  urgency: UrgencyLevel;
}): Promise<{ shelter: Shelter }> {
  return request<{ shelter: Shelter }>("/shelters", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateShelter(
  shelterId: string,
  patch: {
    neededQty?: number;
    urgency?: UrgencyLevel;
    itemType?: string;
    name?: string;
    area?: string;
  }
): Promise<{
  shelter: Shelter;
  reconciliation?: {
    totalInTransitQty: number;
    flaggedClaimIds: string[];
    clearedClaimIds: string[];
  };
}> {
  return request(`/shelters/${encodeURIComponent(shelterId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function createClaim(input: {
  pointId: string;
  shelterId: string;
  volunteerName: string;
  qty: number;
}): Promise<{ claim: Claim }> {
  return request<{ claim: Claim }>("/claims", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateClaim(
  claimId: string,
  patch: {
    action: "PICKED_UP" | "DELIVERED" | "RELEASED" | "FLAG_REDIRECT" | "REDIRECT";
    targetShelterId?: string;
    redirectReason?: string;
  }
): Promise<{ claim: Claim }> {
  return request<{ claim: Claim }>(`/claims/${encodeURIComponent(claimId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}
