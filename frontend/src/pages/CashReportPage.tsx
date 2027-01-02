import { readCashReport } from "../data/snapshot";
import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, Landmark, Smartphone, Wallet } from "lucide-react";
import { useApp } from "../data/demoStore";
import { formatDateId, formatRupiah } from "../utils/format";
import { Badge, PageHeader, StatCard, StateGate } from "../components/ui/Primitives";

export function CashReportPage() {
  const { uiMode, setUiMode, cashAccounts, cashMovements, notify, remote } = useApp();
  const [accountFilter, setAccountFilter] = useState("all");

  const api = remote?.api;
  const dashboard = remote?.dashboard;
  const params = new URLSearchParams();
  if (dashboard?.startDate) params.set("start_date", dashboard.startDate);
  if (dashboard?.endDate) params.set("end_date", dashboard.endDate);
  if (accountFilter !== "all") params.set("cash_account_id", accountFilter);
  const query = params.toString();
  type Report = Awaited<ReturnType<typeof readCashReport>>;
  const [result, setResult] = useState<{ query: string; dashboard: typeof dashboard; data?: Report }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!api) return;
    const controller = new AbortController();
    setResult(undefined);
    readCashReport(api, query, controller.signal).then(
      data => { if (!controller.signal.aborted) setResult({ query, dashboard, data }); },
      () => { if (!controller.signal.aborted) setResult({ query, dashboard }); },
    );
    return () => controller.abort();
  }, [api, query, dashboard, retry]);
  const current = result?.query === query && result.dashboard === dashboard ? result : undefined;
  const report = current?.data;
  const filtered = api ? (report?.items ?? []) : cashMovements.filter(
    (m) => accountFilter === "all" || m.accountId === accountFilter,
  );
  const totalIn = report?.cashInRp ?? filtered.filter((m) => m.direction === "in").reduce((s, m) => s + m.amountRp, 0);
  const totalOut = report?.cashOutRp ?? filtered.filter((m) => m.direction === "out").reduce((s, m) => s + m.amountRp, 0);

  function demoCsv() {
    const quote = (s: string) => {
      const plain = s.replace(/[\r\n\t\0]/g, " ");
      const guard = /^[\s\u200b]*[=+@＝＋－＠-]/.test(plain) ? "'" : "";
      return '"' + guard + plain.replace(/"/g, '""') + '"';
    };
    const header = "Tanggal,Akun,Arah,Nominal,Keterangan,Sumber\n";
    const rows = filtered
      .map((m) => {
        const acct = cashAccounts.find((a) => a.id === m.accountId)?.name ?? m.accountId;
        return [m.createdAt.slice(0,10), acct, m.direction, String(m.amountRp), m.label, m.source].map(quote).join(",");
      })
      .join("\n");
    return new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
  }

  async function download(format: "csv" | "pdf") {
    const path = "/api/v1/reports/cash-flow/export?format=" + format + "&" + query;
    const blob = api ? await api.http[format](path).catch(() => null) : demoCsv();
    if (!blob) {
      notify("error", "Laporan belum dapat diunduh. Coba lagi.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "laporan-kas-invoa." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("success", "Laporan diunduh", "laporan-kas-invoa." + format);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Arus Kas"
        title="Kas & Laporan"
        description="Pantau saldo tiap akun kas (Kas Utama & Rekening Bank), mutasi masuk/keluar, serta ekspor arsip CSV."
        actions={
          <div className="flex flex-wrap gap-2">
            {api && <button type="button" disabled={!report} className="invoa-btn invoa-btn-secondary" onClick={() => void download("pdf")}>Unduh PDF</button>}
            <button type="button" disabled={!!api && !report} className="invoa-btn invoa-btn-primary" onClick={() => void download("csv")}>
            <Download className="h-4 w-4" />
            Unduh Arsip CSV
            </button>
          </div>
        }
      />

      <StateGate mode={api && !report ? (current ? "error" : "loading") : uiMode} onRetry={() => api ? setRetry(n => n+1) : setUiMode("normal")}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {cashAccounts.map((a) => (
            <StatCard
              key={a.id}
              label={a.name}
              value={formatRupiah(a.balanceRp)}
              sublabel={
                a.type === "cash"
                  ? "Kas Tunai"
                  : a.type === "ewallet"
                    ? "E-Wallet"
                    : "Rekening Bank"
              }
              icon={
                a.type === "cash" ? (
                  <Wallet className="h-5 w-5" />
                ) : a.type === "ewallet" ? (
                  <Smartphone className="h-5 w-5" />
                ) : (
                  <Landmark className="h-5 w-5" />
                )
              }
              accent={a.type === "cash" ? "cobalt" : a.type === "ewallet" ? "gold" : "sky"}
            />
          ))}
          <StatCard
            label="Total Masuk (Filter)"
            value={formatRupiah(totalIn)}
            icon={<ArrowDownRight className="h-5 w-5" />}
            accent="green"
          />
          <StatCard
            label="Total Keluar (Filter)"
            value={formatRupiah(totalOut)}
            icon={<ArrowUpRight className="h-5 w-5" />}
            accent="red"
          />
        </div>

        <section className="invoa-card mt-6 p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-extrabold">Buku Mutasi Kas{dashboard?.startDate && " • " + formatDateId(dashboard.startDate) + " – " + formatDateId(dashboard.endDate ?? "")}</h2>
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="invoa-input w-full bg-[var(--invoa-surface)] px-3.5 sm:w-56"
            >
              <option value="all">Semua Akun Kas</option>
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/50 px-6 py-10 text-center">
              <img
                src="/assets/voa-mascot/voa-cream-02-invoice.png"
                alt="Belum ada mutasi kas"
                className="mx-auto mb-2.5 h-24 w-auto object-contain drop-shadow-md"
              />
              <h3 className="text-sm font-extrabold">Belum ada mutasi kas</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--invoa-muted)]">
                Setiap pelunasan invoice atau pencatatan pengeluaran akan otomatis masuk ke buku
                mutasi kas di sini.
              </p>
            </div>
          ) : (
          <div className="divide-y divide-[var(--invoa-border)]">
            {filtered.map((m) => {
              const acct = cashAccounts.find((a) => a.id === m.accountId);
              return (
                <div key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.label}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--invoa-muted)]">
                      <span>{formatDateId("date" in m ? String(m.date) : m.createdAt)}</span>
                      <span>• {acct?.name ?? m.accountId}</span>
                      <Badge tone="slate">{m.source}</Badge>
                    </div>
                  </div>
                  <p
                    className={`shrink-0 font-extrabold tabular-nums ${
                      m.direction === "in"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {m.direction === "in" ? "+" : "-"}
                    {formatRupiah(m.amountRp)}
                  </p>
                </div>
              );
            })}
          </div>
          )}
        </section>
      </StateGate>
    </div>
  );
}
