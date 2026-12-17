import { useEffect, useState } from "react";
import { CheckCircle2, RotateCcw, ShieldAlert, X, Zap } from "lucide-react";
import { ApiError, createClaim, resetDemoData } from "../api/client";
import type { CollectionPoint, Shelter } from "../types/domain";

interface SimulateDoubleClaimModalProps {
  isOpen: boolean;
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  onClose: () => void;
  onAfterRun: () => Promise<void> | void;
}

interface SingleRaceOutcome {
  runner: string;
  status: number;
  ok: boolean;
  elapsedMs: number;
  payload: Record<string, unknown>;
}

export function SimulateDoubleClaimModal({
  isOpen,
  collectionPoints,
  shelters,
  onClose,
  onAfterRun,
}: SimulateDoubleClaimModalProps) {
  const [pointId, setPointId] = useState("cp-sector-15-express");
  const [shelterId, setShelterId] = useState("sh-civil-hospital");
  const [qty, setQty] = useState(5);
  const [runnerA, setRunnerA] = useState("Kabir Mehta (Runner A)");
  const [runnerB, setRunnerB] = useState("Ananya Gupta (Runner B)");
  const [running, setRunning] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [outcomes, setOutcomes] = useState<[SingleRaceOutcome, SingleRaceOutcome] | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    const expressHub =
      collectionPoints.find((p) => p.pointId === "cp-sector-15-express") ||
      collectionPoints[0];
    const openShelter =
      shelters.find((s) => s.urgency !== "FULFILLED") || shelters[0];

    if (expressHub) setPointId(expressHub.pointId);
    if (openShelter) setShelterId(openShelter.shelterId);
    setQty(5);
    setOutcomes(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedHub = collectionPoints.find((p) => p.pointId === pointId);

  async function fireSingleClaim(runner: string, targetShelterId: string): Promise<SingleRaceOutcome> {
    const start = performance.now();
    try {
      const res = await createClaim({
        pointId,
        shelterId: targetShelterId,
        volunteerName: runner,
        qty: Number(qty),
      });
      return {
        runner,
        status: 201,
        ok: true,
        elapsedMs: Math.round(performance.now() - start),
        payload: res as unknown as Record<string, unknown>,
      };
    } catch (err) {
      if (err instanceof ApiError) {
        return {
          runner,
          status: err.status,
          ok: false,
          elapsedMs: Math.round(performance.now() - start),
          payload: err.data,
        };
      }
      return {
        runner,
        status: 500,
        ok: false,
        elapsedMs: Math.round(performance.now() - start),
        payload: { message: err instanceof Error ? err.message : "Network error" },
      };
    }
  }

  async function handleFireRace() {
    setRunning(true);
    setOutcomes(null);
    const secondShelter =
      shelters.find((s) => s.shelterId !== shelterId && s.urgency !== "FULFILLED")
        ?.shelterId || shelterId;

    const [resA, resB] = await Promise.all([
      fireSingleClaim(runnerA, shelterId),
      fireSingleClaim(runnerB, secondShelter),
    ]);

    setOutcomes([resA, resB]);
    setRunning(false);
    await onAfterRun();
  }

  async function handleQuickReset() {
    setResetting(true);
    try {
      await resetDemoData();
      setOutcomes(null);
      await onAfterRun();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-400" />
              <h2 className="text-lg font-bold text-white">
                Simulate Simultaneous Double-Claim
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Fires two concurrent{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-amber-300">
                POST /claims
              </code>{" "}
              requests via{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-sky-300">
                Promise.all()
              </code>{" "}
              against DynamoDB{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-emerald-300">
                TransactWriteCommand + ConditionExpression
              </code>
              .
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Target Hub
            </label>
            <select
              value={pointId}
              onChange={(e) => setPointId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            >
              {collectionPoints.map((p) => (
                <option key={p.pointId} value={p.pointId}>
                  {p.name} ({p.availableQty} left)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Target Shelter
            </label>
            <select
              value={shelterId}
              onChange={(e) => setShelterId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            >
              {shelters
                .filter((s) => s.urgency !== "FULFILLED")
                .map((s) => (
                  <option key={s.shelterId} value={s.shelterId}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Qty Each Runner Claims
            </label>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Concurrent Request #1
            </label>
            <input
              type="text"
              value={runnerA}
              onChange={(e) => setRunnerA(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Concurrent Request #2
            </label>
            <input
              type="text"
              value={runnerB}
              onChange={(e) => setRunnerB(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
          <div className="text-xs text-slate-300">
            Selected hub stock:{" "}
            <span className="font-bold text-white">
              {selectedHub?.availableQty ?? 0} units
            </span>{" "}
            {selectedHub && selectedHub.availableQty < qty && (
              <span className="ml-1 text-amber-300">
                (Tip: Click Reset Demo Data to restore the 5-blanket bundle)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickReset}
              disabled={resetting || running}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
              <span>Reset Demo Data</span>
            </button>
            <button
              type="button"
              onClick={handleFireRace}
              disabled={running || !pointId || !shelterId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>{running ? "Firing Promise.all()..." : "Fire Simultaneous Claims"}</span>
            </button>
          </div>
        </div>

        {outcomes && (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {outcomes.map((outcome) => (
              <div
                key={outcome.runner}
                className={`rounded-xl border p-4 ${
                  outcome.ok
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-rose-500/40 bg-rose-500/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{outcome.runner}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      outcome.ok
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {outcome.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    )}
                    HTTP {outcome.status} ({outcome.elapsedMs}ms)
                  </span>
                </div>
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950/90 p-3 text-[11px] leading-relaxed text-slate-200">
                  {JSON.stringify(outcome.payload, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
