import { useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu, Moon, Sun } from "lucide-react";
import { useApp } from "../data/demoStore";
import { ToastStack } from "../components/ui/Primitives";
import { VoaAgentDrawer } from "../components/VoaAgentDrawer";
import { NAV_ITEMS } from "../components/shell/navConfig";
import { DesktopSidebar } from "../components/shell/DesktopSidebar";
import { MobileHeaderDrawer } from "../components/shell/MobileHeaderDrawer";
import { VoaCompanionDesktop } from "../components/shell/VoaCompanionDesktop";
import { VoaButtonMobile } from "../components/shell/VoaButtonMobile";

export function AppShell() {
  const {
    authenticated,
    profile,
    theme,
    toggleTheme,
    voaOpen,
    setVoaOpen,
    signOut,
    toasts,
    dismissToast,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voaBubbleOpen, setVoaBubbleOpen] = useState(true);
  const location = useLocation();
  const navigate = useNavigate();

  if (!authenticated) {
    return <Navigate to="/login" replace />;
  }

  const currentLabel =
    NAV_ITEMS.find((i) => location.pathname.startsWith(i.to))?.label ??
    (location.pathname.startsWith("/app/settings") ? "Pengaturan & Audit" : "INVOA Agent");

  const firstName = profile.ownerName?.trim().split(/\s+/)[0] || "Kak";

  function handleSignOut() {
    signOut();
    navigate("/");
  }

  return (
    <div className="min-h-screen bg-[var(--invoa-bg)] text-[var(--invoa-text)]">
      {/* Desktop Layout: Fixed Left Sidebar */}
      <DesktopSidebar
        businessName={profile.name}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenVoa={() => setVoaOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Shared Content Frame */}
      <div className="flex min-h-screen flex-col lg:pl-[248px]">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--invoa-border)] bg-[var(--invoa-surface)]/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] text-[var(--invoa-text)] transition hover:border-cobalt lg:hidden"
              aria-label="Buka menu samping"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src="/assets/invoa-app-logo.png"
              alt="INVOA"
              className="h-9 w-9 shrink-0 rounded-lg object-contain shadow-sm lg:hidden"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">{currentLabel}</p>
              <p className="truncate text-[11px] text-[var(--invoa-muted)]">
                {profile.name} • {profile.ownerName} ({profile.currency})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] lg:hidden"
            aria-label="Ganti tema"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-goldSpark" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pb-24 pt-5 lg:px-8 lg:pb-10 lg:pt-7">
          <Outlet />
        </main>
      </div>

      {/* Mobile Floating VOA Head Button & Slide-Out Drawer */}
      {!voaOpen && !mobileMenuOpen && <VoaButtonMobile onOpenVoa={() => setVoaOpen(true)} />}
      <MobileHeaderDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        businessName={profile.name}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenVoa={() => setVoaOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Desktop Compact Full-Body VOA Companion */}
      {!voaOpen && (
        <VoaCompanionDesktop
          firstName={firstName}
          bubbleOpen={voaBubbleOpen}
          onDismissBubble={() => setVoaBubbleOpen(false)}
          onOpenVoa={() => setVoaOpen(true)}
        />
      )}

      <VoaAgentDrawer />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
