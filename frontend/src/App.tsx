import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { API_URL, fetchOverview, resetDemoData } from "./api/client";
import { ClaimRunModal } from "./components/ClaimRunModal";
import { SimulateDoubleClaimModal } from "./components/SimulateDoubleClaimModal";
import { TopBar } from "./components/TopBar";
import type { OverviewResponse, RoleView } from "./types/domain";
import { CollectionPointView } from "./views/CollectionPointView";
import { OverviewRunnerView } from "./views/OverviewRunnerView";
import { ShelterCoordinatorView } from "./views/ShelterCoordinatorView";

const EMPTY_OVERVIEW: OverviewResponse = {
  collectionPoints: [],
  shelters: [],
  claims: [],
  summary: {
    totalAvailableQty: 0,
    totalNeededRemaining: 0,
    totalDeliveredQty: 0,
    activeRunsCount: 0,
    inTransitQty: 0,
    redirectAlertsCount: 0,
    criticalSheltersCount: 0,
  },
  serverTime: "",
};

export function App() {
  const [role, setRole] = useState<RoleView>("overview");
  const [data, setData] = useState<OverviewResponse>(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimModalInit, setClaimModalInit] = useState<{
    pointId?: string;
    shelterId?: string;
  }>({});
  const [raceModalOpen, setRaceModalOpen] = useState(false);

  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(
    null
  );

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setIsSyncing(true);
    try {
      const res = await fetchOverview();
      setData(res);
      setIsOffline(false);
      setLastSyncedAt(res.serverTime || new Date().toISOString());
    } catch {
      setIsOffline(true);
    } finally {
      setLoading(false);
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
    const interval = window.setInterval(() => {
      void loadOverview(true);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [loadOverview]);

  async function handleResetDemo() {
    setIsResetting(true);
    try {
      await resetDemoData();
      await loadOverview(false);
      notify("Demo data reset to initial Indian winter scenario.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to reset demo data.", true);
    } finally {
      setIsResetting(false);
    }
  }

  function openClaimModal(opts?: { pointId?: string; shelterId?: string }) {
    setClaimModalInit(opts || {});
    setClaimModalOpen(true);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar
        role={role}
        onChangeRole={setRole}
        lastSyncedAt={lastSyncedAt}
        isSyncing={isSyncing}
        isOffline={isOffline}
        isResetting={isResetting}
        redirectAlertsCount={data.summary.redirectAlertsCount}
        onRefresh={() => void loadOverview(false)}
        onResetDemo={() => void handleResetDemo()}
        onOpenRaceModal={() => setRaceModalOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {isOffline && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                Unable to reach local SAM API at{" "}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-rose-100">
                  {API_URL}
                </code>
                . Make sure DynamoDB Local and{" "}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-rose-100">
                  sam local start-api --docker-network blanket-run-net --port 3001 --warm-containers EAGER
                </code>{" "}
                are running.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void loadOverview(false)}
              className="rounded-lg bg-rose-500 px-3 py-1 font-bold text-slate-950 hover:bg-rose-400"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-12 text-center text-sm text-slate-400">
            Loading live shelter &amp; hub telemetry...
          </div>
        ) : (
          <>
            {role === "overview" && (
              <OverviewRunnerView
                collectionPoints={data.collectionPoints}
                shelters={data.shelters}
                claims={data.claims}
                summary={data.summary}
                onOpenClaimModal={openClaimModal}
                onMutated={() => loadOverview(false)}
                onNotify={notify}
              />
            )}
            {role === "collection-point" && (
              <CollectionPointView
                collectionPoints={data.collectionPoints}
                claims={data.claims}
                onMutated={() => loadOverview(false)}
                onNotify={notify}
              />
            )}
            {role === "shelter-coordinator" && (
              <ShelterCoordinatorView
                shelters={data.shelters}
                claims={data.claims}
                onMutated={() => loadOverview(false)}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      <ClaimRunModal
        isOpen={claimModalOpen}
        collectionPoints={data.collectionPoints}
        shelters={data.shelters}
        initialPointId={claimModalInit.pointId}
        initialShelterId={claimModalInit.shelterId}
        onClose={() => setClaimModalOpen(false)}
        onCreated={() => loadOverview(false)}
      />

      <SimulateDoubleClaimModal
        isOpen={raceModalOpen}
        collectionPoints={data.collectionPoints}
        shelters={data.shelters}
        onClose={() => setRaceModalOpen(false)}
        onAfterRun={() => loadOverview(false)}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-2xl">
          {toast.isError ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
