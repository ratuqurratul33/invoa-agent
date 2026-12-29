import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppProvider } from "./data/demoStore";
import { AppShell } from "./layouts/AppShell";

const IntroPage = lazy(() => import("./pages/IntroPage").then((m) => ({ default: m.IntroPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("./pages/RegisterPage").then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  import("./pages/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage })),
);
const DashboardPage = lazy(() => import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const InvoicesPage = lazy(() => import("./pages/InvoicesPage").then((m) => ({ default: m.InvoicesPage })));
const PartnersPage = lazy(() => import("./pages/PartnersPage").then((m) => ({ default: m.PartnersPage })));
const MenuHppPage = lazy(() => import("./pages/MenuHppPage").then((m) => ({ default: m.MenuHppPage })));
const StockPage = lazy(() => import("./pages/StockPage").then((m) => ({ default: m.StockPage })));
const ExpensesPage = lazy(() => import("./pages/ExpensesPage").then((m) => ({ default: m.ExpensesPage })));
const CashReportPage = lazy(() => import("./pages/CashReportPage").then((m) => ({ default: m.CashReportPage })));
const CampaignsPage = lazy(() => import("./pages/CampaignsPage").then((m) => ({ default: m.CampaignsPage })));
const SettingsAuditPage = lazy(() =>
  import("./pages/SettingsAuditPage").then((m) => ({ default: m.SettingsAuditPage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-cobalt dark:text-skyGlow" aria-label="Memuat halaman" />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<IntroPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/health" element={<main style={{ padding: "2rem" }}><h1>OK</h1><p>INVOA frontend healthy.</p></main>} />

          <Route path="/app" element={<AppShell />}>
            <Route index element={<Navigate to="/app/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="invoices" element={<InvoicesPage />} />
            <Route path="partners" element={<PartnersPage />} />
            <Route path="menus" element={<MenuHppPage />} />
            <Route path="stock" element={<StockPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="cash" element={<CashReportPage />} />
            <Route path="campaigns" element={<CampaignsPage />} />
            <Route path="settings" element={<SettingsAuditPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppProvider>
  );
}
