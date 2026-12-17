import { useEffect, useState } from "react";
import { ArrowRight, MapPin, Minus, PackagePlus, Plus } from "lucide-react";
import { createCollectionPoint, updateCollectionPoint } from "../api/client";
import { ClaimStatusBadge, formatShortTime } from "../components/Badges";
import type { Claim, CollectionPoint } from "../types/domain";

interface CollectionPointViewProps {
  collectionPoints: CollectionPoint[];
  claims: Claim[];
  onMutated: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function CollectionPointView({
  collectionPoints,
  claims,
  onMutated,
  onNotify,
}: CollectionPointViewProps) {
  const [selectedPointId, setSelectedPointId] = useState(
    collectionPoints[0]?.pointId || ""
  );
  const [exactQtyInput, setExactQtyInput] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newArea, setNewArea] = useState("");
  const [newItemType, setNewItemType] = useState("Heavy Wool Blankets");
  const [newQty, setNewQty] = useState(10);

  useEffect(() => {
    if (!collectionPoints.length) return;
    if (!collectionPoints.some((p) => p.pointId === selectedPointId)) {
      setSelectedPointId(collectionPoints[0].pointId);
    }
  }, [collectionPoints, selectedPointId]);

  const activePoint = collectionPoints.find((p) => p.pointId === selectedPointId);

  useEffect(() => {
    if (activePoint) {
      setExactQtyInput(String(activePoint.availableQty));
    }
  }, [activePoint?.pointId, activePoint?.availableQty]);

  const hubClaims = claims.filter((c) => c.pointId === selectedPointId);

  async function handleDelta(deltaQty: number) {
    if (!activePoint) return;
    setBusy(true);
    try {
      await updateCollectionPoint(activePoint.pointId, { deltaQty });
      onNotify(
        `${activePoint.name}: ${deltaQty > 0 ? `+${deltaQty}` : deltaQty} units recorded.`
      );
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to adjust stock.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetExact(e: React.FormEvent) {
    e.preventDefault();
    if (!activePoint) return;
    const qty = Number(exactQtyInput);
    if (!Number.isInteger(qty) || qty < 0) {
      onNotify("Enter a valid non-negative integer.", true);
      return;
    }
    setBusy(true);
    try {
      await updateCollectionPoint(activePoint.pointId, { availableQty: qty });
      onNotify(`${activePoint.name} inventory set to ${qty}.`);
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update stock.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePoint(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await createCollectionPoint({
        name: newName,
        area: newArea,
        itemType: newItemType,
        availableQty: Number(newQty),
      });
      setSelectedPointId(res.collectionPoint.pointId);
      setNewName("");
      setNewArea("");
      setNewQty(10);
      setShowAddForm(false);
      onNotify(`Created collection point '${res.collectionPoint.name}'.`);
      await onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to add hub.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Collection Point Operations</h2>
          <p className="text-xs text-slate-400">
            Log walk-in winter donations and monitor runner pickups from your hub.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
        >
          <PackagePlus className="h-4 w-4" />
          <span>{showAddForm ? "Close Form" : "Add Collection Hub"}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreatePoint}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input
            type="text"
            required
            placeholder="Hub Name (e.g. Sector 35 Drive)"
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
            min={0}
            required
            placeholder="Initial Qty"
            value={newQty}
            onChange={(e) => setNewQty(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            Create Hub
          </button>
        </form>
      )}

      {/* Hub Selector */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {collectionPoints.map((point) => {
          const active = point.pointId === selectedPointId;
          return (
            <button
              key={point.pointId}
              type="button"
              onClick={() => setSelectedPointId(point.pointId)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? "border-sky-500 bg-sky-500/10"
                  : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-white">{point.name}</span>
                <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-bold text-sky-300">
                  {point.availableQty}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">{point.itemType}</p>
            </button>
          );
        })}
      </div>

      {activePoint && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Inventory Controls */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">{activePoint.name}</h3>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{activePoint.area}</span>
                </p>
              </div>
              <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
                {activePoint.itemType}
              </span>
            </div>

            <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-center">
              <div className="text-xs uppercase tracking-wider text-slate-400">
                Available for Runners
              </div>
              <div className="mt-1 text-4xl font-extrabold text-sky-300">
                {activePoint.availableQty}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Last updated {formatShortTime(activePoint.updatedAt)}
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Quick Donation / Adjustment
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 25].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelta(n)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{n}</span>
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy || activePoint.availableQty < 5}
                  onClick={() => handleDelta(-5)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-500/15 py-2 text-xs font-bold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" />
                  <span>5</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSetExact} className="mt-4 flex items-end gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Set Exact Stock
                </label>
                <input
                  type="number"
                  min={0}
                  value={exactQtyInput}
                  onChange={(e) => setExactQtyInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                Update
              </button>
            </form>
          </div>

          {/* Outbound Claims */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-2">
            <h3 className="text-base font-bold text-white">
              Outbound Runs from {activePoint.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Runners currently assigned or completed from this collection hub.
            </p>

            {hubClaims.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
                No runs dispatched from this hub yet.
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {hubClaims.map((c) => (
                  <div
                    key={c.claimId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {c.volunteerName}
                        </span>
                        <ClaimStatusBadge status={c.status} />
                        <span className="text-xs font-semibold text-sky-300">
                          {c.qty} units
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                        <span>Destination:</span>
                        <ArrowRight className="h-3 w-3" />
                        <span className="font-medium text-slate-200">
                          {c.shelterName}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatShortTime(c.updatedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
