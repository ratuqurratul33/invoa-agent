import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bot,
  Boxes,
  Calculator,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Percent,
  Receipt,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import type { UiMode } from "../types/domain";
import { ToastStack } from "../components/ui/Primitives";
import { VoaAgentDrawer } from "../components/VoaAgentDrawer";

const NAV_ITEMS = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/app/invoices", label: "Invoice & Kwitansi", icon: FileText },
  { to: "/app/partners", label: "Mitra", icon: Users },
  { to: "/app/menus", label: "Menu & HPP", icon: Calculator },
  { to: "/app/stock", label: "Bahan & Stok", icon: Boxes },
  { to: "/app/expenses", label: "Pengeluaran", icon: Receipt },
  { to: "/app/cash", label: "Kas & Laporan", icon: Wallet },
  { to: "/app/campaigns", label: "Campaign & Diskon", icon: Percent },
];

export function AppShell() {
  const {
    profile, remote,
    theme,
    toggleTheme,
    uiMode,
    setUiMode,
    setVoaOpen,
    signOut,
    toasts,
    dismissToast,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const currentLabel =
    NAV_ITEMS.find((i) => location.pathname.startsWith(i.to))?.label ??
    (location.pathname.startsWith("/app/settings") ? "Pengaturan & Audit" : "INVOA Agent");

  return (
    <div className="min-h-screen bg-[var(--invoa-bg)] text-[var(--invoa-text)]">
      {/* Desktop 248px Left Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-[var(--invoa-border)] bg-[var(--invoa-surface)] lg:flex">
        <div className="flex items-center gap-3 border-b border-[var(--invoa-border)] px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cobalt to-skyGlow font-black text-white shadow-glow">
            IN
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight">INVOA Agent</p>
            <p className="truncate text-[11px] text-[var(--invoa-muted)]">{profile.name}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    isActive
                      ? "bg-cobalt text-white shadow-glow"
                      : "text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
                  }`
                }
              >
                <Icon className="h-4.5 w-4.5 shrink-0" size={18} />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}

          <div className="my-3 border-t border-[var(--invoa-border)]" />

          <NavLink
            to="/app/settings"
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                isActive
                  ? "bg-cobalt text-white shadow-glow"
                  : "text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
              }`
            }
          >
            <Settings size={18} />
            <span>Pengaturan &amp; Audit</span>
          </NavLink>
        </nav>

        <div className="space-y-2 border-t border-[var(--invoa-border)] p-3">
          <button
            type="button"
            className="invoa-btn invoa-btn-primary w-full"
            onClick={() => setVoaOpen(true)}
          >
            <Bot className="h-4 w-4" />
            Tanya VOA Agent
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="invoa-btn invoa-btn-secondary flex-1 px-2 text-xs"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-goldSpark" /> : <Moon className="h-4 w-4" />}
              {theme === "dark" ? "Light" : "Dark"}
            </button>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate("/");
              }}
              className="invoa-btn invoa-btn-secondary px-3 text-xs text-rose-400"
              aria-label="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-h-screen flex-col lg:pl-[248px]">
        {/* Top Bar (Mobile & Desktop Context Strip) */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--invoa-border)] bg-[var(--invoa-surface)]/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cobalt to-skyGlow text-xs font-black text-white lg:hidden">
              IN
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">{currentLabel}</p>
              <p className="truncate text-[11px] text-[var(--invoa-muted)]">
                {profile.name} • {remote ? "Terhubung ke API" : "Demo Sintetis (IDR)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!remote && (
            <div className="hidden items-center gap-1 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-1 sm:flex">
              {(["normal", "loading", "empty", "error"] as UiMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setUiMode(m)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                    uiMode === m
                      ? "bg-cobalt text-white"
                      : "text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>)}

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] lg:hidden"
              aria-label="Ganti tema"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-goldSpark" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
          <fieldset disabled={remote?.busy} className="min-w-0"><Outlet /></fieldset>
        </main>
      </div>

      {/* Mobile 5-slot Floating Pill Bottom Nav with Center VOA Orb */}
      <nav
        className="no-print fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-sm -translate-x-1/2 items-center justify-between rounded-full border border-skyGlow/25 bg-[var(--invoa-surface)]/95 px-2 py-1.5 shadow-card backdrop-blur-lg lg:hidden"
        aria-label="Navigasi bawah"
      >
        <NavLink
          to="/app/dashboard"
          className={({ isActive }) =>
            `flex h-11 w-12 flex-col items-center justify-center rounded-full text-[10px] font-semibold ${
              isActive ? "text-skyGlow" : "text-[var(--invoa-muted)]"
            }`
          }
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/app/invoices"
          className={({ isActive }) =>
            `flex h-11 w-12 flex-col items-center justify-center rounded-full text-[10px] font-semibold ${
              isActive ? "text-skyGlow" : "text-[var(--invoa-muted)]"
            }`
          }
        >
          <FileText className="h-5 w-5" />
          <span>Invoice</span>
        </NavLink>

        {/* Center VOA Orb */}
        <button
          type="button"
          onClick={() => setVoaOpen(true)}
          className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-cobalt via-[#4962FF] to-skyGlow text-white shadow-glow ring-4 ring-[var(--invoa-bg)] transition active:scale-95"
          aria-label="Buka VOA AI Agent"
        >
          <Bot className="h-7 w-7" />
        </button>

        <NavLink
          to="/app/expenses"
          className={({ isActive }) =>
            `flex h-11 w-12 flex-col items-center justify-center rounded-full text-[10px] font-semibold ${
              isActive ? "text-skyGlow" : "text-[var(--invoa-muted)]"
            }`
          }
        >
          <Receipt className="h-5 w-5" />
          <span>Biaya</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex h-11 w-12 flex-col items-center justify-center rounded-full text-[10px] font-semibold text-[var(--invoa-muted)]"
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile All-8-Menus Sheet */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-[var(--invoa-border)] bg-[var(--invoa-surface)] p-5 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-extrabold">Semua Menu (8 + Pengaturan)</h2>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--invoa-surface-alt)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 text-xs font-bold ${
                        isActive
                          ? "border-cobalt bg-cobalt text-white"
                          : "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
              <NavLink
                to="/app/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] px-3 text-xs font-bold"
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Pengaturan &amp; Audit</span>
              </NavLink>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  signOut();
                  navigate("/");
                }}
                className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-bold text-rose-400"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <VoaAgentDrawer />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
