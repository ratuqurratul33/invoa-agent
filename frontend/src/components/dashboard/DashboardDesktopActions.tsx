import { Link } from "react-router-dom";
import { FileText, Receipt, Users, Wallet } from "lucide-react";

const DESKTOP_ACTIONS = [
  { to: "/app/invoices", label: "Buat Invoice Baru", desc: "Catat tagihan pelanggan", icon: FileText, tint: "bg-[#EEF2FF] text-[#2B46F5] dark:bg-cobalt/20 dark:text-skyGlow" },
  { to: "/app/expenses", label: "Catat Pengeluaran", desc: "Biaya & OCR bon belanja", icon: Receipt, tint: "bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-500/20 dark:text-rose-300" },
  { to: "/app/partners", label: "Tambah Mitra", desc: "Pelanggan & pemasok", icon: Users, tint: "bg-[#E0F2FE] text-[#0369A1] dark:bg-sky-500/20 dark:text-sky-300" },
  { to: "/app/cash", label: "Lihat Buku Kas", desc: "Mutasi & ekspor CSV", icon: Wallet, tint: "bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-500/20 dark:text-emerald-300" },
];

export function DashboardDesktopActions() {
  return (
    <div className="mt-4 hidden grid-cols-4 gap-3 lg:grid">
      {DESKTOP_ACTIONS.map((a) => {
        const Icon = a.icon;
        return (
          <Link
            key={a.to}
            to={a.to}
            className="invoa-card flex items-center gap-3 p-3.5 transition hover:-translate-y-0.5 hover:border-cobalt/50"
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${a.tint}`}>
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold">{a.label}</p>
              <p className="truncate text-[11px] text-[var(--invoa-muted)]">{a.desc}</p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
