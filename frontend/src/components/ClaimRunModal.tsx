import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { ApiError, createClaim } from "../api/client";
import type { CollectionPoint, Shelter } from "../types/domain";

interface ClaimRunModalProps {
  isOpen: boolean;
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  initialPointId?: string;
  initialShelterId?: string;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}

export function ClaimRunModal({
  isOpen,
  collectionPoints,
  shelters,
  initialPointId,
  initialShelterId,
  onClose,
  onCreated,
}: ClaimRunModalProps) {
  const openShelters = shelters.filter((s) => s.urgency !== "FULFILLED");
  const availableHubs = collectionPoints.filter((p) => p.availableQty > 0);

  const [pointId, setPointId] = useState("");
  const [shelterId, setShelterId] = useState("");
  const [volunteerName, setVolunteerName] = useState("Vikram Singh");
  const [qty, setQty] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const defaultPoint =
      initialPointId ||
      availableHubs[0]?.pointId ||
      collectionPoints[0]?.pointId ||
      "";
    const defaultShelter =
      initialShelterId ||
      openShelters[0]?.shelterId ||
      shelters[0]?.shelterId ||
      "";
    setPointId(defaultPoint);
    setShelterId(defaultShelter);
    setQty(5);
  }, [isOpen, initialPointId, initialShelterId]);

  if (!isOpen) return null;

  const selectedPoint = collectionPoints.find((p) => p.pointId === pointId);
  const selectedShelter = shelters.find((s) => s.shelterId === shelterId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await createClaim({
        pointId,
        shelterId,
        volunteerName: volunteerName.trim(),
        qty: Number(qty),
      });
      await onCreated();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const rem = err.data?.remainingQty;
        setErrorMsg(
          `${err.message}${typeof rem === "number" ? ` Remaining hub stock: ${rem}.` : ""}`
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to claim run.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Claim Relief Run</h2>
            <p className="text-xs text-slate-400">
              Atomically reserve inventory from a collection hub for a shelter.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Collection Point (Source)
            </label>
            <select
              value={pointId}
              onChange={(e) => setPointId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            >
              {collectionPoints.map((p) => (
                <option key={p.pointId} value={p.pointId}>
                  {p.name} — {p.itemType} ({p.availableQty} available)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Destination Shelter
            </label>
            <select
              value={shelterId}
              onChange={(e) => setShelterId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            >
              {openShelters.map((s) => {
                const rem = Math.max(0, s.neededQty - s.fulfilledQty);
                return (
                  <option key={s.shelterId} value={s.shelterId}>
                    [{s.urgency}] {s.name} — needs {rem} ({s.itemType})
                  </option>
                );
              })}
            </select>
            {selectedPoint &&
              selectedShelter &&
              selectedPoint.itemType !== selectedShelter.itemType && (
                <p className="mt-1.5 text-xs text-amber-300">
                  Note: Hub stocks {selectedPoint.itemType}; shelter requested{" "}
                  {selectedShelter.itemType}.
                </p>
              )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Runner / Volunteer Name
              </label>
              <input
                type="text"
                value={volunteerName}
                onChange={(e) => setVolunteerName(e.target.value)}
                required
                placeholder="e.g. Vikram Singh"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Quantity (Hub has {selectedPoint?.availableQty ?? 0})
              </label>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !pointId || !shelterId}
              className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {submitting ? "Reserving..." : "Reserve & Start Run"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
