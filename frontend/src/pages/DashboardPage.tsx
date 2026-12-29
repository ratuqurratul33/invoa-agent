import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Eye,
  EyeOff,
  FileClock,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import { formatDateId, formatRupiah } from "../utils/format";
import { Badge, PageHeader, StatCard, StateGate } from "../components/ui/Primitives";

export function DashboardPage() {
  const {
    uiMode,
    setUiMode,
    remote, cashAccounts,
    cashMovements,
    invoices,
    expenses,
    ingredients,
    setVoaOpen,
  } = useApp();
  const [hideBalance, setHideBalance] = useState(false);

  const totalCash = remote?.dashboard.totalCashRp ?? cashAccounts.reduce((s, a) => s + a.balanceRp, 0);
  // Revenue counts ONLY non-historical paid invoices (BR-15 & SRS)
  const receivedRevenue = remote?.dashboard.receivedRevenueRp ?? invoices
    .filter((i) => i.status === "paid" && !i.isHistorical)
    .reduce((s, i) => s + i.totalRp, 0);
  const totalExpenses = remote?.dashboard.totalExpensesRp ?? expenses.filter((e) => !e.isHistorical).reduce((s, e) => s + e.amountRp, 0);
  const unpaidInvoices = invoices.filter((i) => i.status === "unpaid");
  const priceMismatchItems = ingredients.filter(
    (i) => i.latestPurchasePriceRp !== i.baseUnitPriceRp,
  );
  const lowStockItems = ingredients.filter((i) => i.stockBase <= i.minimumBase);

  return (
    <div>
      <PageHeader
        eyebrow="M04 • Ringkasan Usaha"
        title="Dashboard Utama"
        description="Fokus pada kas masuk diterima, pengeluaran, saldo kas, dan status invoice. Detail stok & HPP tersedia di menu masing-masing."
        actions={
          <>
            <button
              type="button"
              className="invoa-btn invoa-btn-secondary"
              onClick={() => setHideBalance((h) => !h)}
            >
              {hideBalance ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              {hideBalance ? "Tampilkan Saldo" : "Sembunyikan"}
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setVoaOpen(true)}>
              <Bot className="h-4 w-4" />
              Minta VOA Buat Draft
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Saldo Kas"
            value={hideBalance ? "Rp •••••••" : formatRupiah(totalCash)}
            sublabel={cashAccounts.map((a) => `${a.name}: ${hideBalance ? "•••" : formatRupiah(a.balanceRp)}`).join(" • ")}
            icon={<Wallet className="h-5 w-5" />}
            accent="cobalt"
          />
          <StatCard
            label="Pemasukan Diterima"
            value={hideBalance ? "Rp •••••••" : formatRupiah(receivedRevenue)}
            sublabel="Hanya dari invoice Lunas (non-historis)"
            icon={<TrendingUp className="h-5 w-5" />}
            accent="green"
          />
          <StatCard
            label="Pengeluaran"
            value={hideBalance ? "Rp •••••••" : formatRupiah(totalExpenses)}
            sublabel={`${expenses.length} transaksi dicatat`}
            icon={<TrendingDown className="h-5 w-5" />}
            accent="red"
          />
          <StatCard
            label="Invoice Belum Dibayar"
            value={`${unpaidInvoices.length} invoice`}
            sublabel={`Nilai: ${formatRupiah(unpaidInvoices.reduce((s, i) => s + i.totalRp, 0))}`}
            icon={<FileClock className="h-5 w-5" />}
            accent="gold"
          />
        </div>

        {/* Alerts & Needs Attention */}
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="invoa-card p-5 lg:col-span-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-base font-extrabold">Perlu Perhatian</h2>
              <Badge tone={priceMismatchItems.length + unpaidInvoices.length + lowStockItems.length > 0 ? "gold" : "green"}>
                {priceMismatchItems.length + unpaidInvoices.length + lowStockItems.length} item
              </Badge>
            </div>

            <div className="space-y-2.5">
              {priceMismatchItems.map((ing) => (
                <Link
                  key={ing.id}
                  to="/app/menus"
                  className="flex items-start gap-3 rounded-xl border border-goldSpark/35 bg-goldSpark/10 p-3 text-xs transition hover:border-goldSpark"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-goldSpark" />
                  <div>
                    <p className="font-bold">Harga beli {ing.name} berubah</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      Dasar HPP {formatRupiah(ing.baseUnitPriceRp)}/{ing.baseUnit} vs beli baru{" "}
                      {formatRupiah(ing.latestPurchasePriceRp)}/{ing.baseUnit}. Perlu persetujuan terpisah.
                    </p>
                  </div>
                </Link>
              ))}

              {unpaidInvoices.map((inv) => (
                <Link
                  key={inv.id}
                  to="/app/invoices"
                  className="flex items-start gap-3 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-3 text-xs transition hover:border-skyGlow/50"
                >
                  <FileClock className="mt-0.5 h-4 w-4 shrink-0 text-skyGlow" />
                  <div>
                    <p className="font-bold">{inv.number} — {inv.customerName}</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      Belum Dibayar • {formatRupiah(inv.totalRp)} • Jatuh tempo {formatDateId(inv.dueDate)}
                    </p>
                  </div>
                </Link>
              ))}

              {lowStockItems.map((ing) => (
                <Link
                  key={ing.id}
                  to="/app/stock"
                  className="flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div>
                    <p className="font-bold">Stok menipis: {ing.name}</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      Sisa {ing.stockBase} {ing.baseUnit} (batas aman {ing.minimumBase} {ing.baseUnit}).
                    </p>
                  </div>
                </Link>
              ))}

              {priceMismatchItems.length === 0 && unpaidInvoices.length === 0 && lowStockItems.length === 0 && (
                <p className="rounded-xl bg-emerald-500/10 p-4 text-xs text-emerald-400">
                  Semua indikator aman! Tidak ada alert harga bahan, invoice jatuh tempo, atau stok menipis.
                </p>
              )}
            </div>
          </section>

          {/* Recent Cash Movements */}
          <section className="invoa-card p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-base font-extrabold">Mutasi Kas Terbaru</h2>
              <Link to="/app/cash" className="text-xs font-semibold text-skyGlow hover:underline">
                Lihat semua →
              </Link>
            </div>

            <div className="divide-y divide-[var(--invoa-border)]">
              {cashMovements.slice(0, 6).map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        m.direction === "in"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {m.direction === "in" ? (
                        <ArrowDownRight className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{m.label}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--invoa-muted)]">
                        <span>{formatDateId(m.createdAt)}</span>
                        <Badge tone="slate">{m.source}</Badge>
                      </div>
                    </div>
                  </div>
                  <p
                    className={`shrink-0 text-sm font-extrabold tabular-nums ${
                      m.direction === "in" ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {m.direction === "in" ? "+" : "-"}
                    {formatRupiah(m.amountRp)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </StateGate>
    </div>
  );
}
