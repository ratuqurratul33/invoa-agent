import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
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
import { DashboardMobileGrid } from "../components/dashboard/DashboardMobileGrid";
import { DashboardDesktopActions } from "../components/dashboard/DashboardDesktopActions";

export function DashboardPage() {
  const {
    uiMode,
    setUiMode,
    remote, cashAccounts,
    cashMovements,
    invoices,
    expenses,
    ingredients,
  } = useApp();
  const [hideBalance, setHideBalance] = useState(false);

  const totalCash = remote?.dashboard.totalCashRp ?? cashAccounts.reduce((s, a) => s + a.balanceRp, 0);
  // API counts actual payments, including new settlements on imported unpaid invoices.
  const stats = remote?.dashboard.invoices;
  const period = remote?.dashboard.startDate && remote.dashboard.endDate
    ? formatDateId(remote.dashboard.startDate) + " – " + formatDateId(remote.dashboard.endDate)
    : "";
  const alerts = remote?.dashboard.notifications;
  const hpp = alerts?.filter(a => a.kind === "hpp_review") ?? [];
  const attention = invoices.filter(i => i.status === "unpaid" &&
    (!alerts || alerts.some(a => a.refId === i.id && ["overdue","due_soon"].includes(a.kind))));
  const receivedRevenue = remote?.dashboard.receivedRevenueRp ?? invoices
    .filter((i) => i.status === "paid" && !i.isHistorical)
    .reduce((s, i) => s + i.totalRp, 0);
  const totalExpenses = remote?.dashboard.totalExpensesRp ?? expenses.filter((e) => !e.isHistorical).reduce((s, e) => s + e.amountRp, 0);
  const unpaidInvoices = invoices.filter((i) => i.status === "unpaid");
  const paidInvoices = invoices.filter((i) => i.status === "paid");
  const draftInvoices = invoices.filter((i) => i.status === "draft");
  const cancelledInvoices = invoices.filter((i) => i.status === "cancelled");
  const priceMismatchItems = ingredients.filter(
    (i) => alerts ? alerts.some(a => a.kind === "price_changed" && a.refId === i.id) : i.latestPurchasePriceRp !== i.baseUnitPriceRp,
  );
  const lowStockItems = ingredients.filter((i) => alerts ? alerts.some(a => ["low_stock","out_of_stock"].includes(a.kind) && a.refId === i.id) : i.stockBase <= i.minimumBase);
  const attentionCount = attention.length + priceMismatchItems.length + lowStockItems.length + hpp.length;

  // Build last 7 days cash flow buckets (Kas Masuk vs Kas Keluar)
  const last7Days = remote?.dashboard.cashFlow?.map(day => ({
    iso: day.date, cashIn: day.cashInRp, cashOut: day.cashOutRp,
    label: new Date(day.date + "T00:00:00+07:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }),
  })) ?? Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
    const cashIn = cashMovements
      .filter((m) => m.direction === "in" && m.createdAt.slice(0, 10) === iso)
      .reduce((s, m) => s + m.amountRp, 0);
    const cashOut = cashMovements
      .filter((m) => m.direction === "out" && m.createdAt.slice(0, 10) === iso)
      .reduce((s, m) => s + m.amountRp, 0);
    return { iso, label, cashIn, cashOut };
  });
  const maxFlow = Math.max(1, ...last7Days.flatMap((d) => [d.cashIn, d.cashOut]));
  const hasAnyFlow = last7Days.some((d) => d.cashIn > 0 || d.cashOut > 0);

  // Donut chart segments for invoice status
  const invoiceSegments = [
    { label: "Lunas", count: stats?.paid ?? paidInvoices.length, color: "#10B981", dot: "bg-emerald-500" },
    { label: "Belum Dibayar", count: stats?.unpaid ?? unpaidInvoices.length, color: "#F59E0B", dot: "bg-amber-400" },
    { label: "Draf", count: stats?.draft ?? draftInvoices.length, color: "#2B46F5", dot: "bg-[#2B46F5]" },
    { label: "Batal", count: stats?.cancelled ?? cancelledInvoices.length, color: "#94A3B8", dot: "bg-slate-400" },
  ];
  const totalInvoices = invoiceSegments.reduce((sum, s) => sum + s.count, 0);
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let donutOffset = 0;

  return (
    <div>
      <PageHeader
        eyebrow="Ringkasan Usaha"
        title="Dashboard Utama"
        description="Fokus pada kas masuk diterima, pengeluaran, saldo kas, dan status invoice. Detail stok & HPP tersedia di menu masing-masing."
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard
            label="Total Saldo Kas"
            labelAction={
              <button
                type="button"
                onClick={() => setHideBalance((h) => !h)}
                aria-label={hideBalance ? "Tampilkan saldo" : "Sembunyikan saldo"}
                title={hideBalance ? "Tampilkan saldo" : "Sembunyikan saldo"}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--invoa-muted)] transition hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
              >
                {hideBalance ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            }
            value={hideBalance ? "Rp •••••••" : formatRupiah(totalCash)}
            sublabel={cashAccounts.map((a) => `${a.name}: ${hideBalance ? "•••" : formatRupiah(a.balanceRp)}`).join(" • ")}
            icon={<Wallet className="h-5 w-5" />}
            accent="cobalt"
          />
          <StatCard
            label="Pemasukan Diterima"
            value={hideBalance ? "Rp •••••••" : formatRupiah(receivedRevenue)}
            sublabel={remote ? period : "Hanya dari invoice Lunas (non-historis)"}
            icon={<TrendingUp className="h-5 w-5" />}
            accent="green"
          />
          <StatCard
            label="Pengeluaran"
            value={hideBalance ? "Rp •••••••" : formatRupiah(totalExpenses)}
            sublabel={`${remote?.dashboard.expenseCount ?? expenses.length} transaksi${remote ? " • " + period : " dicatat"}`}
            icon={<TrendingDown className="h-5 w-5" />}
            accent="red"
          />
          <StatCard
            label="Invoice Belum Dibayar"
            value={`${stats?.unpaid ?? unpaidInvoices.length} invoice`}
            sublabel={`Nilai: ${formatRupiah(stats?.outstandingRp ?? unpaidInvoices.reduce((s, i) => s + i.totalRp, 0))}`}
            icon={<FileClock className="h-5 w-5" />}
            accent="gold"
          />
        </div>

        {/* Mobile Quick-Access Grid (separated component) */}
        <DashboardMobileGrid />

        {/* Visual Charts Row — Cash Flow & Invoice Status Donut (BR-16 compliant) */}
        <div className="mt-6 grid gap-4 lg:grid-cols-12">
          {/* 7-Day Cash Flow Bar Chart */}
          <section className="invoa-card p-5 lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold">Arus Kas 7 Hari Terakhir</h2>
                <p className="text-[11px] text-[var(--invoa-muted)]">
                  Perbandingan kas masuk dan kas keluar tercatat
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-[var(--invoa-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Masuk
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" /> Keluar
                </span>
              </div>
            </div>

            <div className="relative flex h-[196px] flex-col justify-end rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/40 px-4 pb-3 pt-6">
              {/* Subtle horizontal grid lines */}
              <div className="pointer-events-none absolute inset-x-4 bottom-9 top-6 flex flex-col justify-between">
                {[0, 1, 2].map((g) => (
                  <div key={g} className="w-full border-t border-dashed border-[var(--invoa-border)]" />
                ))}
              </div>

              {!hasAnyFlow && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-6">
                  <span className="rounded-full border border-[var(--invoa-border)] bg-[var(--invoa-surface)]/95 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--invoa-muted)] shadow-sm">
                    Grafik terisi otomatis setelah transaksi pertama dicatat
                  </span>
                </div>
              )}

              <div className="relative z-10 grid flex-1 grid-cols-7 items-end gap-2 sm:gap-3">
                {last7Days.map((day) => {
                  const inPct = hasAnyFlow ? Math.max(day.cashIn > 0 ? 8 : 2, (day.cashIn / maxFlow) * 100) : 6;
                  const outPct = hasAnyFlow ? Math.max(day.cashOut > 0 ? 8 : 2, (day.cashOut / maxFlow) * 100) : 4;
                  return (
                    <div key={day.iso} className="flex h-full flex-col items-center justify-end gap-1.5">
                      <div className="flex h-[126px] w-full items-end justify-center gap-1">
                        <div
                          title={`Masuk ${day.label}: ${formatRupiah(day.cashIn)}`}
                          style={{ height: `${inPct}%` }}
                          className={`w-2.5 rounded-t-md transition-all duration-500 sm:w-3.5 ${
                            hasAnyFlow && day.cashIn > 0
                              ? "bg-gradient-to-t from-emerald-600 to-emerald-400"
                              : "bg-emerald-500/20"
                          }`}
                        />
                        <div
                          title={`Keluar ${day.label}: ${formatRupiah(day.cashOut)}`}
                          style={{ height: `${outPct}%` }}
                          className={`w-2.5 rounded-t-md transition-all duration-500 sm:w-3.5 ${
                            hasAnyFlow && day.cashOut > 0
                              ? "bg-gradient-to-t from-rose-500 to-rose-300"
                              : "bg-rose-400/20"
                          }`}
                        />
                      </div>
                      <span className="max-w-full truncate text-[9.5px] font-semibold text-[var(--invoa-muted)] sm:text-[10.5px]">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Invoice Status Donut Chart */}
          <section className="invoa-card flex flex-col justify-between p-5 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">Status Invoice</h2>
                <p className="text-[11px] text-[var(--invoa-muted)]">
                  Distribusi seluruh tagihan usaha
                </p>
              </div>
              <Link to="/app/invoices" className="text-xs font-semibold text-cobalt hover:underline dark:text-skyGlow">
                Kelola →
              </Link>
            </div>

            <div className="flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row">
              <div className="relative h-[136px] w-[136px] shrink-0">
                <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="var(--invoa-border)"
                    strokeWidth="14"
                  />
                  {totalInvoices > 0 &&
                    invoiceSegments.map((seg) => {
                      if (seg.count === 0) return null;
                      const arc = (seg.count / totalInvoices) * donutCircumference;
                      const currentOffset = donutOffset;
                      donutOffset += arc;
                      return (
                        <circle
                          key={seg.label}
                          cx="60"
                          cy="60"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="14"
                          strokeDasharray={`${arc} ${donutCircumference - arc}`}
                          strokeDashoffset={-currentOffset}
                          strokeLinecap="butt"
                        />
                      );
                    })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-extrabold leading-none tabular-nums">
                    {totalInvoices}
                  </span>
                  <span className="mt-1 text-[10px] font-semibold text-[var(--invoa-muted)]">
                    Invoice
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2 text-xs">
                {invoiceSegments.map((seg) => {
                  const pct = totalInvoices > 0 ? Math.round((seg.count / totalInvoices) * 100) : 0;
                  return (
                    <div
                      key={seg.label}
                      className="flex items-center justify-between rounded-lg bg-[var(--invoa-surface-alt)]/60 px-3 py-1.5"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <span className={`h-2.5 w-2.5 rounded-full ${seg.dot}`} />
                        {seg.label}
                      </span>
                      <span className="font-bold tabular-nums text-[var(--invoa-muted)]">
                        {seg.count} <span className="opacity-75">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Desktop Quick Actions Strip (separated component) */}
        <DashboardDesktopActions />

        {/* Alerts & Needs Attention */}
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="invoa-card p-5 lg:col-span-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-base font-extrabold">Perlu Perhatian</h2>
              <Badge tone={attentionCount > 0 ? "gold" : "green"}>
                {attentionCount} item
              </Badge>
            </div>

            <div className="space-y-2.5">
              {priceMismatchItems.map((ing) => (
                <Link
                  key={ing.id}
                  to="/app/menus"
                  className="flex items-start gap-3 rounded-xl border border-goldSpark/35 bg-goldSpark/10 p-3 text-xs transition hover:border-goldSpark"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-goldSpark" />
                  <div>
                    <p className="font-bold">Harga beli {ing.name} berubah</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      Dasar HPP {formatRupiah(ing.baseUnitPriceRp)}/{ing.baseUnit} vs beli baru{" "}
                      {formatRupiah(ing.latestPurchasePriceRp)}/{ing.baseUnit}. Perlu persetujuan terpisah.
                    </p>
                  </div>
                </Link>
              ))}

              {hpp.map(item => (
                <Link key={"hpp-" + item.refId} to="/app/menus" className="flex items-center gap-3 rounded-xl border border-goldSpark/35 bg-goldSpark/10 p-3 text-xs">
                  <AlertTriangle className="h-4 w-4" /> Tinjau HPP {item.label}
                </Link>
              ))}
              {attention.map((inv) => (
                <Link
                  key={inv.id}
                  to="/app/invoices"
                  className="flex items-start gap-3 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-3 text-xs transition hover:border-cobalt/45 dark:hover:border-skyGlow/50"
                >
                  <FileClock className="mt-0.5 h-4 w-4 shrink-0 text-cobalt dark:text-skyGlow" />
                  <div>
                    <p className="font-bold">{inv.number} — {inv.customerName}</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      {alerts?.some(a => a.kind === "overdue" && a.refId === inv.id) ? "Lewat jatuh tempo" : "Belum Dibayar"} • {formatRupiah(inv.totalRp)} • Jatuh tempo {formatDateId(inv.dueDate)}
                    </p>
                  </div>
                </Link>
              ))}

              {lowStockItems.map((ing) => (
                <Link
                  key={ing.id}
                  to="/app/stock"
                  className="flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs transition hover:border-rose-500/60"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="font-bold">{ing.stockBase <= 0 ? "Stok habis" : "Stok menipis"}: {ing.name}</p>
                    <p className="mt-0.5 text-[var(--invoa-muted)]">
                      Sisa {ing.stockBase} {ing.baseUnit} (batas aman {ing.minimumBase} {ing.baseUnit}).
                    </p>
                  </div>
                </Link>
              ))}

              {attentionCount === 0 && (
                <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Semua indikator aman! Tidak ada alert harga bahan, invoice jatuh tempo, atau stok menipis.
                </p>
              )}
            </div>
          </section>

          {/* Recent Cash Movements */}
          <section className="invoa-card p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-base font-extrabold">Mutasi Kas Terbaru</h2>
              <Link to="/app/cash" className="text-xs font-semibold text-cobalt hover:underline dark:text-skyGlow">
                Lihat semua →
              </Link>
            </div>

            {cashMovements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/50 px-4 py-8 text-center">
                <Wallet className="mx-auto mb-2 h-6 w-6 text-[var(--invoa-muted)] opacity-60" />
                <p className="text-xs font-bold">Belum ada mutasi kas tercatat</p>
                <p className="mt-1 text-[11px] text-[var(--invoa-muted)]">
                  Pelunasan invoice atau pengeluaran baru akan tampil otomatis di sini.
                </p>
              </div>
            ) : (
            <div className="divide-y divide-[var(--invoa-border)]">
              {[...cashMovements].sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 6).map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        m.direction === "in"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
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
                      m.direction === "in"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {m.direction === "in" ? "+" : "-"}
                    {formatRupiah(m.amountRp)}
                  </p>
                </div>
              ))}
            </div>
            )}
          </section>
        </div>
      </StateGate>
    </div>
  );
}
