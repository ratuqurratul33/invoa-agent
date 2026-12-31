import { NavLink } from "react-router-dom";
import { LogOut, Moon, Settings, Sun } from "lucide-react";
import { NAV_ITEMS } from "./navConfig";

interface DesktopSidebarProps {
  businessName: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenVoa: () => void;
  onSignOut: () => void;
}

export function DesktopSidebar({
  businessName,
  theme,
  onToggleTheme,
  onOpenVoa,
  onSignOut,
}: DesktopSidebarProps) {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[42px] items-center gap-3 rounded-lg px-3.5 text-sm font-semibold transition ${
      isActive
        ? "bg-cobalt text-white shadow-sm"
        : "text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
    }`;

  return (
    <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-[var(--invoa-border)] bg-[var(--invoa-surface)] lg:flex">
      <div className="flex items-center gap-3 border-b border-[var(--invoa-border)] px-5 py-4">
        <img
          src="/assets/invoa-app-logo.png"
          alt="INVOA Agent Logo"
          className="h-10 w-10 shrink-0 rounded-xl object-contain shadow-md"
        />
        <div className="min-w-0">
          <p className="text-sm font-extrabold tracking-tight">INVOA Agent</p>
          <p className="truncate text-[11px] text-[var(--invoa-muted)]">{businessName}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu utama desktop">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} className={linkClass}>
              <Icon size={18} className="shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}

        <div className="my-3 border-t border-[var(--invoa-border)]" />

        <NavLink to="/app/settings" className={linkClass}>
          <Settings size={18} className="shrink-0" />
          <span>Pengaturan &amp; Audit</span>
        </NavLink>
      </nav>

      <div className="space-y-2 border-t border-[var(--invoa-border)] p-3">
        <button type="button" className="invoa-btn invoa-btn-primary w-full" onClick={onOpenVoa}>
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
            onClick={onSignOut}
            className="invoa-btn invoa-btn-secondary px-3 text-xs text-rose-600 dark:text-rose-400"
            aria-label="Keluar"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
