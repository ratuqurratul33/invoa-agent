import {
  Boxes,
  Calculator,
  FileText,
  LayoutDashboard,
  Percent,
  Receipt,
  Users,
  Wallet,
} from "lucide-react";

export const NAV_ITEMS = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/app/invoices", label: "Invoice & Kwitansi", icon: FileText },
  { to: "/app/partners", label: "Mitra", icon: Users },
  { to: "/app/menus", label: "Menu & HPP", icon: Calculator },
  { to: "/app/stock", label: "Bahan & Stok", icon: Boxes },
  { to: "/app/expenses", label: "Pengeluaran", icon: Receipt },
  { to: "/app/cash", label: "Kas & Laporan", icon: Wallet },
  { to: "/app/campaigns", label: "Campaign & Diskon", icon: Percent },
];
