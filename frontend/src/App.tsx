import { Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./data/demoStore";
import { Workspace } from "./data/Workspace";
import { IntroPage } from "./pages/IntroPage";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { InvoicesPage } from "./pages/InvoicesPage";
import { PartnersPage } from "./pages/PartnersPage";
import { MenuHppPage } from "./pages/MenuHppPage";
import { StockPage } from "./pages/StockPage";
import { ExpensesPage } from "./pages/ExpensesPage";
import { CashReportPage } from "./pages/CashReportPage";
import { CampaignsPage } from "./pages/CampaignsPage";
import { SettingsAuditPage } from "./pages/SettingsAuditPage";

export default function App() {
  return (
    <AppProvider>
      <Routes>
        <Route path="/" element={<IntroPage />} />
        <Route path="/login" element={import.meta.env.VITE_API_BASE_URL ? <Navigate to="/app" replace /> : <LoginPage />} />
        <Route path="/health" element={<main style={{ padding: "2rem" }}><h1>OK</h1><p>INVOA frontend healthy.</p></main>} />

        <Route path="/app" element={<Workspace />}>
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
    </AppProvider>
  );
}
