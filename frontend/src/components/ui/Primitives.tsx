import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Info, Loader2, RefreshCw, X } from "lucide-react";
import type { ToastItem, UiMode } from "../../types/domain";

export type BadgeTone = "cobalt" | "sky" | "gold" | "green" | "red" | "slate";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  cobalt: "bg-cobalt/15 text-cobalt-400 border-cobalt/30 dark:text-[#93A4FF]",
  sky: "bg-skyGlow/15 text-sky-700 border-skyGlow/35 dark:text-skyGlow",
  gold: "bg-goldSpark/15 text-amber-700 border-goldSpark/35 dark:text-goldSpark",
  green: "bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:text-emerald-300",
  red: "bg-rose-500/15 text-rose-700 border-rose-500/35 dark:text-rose-300",
  slate: "bg-slate-500/12 text-slate-600 border-slate-400/30 dark:text-slate-300",
};

export function Badge({ tone = "slate", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap ${BADGE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-skyGlow">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[26px]">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-[var(--invoa-muted)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
  accent = "cobalt",
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: ReactNode;
  accent?: "cobalt" | "sky" | "gold" | "green" | "red";
}) {
  const accentRing = {
    cobalt: "bg-cobalt/15 text-[#7B91FF]",
    sky: "bg-skyGlow/15 text-skyGlow",
    gold: "bg-goldSpark/15 text-goldSpark",
    green: "bg-emerald-500/15 text-emerald-400",
    red: "bg-rose-500/15 text-rose-400",
  }[accent];

  return (
    <div className="invoa-card p-4 sm:p-5 transition hover:border-skyGlow/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--invoa-muted)]">{label}</p>
          <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums sm:text-2xl">
            {value}
          </p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accentRing}`}>
          {icon}
        </div>
      </div>
      {sublabel && <p className="mt-2.5 text-xs text-[var(--invoa-muted)]">{sublabel}</p>}
    </div>
  );
}

export function StateGate({
  mode,
  emptyTitle = "Belum ada data",
  emptyDescription = "Tambahkan data lewat form manual, impor CSV, atau minta bantuan VOA.",
  emptyAction,
  onRetry,
  children,
}: {
  mode: UiMode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  onRetry?: () => void;
  children: ReactNode;
}) {
  if (mode === "loading") {
    return (
      <div className="invoa-card flex flex-col items-center justify-center gap-3 p-12 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-skyGlow" />
        <p className="text-sm font-semibold">Memuat data dari server...</p>
        <div className="mt-2 grid w-full max-w-lg grid-cols-3 gap-2">
          <div className="h-3 animate-pulse rounded-full bg-skyGlow/15" />
          <div className="h-3 animate-pulse rounded-full bg-skyGlow/25" />
          <div className="h-3 animate-pulse rounded-full bg-skyGlow/15" />
        </div>
      </div>
    );
  }

  if (mode === "empty") {
    return (
      <div className="invoa-card flex flex-col items-center justify-center gap-3 p-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cobalt/15 text-skyGlow">
          <Inbox className="h-6 w-6" />
        </div>
        <h3 className="text-base font-bold">{emptyTitle}</h3>
        <p className="max-w-sm text-sm text-[var(--invoa-muted)]">{emptyDescription}</p>
        {emptyAction && <div className="mt-1">{emptyAction}</div>}
      </div>
    );
  }

  if (mode === "error") {
    return (
      <div className="invoa-card flex flex-col items-center justify-center gap-3 border-rose-500/35 p-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h3 className="text-base font-bold">Gagal memuat data (DATA_UNAVAILABLE)</h3>
        <p className="max-w-sm text-sm text-[var(--invoa-muted)]">
          Koneksi ke API backend terganggu. Data bisnis tetap aman — silakan coba muat ulang.
        </p>
        <p className="rounded-md bg-rose-500/10 px-2.5 py-1 text-[11px] font-mono text-rose-300">
          request_id: req_demo_err_503
        </p>
        {onRetry && (
          <button type="button" className="invoa-btn invoa-btn-primary mt-1" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" />
            Coba Lagi
          </button>
        )}
      </div>
    );
  }

  return <>{children}</>;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = "max-w-xl",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`invoa-card relative flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-b-none rounded-t-2xl sm:rounded-2xl shadow-card`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--invoa-border)] px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--invoa-surface-alt)]"
            onClick={onClose}
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="no-print fixed right-4 top-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const icon =
          t.kind === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          ) : t.kind === "warning" ? (
            <AlertTriangle className="h-5 w-5 text-goldSpark shrink-0" />
          ) : t.kind === "error" ? (
            <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
          ) : (
            <Info className="h-5 w-5 text-skyGlow shrink-0" />
          );
        return (
          <div
            key={t.id}
            className="invoa-card flex items-start gap-3 p-3.5 shadow-card"
            role="status"
          >
            {icon}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-snug">{t.title}</p>
              {t.detail && <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">{t.detail}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded-lg p-1 text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
              aria-label="Tutup notifikasi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
