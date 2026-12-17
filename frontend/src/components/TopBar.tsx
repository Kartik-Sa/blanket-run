import {
  Building2,
  Package,
  RefreshCw,
  RotateCcw,
  Snowflake,
  Truck,
  Zap,
} from "lucide-react";
import type { RoleView } from "../types/domain";
import { formatShortTime } from "./Badges";

interface TopBarProps {
  role: RoleView;
  onChangeRole: (role: RoleView) => void;
  lastSyncedAt: string | null;
  isSyncing: boolean;
  isOffline: boolean;
  isResetting: boolean;
  redirectAlertsCount: number;
  onRefresh: () => void;
  onResetDemo: () => void;
  onOpenRaceModal: () => void;
}

const ROLE_TABS: Array<{
  id: RoleView;
  label: string;
  icon: typeof Truck;
}> = [
  { id: "overview", label: "Overview & Runner", icon: Truck },
  { id: "collection-point", label: "Collection Point", icon: Package },
  { id: "shelter-coordinator", label: "Shelter Coordinator", icon: Building2 },
];

export function TopBar({
  role,
  onChangeRole,
  lastSyncedAt,
  isSyncing,
  isOffline,
  isResetting,
  redirectAlertsCount,
  onRefresh,
  onResetDemo,
  onOpenRaceModal,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Snowflake className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                  Blanket Run
                </h1>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                  Local AWS SAM
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Real-Time Winter Donation &amp; Shelter Relief Coordinator
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
              title="Refresh now"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Role Switcher */}
        <nav
          aria-label="Operational role switcher"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1"
        >
          {ROLE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = role === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeRole(tab.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "bg-sky-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.id === "overview" && redirectAlertsCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active
                        ? "bg-slate-950 text-amber-300"
                        : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {redirectAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Actions & Sync Status */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs sm:flex">
            <span
              className={`h-2 w-2 rounded-full ${
                isOffline
                  ? "bg-rose-500"
                  : isSyncing
                    ? "animate-pulse bg-sky-400"
                    : "bg-emerald-400"
              }`}
            />
            <span className="text-slate-300">
              {isOffline
                ? "API Offline"
                : lastSyncedAt
                  ? `Synced ${formatShortTime(lastSyncedAt)}`
                  : "Connecting..."}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              className="ml-1 text-slate-400 hover:text-white"
              title="Refresh immediately"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenRaceModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
          >
            <Zap className="h-3.5 w-3.5 text-amber-300" />
            <span>Simulate Double-Claim</span>
          </button>

          <button
            type="button"
            onClick={onResetDemo}
            disabled={isResetting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 disabled:opacity-60"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${isResetting ? "animate-spin" : ""}`}
            />
            <span>{isResetting ? "Resetting..." : "Reset Demo Data"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
