import type { ClaimStatus, UrgencyLevel } from "../types/domain";

export function UrgencyBadge({ urgency }: { urgency: UrgencyLevel }) {
  const styles: Record<UrgencyLevel, string> = {
    CRITICAL: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    NEEDED_TODAY: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    FULFILLED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  };

  const labels: Record<UrgencyLevel, string> = {
    CRITICAL: "CRITICAL",
    NEEDED_TODAY: "NEEDED TODAY",
    FULFILLED: "FULFILLED",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${styles[urgency]}`}
    >
      {labels[urgency]}
    </span>
  );
}

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const styles: Record<ClaimStatus, string> = {
    CLAIMED: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    PICKED_UP: "bg-violet-500/15 text-violet-300 border-violet-500/40",
    DELIVERED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    RELEASED: "bg-slate-500/15 text-slate-300 border-slate-500/40",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${styles[status]}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function formatShortTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
