export type RoleView = "overview" | "collection-point" | "shelter-coordinator";

export type UrgencyLevel = "CRITICAL" | "NEEDED_TODAY" | "FULFILLED";

export type ClaimStatus = "CLAIMED" | "PICKED_UP" | "DELIVERED" | "RELEASED";

export interface CollectionPoint {
  pointId: string;
  name: string;
  area: string;
  itemType: string;
  availableQty: number;
  updatedAt: string;
}

export interface Shelter {
  shelterId: string;
  name: string;
  area: string;
  itemType: string;
  neededQty: number;
  fulfilledQty: number;
  urgency: UrgencyLevel;
  updatedAt: string;
}

export interface SuggestedAlternate {
  shelterId: string;
  name: string;
  area: string;
  itemType: string;
  neededQty: number;
  fulfilledQty: number;
  remainingNeed: number;
  urgency: UrgencyLevel;
}

export interface Claim {
  claimId: string;
  pointId: string;
  pointName: string;
  itemType: string;
  shelterId: string;
  shelterName: string;
  volunteerName: string;
  qty: number;
  status: ClaimStatus;
  needsRedirect: boolean;
  redirectReason: string;
  createdAt: string;
  updatedAt: string;
  suggestedAlternates?: SuggestedAlternate[];
}

export interface OverviewSummary {
  totalAvailableQty: number;
  totalNeededRemaining: number;
  totalDeliveredQty: number;
  activeRunsCount: number;
  inTransitQty: number;
  redirectAlertsCount: number;
  criticalSheltersCount: number;
}

export interface OverviewResponse {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  claims: Claim[];
  summary: OverviewSummary;
  serverTime: string;
}

export interface ConflictErrorPayload {
  error: "CONFLICT";
  message: string;
  remainingQty?: number;
}
