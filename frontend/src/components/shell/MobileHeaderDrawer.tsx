import { NavLink } from "react-router-dom";
import { LogOut, Moon, Settings, Sun, X } from "lucide-react";
import { NAV_ITEMS } from "./navConfig";

interface MobileHeaderDrawerProps {
  open: boolean;
  onClose: () => void;
  businessName: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenVoa: () => void;
  onSignOut: () => void;
}

export function MobileHeaderDrawer({
  open,
  onClose,
  businessName,
  theme,
  onToggleTheme,
  onOpenVoa,
  onSignOut,
}: MobileHeaderDrawerProps) {
  if (!open) return null;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-3 rounded-lg px-3.5 text-sm font-semibold transition ${
      isActive
        ? "bg-cobalt text-white shadow-sm"
        : "text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
    }`;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex bg-black/55 backdrop-blur-[2px] lg:hidden"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-[280px] max-w-[84vw] flex-col border-r border-[var(--invoa-border)] bg-[var(--invoa-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Navigasi samping mobile"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--invoa-border)] px-4 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/assets/invoa-app-logo.png"
              alt="INVOA Agent Logo"
              className="h-9 w-9 shrink-0 rounded-xl object-contain shadow-sm"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">INVOA Agent</p>
              <p className="truncate text-[11px] text-[var(--invoa-muted)]">{businessName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--invoa-surface-alt)]"
            aria-label="Tutup menu samping"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu utama mobile">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} onClick={onClose} className={linkClass}>
                <Icon size={18} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}

          <div className="my-3 border-t border-[var(--invoa-border)]" />

          <NavLink to="/app/settings" onClick={onClose} className={linkClass}>
            <Settings size={18} className="shrink-0" />
            <span>Pengaturan &amp; Audit</span>
          </NavLink>
        </nav>

        <div className="space-y-2 border-t border-[var(--invoa-border)] p-3">
          <button
            type="button"
            className="invoa-btn invoa-btn-primary w-full"
            onClick={() => {
              onClose();
              onOpenVoa();
            }}
          >
            <img
              src="/assets/voa-mascot/voa-head-icon.png"
              alt=""
              className="h-5 w-5 rounded-full bg-white/15 object-contain p-0.5"
            />
            Tanya VOA Agent
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="invoa-btn invoa-btn-secondary flex-1 px-2 text-xs"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-goldSpark" /> : <Moon className="h-4 w-4" />}
              {theme === "dark" ? "Light" : "Dark"}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="invoa-btn invoa-btn-secondary px-3 text-xs text-rose-600 dark:text-rose-400"
              aria-label="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
