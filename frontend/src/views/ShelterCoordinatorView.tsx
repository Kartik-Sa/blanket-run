import { useEffect, useState } from "react";
import { AlertTriangle, Building2, MapPin, PlusCircle } from "lucide-react";
import { createShelter, updateClaim, updateShelter } from "../api/client";
import { ClaimStatusBadge, UrgencyBadge, formatShortTime } from "../components/Badges";
import type { Claim, Shelter, UrgencyLevel } from "../types/domain";

interface ShelterCoordinatorViewProps {
  shelters: Shelter[];
  claims: Claim[];
  onMutated: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ShelterCoordinatorView({
  shelters,
  claims,
  onMutated,
  onNotify,
}: ShelterCoordinatorViewProps) {
  const [selectedShelterId, setSelectedShelterId] = useState(
    shelters[0]?.shelterId || ""
  );
  const [neededInput, setNeededInput] = useState("");
  const [urgencyInput, setUrgencyInput] = useState<UrgencyLevel>("CRITICAL");
  const [redirectReasons, setRedirectReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newArea, setNewArea] = useState("");
  const [newItemType, setNewItemType] = useState("Heavy Wool Blankets");
  const [newNeededQty, setNewNeededQty] = useState(20);
  const [newUrgency, setNewUrgency] = useState<UrgencyLevel>("CRITICAL");

  useEffect(() => {
    if (!shelters.length) return;
    if (!shelters.some((s) => s.shelterId === selectedShelterId)) {
      setSelectedShelterId(shelters[0].shelterId);
    }
  }, [shelters, selectedShelterId]);

  const activeShelter = shelters.find((s) => s.shelterId === selectedShelterId);

  useEffect(() => {
    if (activeShelter) {
      setNeededInput(String(activeShelter.neededQty));
      setUrgencyInput(activeShelter.urgency);
    }
  }, [activeShelter?.shelterId, activeShelter?.neededQty, activeShelter?.urgency]);

  const inboundClaims = claims.filter((c) => c.shelterId === selectedShelterId);
  const activeInbound = inboundClaims.filter(
    (c) => c.status === "CLAIMED" || c.status === "PICKED_UP"
  );
  const totalInTransit = activeInbound.reduce((sum, c) => sum + c.qty, 0);

  async function handleSaveShelter(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShelter) return;
    const neededQty = Number(neededInput);
    if (!Number.isInteger(neededQty) || neededQty < 0) {
      onNotify("neededQty must be a non-negative integer.", true);
      return;
    }

    setBusy(true);
    try {
      const res = await updateShelter(activeShelter.shelterId, {
        neededQty,
        urgency: urgencyInput,
      });
      const flaggedCount = res.reconciliation?.flaggedClaimIds?.length || 0;
      onNotify(
        flaggedCount > 0
          ? `${activeShelter.name} updated — ${flaggedCount} excess active claim(s) flagged for redirect.`
          : `${activeShelter.name} updated.`
      );
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update shelter.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickUrgency(urgency: UrgencyLevel) {
    if (!activeShelter) return;
    setBusy(true);
    try {
      const res = await updateShelter(activeShelter.shelterId, { urgency });
      const flaggedCount = res.reconciliation?.flaggedClaimIds?.length || 0;
      onNotify(
        flaggedCount > 0
          ? `${activeShelter.name} marked ${urgency} — ${flaggedCount} active run(s) flagged for redirect.`
          : `${activeShelter.name} urgency set to ${urgency}.`
      );
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to change urgency.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleFlagRedirect(claim: Claim) {
    setBusy(true);
    try {
      const reason =
        (redirectReasons[claim.claimId] || "").trim() ||
        `${activeShelter?.name || "Shelter"} reached walk-in capacity`;
      await updateClaim(claim.claimId, {
        action: "FLAG_REDIRECT",
        redirectReason: reason,
      });
      onNotify(`Flagged ${claim.volunteerName}'s run for redirect.`);
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to flag redirect.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateShelter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await createShelter({
        name: newName,
        area: newArea,
        itemType: newItemType,
        neededQty: Number(newNeededQty),
        urgency: newUrgency,
      });
      setSelectedShelterId(res.shelter.shelterId);
      setNewName("");
      setNewArea("");
      setShowAddForm(false);
      onNotify(`Registered shelter '${res.shelter.name}'.`);
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to create shelter.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Shelter Coordinator Desk</h2>
          <p className="text-xs text-slate-400">
            Update shelter needs and urgency. Reducing neededQty below delivered +
            in-transit automatically flags excess runs for redirect.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
        >
          <PlusCircle className="h-4 w-4" />
          <span>{showAddForm ? "Close Form" : "Register Shelter"}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateShelter}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="Shelter Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <input
            type="text"
            required
            placeholder="Area / Landmark"
            value={newArea}
            onChange={(e) => setNewArea(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <input
            type="text"
            required
            placeholder="Item Type"
            value={newItemType}
            onChange={(e) => setNewItemType(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <input
            type="number"
            min={1}
            required
            placeholder="Needed Qty"
            value={newNeededQty}
            onChange={(e) => setNewNeededQty(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <select
            value={newUrgency}
            onChange={(e) => setNewUrgency(e.target.value as UrgencyLevel)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          >
            <option value="CRITICAL">CRITICAL</option>
            <option value="NEEDED_TODAY">NEEDED_TODAY</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            Register
          </button>
        </form>
      )}

      {/* Shelter Selector */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shelters.map((s) => {
          const active = s.shelterId === selectedShelterId;
          return (
            <button
              key={s.shelterId}
              type="button"
              onClick={() => setSelectedShelterId(s.shelterId)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? "border-sky-500 bg-sky-500/10"
                  : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-white">{s.name}</span>
                <UrgencyBadge urgency={s.urgency} />
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                {s.fulfilledQty}/{s.neededQty} {s.itemType}
              </p>
            </button>
          );
        })}
      </div>

      {activeShelter && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Demand & Urgency Panel */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Building2 className="h-4 w-4 text-sky-400" />
                  <span>{activeShelter.name}</span>
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{activeShelter.area}</span>
                </p>
              </div>
              <UrgencyBadge urgency={activeShelter.urgency} />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
              <div>
                <div className="text-[11px] text-slate-400">Needed</div>
                <div className="text-lg font-bold text-white">
                  {activeShelter.neededQty}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Delivered</div>
                <div className="text-lg font-bold text-emerald-300">
                  {activeShelter.fulfilledQty}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">In Transit</div>
                <div className="text-lg font-bold text-violet-300">
                  {totalInTransit}
                </div>
              </div>
            </div>

            {activeShelter.fulfilledQty + totalInTransit > activeShelter.neededQty && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Delivered ({activeShelter.fulfilledQty}) + in-transit ({totalInTransit})
                  exceeds needed ({activeShelter.neededQty}). Excess runs are flagged for
                  redirect.
                </span>
              </div>
            )}

            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Quick Urgency Switch
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["CRITICAL", "NEEDED_TODAY", "FULFILLED"] as UrgencyLevel[]).map(
                  (u) => (
                    <button
                      key={u}
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuickUrgency(u)}
                      className={`rounded-xl border py-2 text-[11px] font-bold transition ${
                        activeShelter.urgency === u
                          ? "border-sky-400 bg-sky-500/20 text-white"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {u.replace("_", " ")}
                    </button>
                  )
                )}
              </div>
            </div>

            <form onSubmit={handleSaveShelter} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Adjust Total Needed Qty
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={neededInput}
                    onChange={(e) => setNeededInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                  <select
                    value={urgencyInput}
                    onChange={(e) => setUrgencyInput(e.target.value as UrgencyLevel)}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="NEEDED_TODAY">NEEDED_TODAY</option>
                    <option value="FULFILLED">FULFILLED</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                Save Shelter Demand
              </button>
            </form>
          </div>

          {/* Inbound Claims */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-2">
            <h3 className="text-base font-bold text-white">
              Inbound Runs for {activeShelter.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Flag active runs for redirect if direct donations arrive or beds fill up.
            </p>

            {inboundClaims.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
                No runs assigned to this shelter yet.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {inboundClaims.map((claim) => {
                  const isActive =
                    claim.status === "CLAIMED" || claim.status === "PICKED_UP";

                  return (
                    <div
                      key={claim.claimId}
                      className={`rounded-xl border p-4 ${
                        isActive && claim.needsRedirect
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-slate-800 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {claim.volunteerName}
                          </span>
                          <ClaimStatusBadge status={claim.status} />
                          <span className="text-xs font-semibold text-sky-300">
                            {claim.qty} × {claim.itemType}
                          </span>
                          {isActive && claim.needsRedirect && (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              REDIRECT FLAGGED
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500">
                          From {claim.pointName} · {formatShortTime(claim.updatedAt)}
                        </span>
                      </div>

                      {isActive && claim.needsRedirect && (
                        <p className="mt-2 text-xs text-amber-200">
                          Reason: {claim.redirectReason}
                        </p>
                      )}

                      {isActive && !claim.needsRedirect && (
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            placeholder="Reason (e.g. Received walk-in blankets)"
                            value={redirectReasons[claim.claimId] || ""}
                            onChange={(e) =>
                              setRedirectReasons((prev) => ({
                                ...prev,
                                [claim.claimId]: e.target.value,
                              }))
                            }
                            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleFlagRedirect(claim)}
                            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            Flag Redirect
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
