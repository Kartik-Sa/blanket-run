import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Truck,
} from "lucide-react";
import { updateClaim } from "../api/client";
import { ClaimStatusBadge, UrgencyBadge, formatShortTime } from "../components/Badges";
import type { Claim, CollectionPoint, OverviewSummary, Shelter } from "../types/domain";

interface OverviewRunnerViewProps {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  claims: Claim[];
  summary: OverviewSummary;
  onOpenClaimModal: (opts?: { pointId?: string; shelterId?: string }) => void;
  onMutated: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ClaimFilter = "all" | "active" | "redirects" | "completed";

export function OverviewRunnerView({
  collectionPoints,
  shelters,
  claims,
  summary,
  onOpenClaimModal,
  onMutated,
  onNotify,
}: OverviewRunnerViewProps) {
  const [filter, setFilter] = useState<ClaimFilter>("all");
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);
  const [redirectTargets, setRedirectTargets] = useState<Record<string, string>>({});

  const inTransitByShelter = new Map<string, number>();
  for (const c of claims) {
    if (c.status === "CLAIMED" || c.status === "PICKED_UP") {
      inTransitByShelter.set(
        c.shelterId,
        (inTransitByShelter.get(c.shelterId) || 0) + c.qty
      );
    }
  }

  const filteredClaims = claims.filter((c) => {
    if (filter === "active") return c.status === "CLAIMED" || c.status === "PICKED_UP";
    if (filter === "redirects")
      return (c.status === "CLAIMED" || c.status === "PICKED_UP") && c.needsRedirect;
    if (filter === "completed")
      return c.status === "DELIVERED" || c.status === "RELEASED";
    return true;
  });

  async function handleClaimAction(
    claim: Claim,
    action: "PICKED_UP" | "DELIVERED" | "RELEASED" | "REDIRECT"
  ) {
    setBusyClaimId(claim.claimId);
    try {
      const targetShelterId =
        action === "REDIRECT"
          ? redirectTargets[claim.claimId] ||
            claim.suggestedAlternates?.[0]?.shelterId
          : undefined;

      if (action === "REDIRECT" && !targetShelterId) {
        onNotify("No open alternate shelter available for redirect.", true);
        return;
      }

      await updateClaim(claim.claimId, {
        action,
        ...(targetShelterId ? { targetShelterId } : {}),
      });

      const actionLabel =
        action === "PICKED_UP"
          ? "marked Picked Up"
          : action === "DELIVERED"
            ? "marked Delivered"
            : action === "RELEASED"
              ? "released back to hub"
              : "redirected to new shelter";

      onNotify(`Run for ${claim.volunteerName} ${actionLabel}.`);
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update run.", true);
    } finally {
      setBusyClaimId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Available Stock</div>
          <div className="mt-1 text-2xl font-bold text-sky-300">
            {summary.totalAvailableQty}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Across {collectionPoints.length} hubs
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Open Shelter Need</div>
          <div className="mt-1 text-2xl font-bold text-rose-300">
            {summary.totalNeededRemaining}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {summary.criticalSheltersCount} critical shelters
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-xs font-medium text-slate-400">Active Runs</div>
          <div className="mt-1 text-2xl font-bold text-violet-300">
            {summary.activeRunsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {summary.inTransitQty} units in transit
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            summary.redirectAlertsCount > 0
              ? "border-amber-500/50 bg-amber-500/10"
              : "border-slate-800 bg-slate-900/80"
          }`}
        >
          <div className="text-xs font-medium text-slate-400">Redirect Alerts</div>
          <div
            className={`mt-1 text-2xl font-bold ${
              summary.redirectAlertsCount > 0 ? "text-amber-300" : "text-slate-200"
            }`}
          >
            {summary.redirectAlertsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Mid-run shelter capacity changes
          </div>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:col-span-1">
          <div className="text-xs font-medium text-slate-400">Delivered Total</div>
          <div className="mt-1 text-2xl font-bold text-emerald-300">
            {summary.totalDeliveredQty}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Verified deliveries</div>
        </div>
      </section>

      {summary.redirectAlertsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
            <span>
              <strong>{summary.redirectAlertsCount} active run(s)</strong> need a
              redirect because destination shelter demand changed mid-transit.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilter("redirects")}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            View Redirects
          </button>
        </div>
      )}

      {/* Shelter Needs */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              Shelter Relief Priorities
            </h2>
            <p className="text-xs text-slate-400">
              Sorted by urgency. Claim stock from a hub to dispatch supplies.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenClaimModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            <span>Claim New Run</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {shelters.map((shelter) => {
            const pct =
              shelter.neededQty > 0
                ? Math.min(
                    100,
                    Math.round((shelter.fulfilledQty / shelter.neededQty) * 100)
                  )
                : 100;
            const remaining = Math.max(0, shelter.neededQty - shelter.fulfilledQty);
            const inTransit = inTransitByShelter.get(shelter.shelterId) || 0;

            return (
              <div
                key={shelter.shelterId}
                className={`rounded-2xl border p-4 transition ${
                  shelter.urgency === "CRITICAL"
                    ? "border-rose-500/35 bg-slate-900/90"
                    : "border-slate-800 bg-slate-900/75"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{shelter.name}</h3>
                      <UrgencyBadge urgency={shelter.urgency} />
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                      <MapPin className="h-3.5 w-3.5 text-slate-500" />
                      <span>{shelter.area}</span>
                    </p>
                  </div>
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                    {shelter.itemType}
                  </span>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-300">
                      <strong className="text-white">{shelter.fulfilledQty}</strong> /{" "}
                      {shelter.neededQty} fulfilled
                      {inTransit > 0 && (
                        <span className="ml-2 text-violet-300">
                          (+{inTransit} in transit)
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-slate-300">
                      {remaining > 0 ? `${remaining} needed` : "Target met"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        shelter.urgency === "FULFILLED"
                          ? "bg-emerald-400"
                          : shelter.urgency === "CRITICAL"
                            ? "bg-rose-400"
                            : "bg-amber-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Updated {formatShortTime(shelter.updatedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={shelter.urgency === "FULFILLED"}
                    onClick={() => onOpenClaimModal({ shelterId: shelter.shelterId })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>Claim Run</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Collection Hubs Strip */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-white">Collection Point Stock</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {collectionPoints.map((point) => (
            <div
              key={point.pointId}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">{point.name}</h3>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                      point.availableQty === 0
                        ? "bg-slate-800 text-slate-400"
                        : point.availableQty <= 5
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-sky-500/20 text-sky-300"
                    }`}
                  >
                    {point.availableQty} left
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{point.area}</p>
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-300">
                  <Package className="h-3.5 w-3.5 text-slate-400" />
                  <span>{point.itemType}</span>
                </p>
              </div>
              <button
                type="button"
                disabled={point.availableQty === 0}
                onClick={() => onOpenClaimModal({ pointId: point.pointId })}
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-800/80 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Dispatch from Hub
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Active & Recent Runs */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Runner Dispatch Feed</h2>
          <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
            {(
              [
                ["all", "All"],
                ["active", "Active"],
                ["redirects", "Redirects"],
                ["completed", "Completed"],
              ] as Array<[ClaimFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filter === key
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredClaims.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            No runs match this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredClaims.map((claim) => {
              const isActive =
                claim.status === "CLAIMED" || claim.status === "PICKED_UP";
              const busy = busyClaimId === claim.claimId;
              const alternates = claim.suggestedAlternates || [];
              const selectedAlt =
                redirectTargets[claim.claimId] || alternates[0]?.shelterId || "";

              return (
                <div
                  key={claim.claimId}
                  className={`rounded-2xl border p-4 ${
                    isActive && claim.needsRedirect
                      ? "border-amber-500/50 bg-amber-500/5"
                      : "border-slate-800 bg-slate-900/75"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {claim.volunteerName}
                        </span>
                        <ClaimStatusBadge status={claim.status} />
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-sky-300">
                          {claim.qty} × {claim.itemType}
                        </span>
                        {isActive && claim.needsRedirect && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                            <AlertTriangle className="h-3 w-3" />
                            REDIRECT NEEDED
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
                        <span className="font-medium text-slate-200">
                          {claim.pointName}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                        <span className="font-medium text-white">
                          {claim.shelterName}
                        </span>
                        <span className="text-slate-500">
                          · {formatShortTime(claim.updatedAt)}
                        </span>
                      </div>
                    </div>

                    {isActive && (
                      <div className="flex flex-wrap items-center gap-2">
                        {claim.status === "CLAIMED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClaimAction(claim, "PICKED_UP")}
                            className="rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-violet-400 disabled:opacity-50"
                          >
                            Mark Picked Up
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleClaimAction(claim, "DELIVERED")}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Mark Delivered</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleClaimAction(claim, "RELEASED")}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Release Stock</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {isActive && claim.needsRedirect && (
                    <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-amber-500/40 bg-slate-950/80 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-xs text-amber-200">
                        <span className="font-bold">Redirect Reason:</span>{" "}
                        {claim.redirectReason || "Destination shelter capacity changed."}
                      </div>
                      {alternates.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selectedAlt}
                            onChange={(e) =>
                              setRedirectTargets((prev) => ({
                                ...prev,
                                [claim.claimId]: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                          >
                            {alternates.map((alt) => (
                              <option key={alt.shelterId} value={alt.shelterId}>
                                [{alt.urgency}] {alt.name} (needs {alt.remainingNeed}{" "}
                                {alt.itemType})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClaimAction(claim, "REDIRECT")}
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                          >
                            Redirect Run
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No alternate shelters open — release stock back to hub.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
