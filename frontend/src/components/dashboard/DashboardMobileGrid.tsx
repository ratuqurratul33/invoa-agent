import { Link } from "react-router-dom";
import { Boxes, Calculator, FileText, Receipt, Users, Wallet } from "lucide-react";

const MOBILE_ITEMS = [
  { to: "/app/invoices", label: "Invoice", icon: FileText, bg: "bg-[#EEF2FF] text-[#2B46F5] dark:bg-cobalt/20 dark:text-skyGlow" },
  { to: "/app/stock", label: "Bahan & Stok", icon: Boxes, bg: "bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-500/20 dark:text-emerald-300" },
  { to: "/app/menus", label: "Menu & HPP", icon: Calculator, bg: "bg-[#FEF3C7] text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300" },
  { to: "/app/expenses", label: "Pengeluaran", icon: Receipt, bg: "bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-500/20 dark:text-rose-300" },
  { to: "/app/partners", label: "Mitra", icon: Users, bg: "bg-[#E0F2FE] text-[#0369A1] dark:bg-sky-500/20 dark:text-sky-300" },
  { to: "/app/cash", label: "Riwayat Kas", icon: Wallet, bg: "bg-[#CCFBF1] text-[#0F766E] dark:bg-teal-500/20 dark:text-teal-300" },
];

export function DashboardMobileGrid() {
  return (
    <section className="mt-6 lg:hidden" aria-label="Pintasan kelola usaha">
      <h2 className="mb-3 text-base font-extrabold">Kelola Usaha</h2>
      <div className="grid grid-cols-3 gap-2.5">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="flex flex-col items-center gap-2 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface)] px-2 py-3 text-center shadow-sm transition active:scale-95"
            >
              <span className={`flex h-11 w-11 items-center justify-center rounded-full ${item.bg}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-bold leading-tight text-[var(--invoa-text)]">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
