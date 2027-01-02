import { useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Send,
  Trash2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import type { Invoice, InvoiceLine, InvoiceStatus } from "../types/domain";
import { currentCampaign, businessDate } from "../data/campaign";
import { formatDateId, formatRupiah } from "../utils/format";
import { Badge, EmptyState, FilterPills, Modal, PageHeader, StateGate, type BadgeTone } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

const STATUS_BADGE: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "slate" },
  unpaid: { label: "Belum Dibayar", tone: "gold" },
  paid: { label: "Lunas", tone: "green" },
  cancelled: { label: "Batal", tone: "red" },
};

export function InvoicesPage() {
  const {
    uiMode,
    setUiMode,
    profile,
    partners,
    menus,
    campaigns,
    cashAccounts,
    invoices,
    receipts,
    addPartner,
    createInvoice,
    issueInvoice,
    payInvoice,
    cancelInvoice,
    deliverInvoice, remote, notify,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAccountId, setPayAccountId] = useState("cash_kas_utama");
  const [pdfTarget, setPdfTarget] = useState<{ kind: "invoice" | "receipt"; invoice: Invoice } | null>(null);

  // Draft form state (preserved even while adding inline Mitra!)
  const [customerId, setCustomerId] = useState("");
  const [dueDate, setDueDate] = useState(businessDate());
  const [applyTax, setApplyTax] = useState(profile.taxEnabled);
  const [cashSaleMode, setCashSaleMode] = useState(false);
  const [lines, setLines] = useState<InvoiceLine[]>([]);

  // Inline "+ Tambah Mitra" mini modal inside draft
  const [inlinePartnerOpen, setInlinePartnerOpen] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState("");
  const [newPartnerPhone, setNewPartnerPhone] = useState("");

  const customers = partners.filter((p) => (p.role === "customer" || p.role === "both") && p.active);
  const [page, setPage] = useState(1);
  const filtered = invoices.filter((i) => statusFilter === "all" || i.status === statusFilter);
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);

  // Keep customerId & payAccountId synced to first valid option (QA-01 fix)
  useEffect(() => {
    if (customers.length > 0 && !customers.some((c) => c.id === customerId)) {
      setCustomerId(customers[0].id);
    } else if (customers.length === 0 && customerId) {
      setCustomerId("");
    }
  }, [customers, customerId]);

  useEffect(() => {
    if (!cashAccounts.some((a) => a.active && a.id === payAccountId)) {
      setPayAccountId(cashAccounts.find(a=>a.active)?.id ?? "");
    }
  }, [cashAccounts, payAccountId]);

  const draftSubtotal = lines.reduce((s, l) => s + l.qty * l.unitPriceRp, 0);
  const draftDiscount = lines.reduce((s, l) => {
    const unitDisc =
      l.discountSource === "campaign"
        ? l.campaignDiscountRp
        : l.discountSource === "manual"
          ? l.manualDiscountRp
          : 0;
    return s + Math.min(l.unitPriceRp, unitDisc) * l.qty;
  }, 0);
  const draftAfterDiscount = Math.max(0, draftSubtotal - draftDiscount);
  const draftTax = applyTax ? Math.round((draftAfterDiscount * Math.round(profile.taxPct * 100)) / 10000) : 0;
  const draftTotal = draftAfterDiscount + draftTax;

  function addLine() {
    const firstMenu = menus.find(m=>m.active);
    if (!firstMenu) return;
    const activeCamp = currentCampaign(campaigns, firstMenu.id);
    setLines((prev) => [
      ...prev,
      {
        menuId: firstMenu.id,
        priceVersion: firstMenu.priceVersion,
        campaignId: activeCamp?.id,
        name: firstMenu.name,
        qty: 1,
        unitPriceRp: firstMenu.sellingPriceRp,
        campaignDiscountRp: activeCamp?.discountRp ?? 0,
        manualDiscountRp: 0,
        discountSource: "none",
      },
    ]);
  }

  async function handleInlinePartnerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newPartnerName.trim()) return;
    const created = await addPartner({
      role: "customer",
      name: newPartnerName,
      phone: newPartnerPhone || "-",
    });
    // Preserves draft lines & immediately selects the newly created partner!
    if (created) setCustomerId(created.id);
    setNewPartnerName("");
    setNewPartnerPhone("");
    setInlinePartnerOpen(false);
  }

  async function handleCreateSubmit(issueNow: boolean) {
    if (cashSaleMode && !cashAccounts.some(a=>a.id===payAccountId && a.active)) {
      notify("error","Pilih akun kas aktif terlebih dahulu."); return;
    }
    const res = await createInvoice({
      customerId,
      dueDate,
      lines,
      applyTax,
      issueNow,
      cashSaleAccountId: cashSaleMode ? payAccountId : undefined,
    });
    if (res.ok) { setCreateOpen(false); setLines([]); setCashSaleMode(false); }
  }

  async function downloadPdf() {
    if (!remote || !pdfTarget) return;
    const receipt = pdfTarget.kind === "receipt";
    const id = receipt ? pdfTarget.invoice.receiptId : pdfTarget.invoice.id;
    if (!id) { notify("error","Kwitansi belum tersedia."); return; }
    try {
      let filename = receipt ? "KWT.pdf" : "INV_SAL.pdf";
      const blob = await remote.api.http.pdf("/api/v1/" + (receipt ? "receipts/" : "invoices/") + encodeURIComponent(id) + "/pdf",undefined,name=>{filename=name;});
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download=filename;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch { notify("error","PDF belum dapat diunduh. Coba lagi."); }
  }

  const activeReceipt = pdfTarget
    ? receipts.find((r) => r.invoiceId === pdfTarget.invoice.id)
    : undefined;

  return (
    <div>
      <PageHeader
        eyebrow="Transaksi Penjualan"
        title="Invoice & Kwitansi"
        description="Invoice terbit tidak menambah kas sampai pembayaran penuh dikonfirmasi. Diskon berlaku 1 sumber per item (campaign atau manual, tidak menumpuk)."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Buat Invoice
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        <div className="mb-5">
          <FilterPills
            ariaLabel="Filter status invoice"
            value={statusFilter}
            onChange={(status) => { setStatusFilter(status); setPage(1); }}
            items={(["all", "draft", "unpaid", "paid", "cancelled"] as const).map((s) => ({
              id: s,
              label: s === "all" ? "Semua" : STATUS_BADGE[s].label,
              count: s === "all" ? invoices.length : invoices.filter((i) => i.status === s).length,
            }))}
          />
        </div>

        <div className="space-y-3">
          {filtered.length === 0 ? (
            <EmptyState
              title={invoices.length === 0 ? "Belum ada invoice" : "Tidak ada invoice di status ini"}
              description={
                invoices.length === 0
                  ? "Buat invoice pertama Anda untuk mulai mencatat tagihan pelanggan, atau impor riwayat invoice dari CSV."
                  : "Ubah filter status di atas atau buat invoice baru."
              }
              actions={
                <>
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-primary"
                    onClick={() => setCreateOpen(true)}
                  >
                    <Plus className="h-4 w-4" />
                    Buat Invoice Pertama
                  </button>
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-secondary"
                    onClick={() => setCsvOpen(true)}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Impor CSV
                  </button>
                </>
              }
            />
          ) : (
            visible.map((inv) => {
            const st = STATUS_BADGE[inv.status];
            return (
              <div key={inv.id} className="invoa-card p-4 sm:p-5 hover:border-cobalt/35">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold tracking-tight">{inv.number}</h3>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {inv.isHistorical && <Badge tone="slate">Historis</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-[var(--invoa-muted)]">
                      {inv.customerName} • {formatDateId(inv.date)} • Jatuh tempo {formatDateId(inv.dueDate)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-extrabold tabular-nums">{formatRupiah(inv.totalRp)}</p>
                    {inv.discountTotalRp > 0 && (
                      <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        Hemat diskon {formatRupiah(inv.discountTotalRp)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--invoa-border)] pt-3">
                  {!inv.isHistorical && inv.status === "draft" && (
                    <button
                      type="button"
                      className="invoa-btn invoa-btn-primary min-h-[38px] px-3 text-xs"
                      onClick={() => issueInvoice(inv.id)}
                    >
                      <Send className="h-3.5 w-3.5" /> Terbitkan
                    </button>
                  )}

                  {(!inv.isHistorical || remote) && inv.status === "unpaid" && (
                    <button
                      type="button"
                      className="invoa-btn invoa-btn-primary min-h-[38px] px-3 text-xs"
                      onClick={() => {
                        setPayAccountId(cashAccounts.find(a=>a.active)?.id ?? "");
                        setPayTarget(inv);
                      }}
                    >
                      <Wallet className="h-3.5 w-3.5" /> Terima Bayar Penuh
                    </button>
                  )}

                  <button
                    type="button"
                    className="invoa-btn invoa-btn-secondary min-h-[38px] px-3 text-xs"
                    onClick={() => setPdfTarget({ kind: "invoice", invoice: inv })}
                  >
                    <FileText className="h-3.5 w-3.5" /> PDF Invoice
                  </button>

                  {inv.status === "paid" && (
                    <button
                      type="button"
                      className="invoa-btn invoa-btn-secondary min-h-[38px] px-3 text-xs text-emerald-700 dark:text-emerald-400"
                      onClick={() => setPdfTarget({ kind: "receipt", invoice: inv })}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> PDF Kwitansi
                    </button>
                  )}

                  {deliverInvoice && !inv.isHistorical && (inv.status === "unpaid" || inv.status === "paid") && (
                    inv.deliveredAt ? <span className="text-xs">Sudah diserahkan</span> :
                    <button type="button" className="invoa-btn invoa-btn-secondary" disabled={remote?.busy}
                      onClick={() => { if (window.confirm("Pesanan sudah diserahkan? Setelah ini invoice tidak bisa dibatalkan.")) void deliverInvoice(inv.id); }}>
                      Tandai Diserahkan
                    </button>
                  )}
                  {!inv.isHistorical && !inv.deliveredAt && (inv.status === "draft" || inv.status === "unpaid") && (
                    <button
                      type="button"
                      className="invoa-btn invoa-btn-ghost min-h-[38px] px-3 text-xs text-rose-600 dark:text-rose-400"
                      onClick={() => cancelInvoice(inv.id)}
                    >
                      <Ban className="h-3.5 w-3.5" /> Batalkan
                    </button>
                  )}
                </div>
              </div>
            );
            })
          )}
        </div>
        {pages > 1 && (
          <nav aria-label="Halaman invoice" className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button className="invoa-btn invoa-btn-secondary" disabled={current === 1}
              onClick={() => setPage(current - 1)}>Sebelumnya</button>
            <span aria-live="polite">{current} dari {pages}</span>
            <button className="invoa-btn invoa-btn-secondary" disabled={current === pages}
              onClick={() => setPage(current + 1)}>Berikutnya</button>
          </nav>
        )}
      </StateGate>

      {/* Create Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Invoice / Langsung Lunas"
        subtitle="Tambah pelanggan baru tanpa kehilangan item draft yang sudah diisi."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold">Pelanggan (Mitra)</span>
                <button
                  type="button"
                  onClick={() => setInlinePartnerOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-cobalt hover:underline dark:text-skyGlow"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Tambah Mitra
                </button>
              </div>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="invoa-input"
              >
                {customers.length === 0 ? (
                  <option value="">Belum ada pelanggan — klik Tambah Mitra</option>
                ) : (
                  customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))
                )}
              </select>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold">Jatuh Tempo</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="invoa-input"
              />
            </label>
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold">Item Menu</p>
              <button type="button" className="text-xs font-semibold text-cobalt hover:underline dark:text-skyGlow" onClick={addLine}>
                + Tambah Baris
              </button>
            </div>

            {lines.length === 0 && (
              <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/50 px-4 py-5 text-center text-xs text-[var(--invoa-muted)]">
                {menus.length === 0
                  ? "Belum ada menu terdaftar. Tambahkan menu terlebih dahulu di halaman Menu & HPP."
                  : "Belum ada item. Klik \"+ Tambah Baris\" untuk memasukkan menu ke invoice."}
              </div>
            )}

            {lines.map((line, idx) => (
              <div key={idx} className="invoa-card-alt space-y-2.5 p-3">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-7">
                    <select aria-label="Menu" className="invoa-input text-xs" value={line.menuId}
                      onChange={(e)=>{
                        const item=menus.find(m=>m.id===e.target.value);
                        if(!item)return;
                        const campaign=currentCampaign(campaigns, item.id);
                        setLines(prev=>prev.map((x,i)=>i===idx?{...x,name:item.name,menuId:item.id,
                          priceVersion:item.priceVersion,unitPriceRp:item.sellingPriceRp,campaignId:campaign?.id,
                          campaignDiscountRp:campaign?.discountRp??0,manualDiscountRp:0,discountSource:"none"}:x));
                      }}>
                      {menus.filter(m=>m.active).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min={1}
                      value={line.qty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)),
                        )
                      }
                      className="invoa-input text-xs tabular-nums"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/10"
                      disabled={lines.length === 1}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[var(--invoa-muted)]">Diskon efektif (1 sumber):</span>
                  <select
                    value={line.discountSource}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, discountSource: e.target.value as InvoiceLine["discountSource"] }
                            : x,
                        ),
                      )
                    }
                    className="invoa-input min-h-[36px] w-auto py-1 text-xs"
                  >
                    <option value="none">Tanpa Diskon</option>
                    <option value="campaign" disabled={!line.campaignId}>Campaign (-{formatRupiah(line.campaignDiscountRp)}/pcs)</option>
                    <option value="manual">Diskon Manual</option>
                  </select>
                  {line.discountSource === "manual" && (
                    <input
                      type="number"
                      min={0}
                      value={line.manualDiscountRp}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, manualDiscountRp: Math.max(0, Number(e.target.value)) } : x,
                          ),
                        )
                      }
                      className="invoa-input min-h-[36px] w-28 py-1 text-xs tabular-nums"
                      placeholder="Rp/item"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Options */}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="invoa-card-alt flex cursor-pointer items-center gap-2.5 p-3 text-xs font-semibold">
              <input
                type="checkbox"
                checked={applyTax}
                onChange={(e) => setApplyTax(e.target.checked)}
                className="h-4 w-4 accent-cobalt"
              />
              Terapkan Pajak ({profile.taxPct}% setelah diskon)
            </label>
            <label className="invoa-card-alt flex cursor-pointer items-center gap-2.5 p-3 text-xs font-semibold">
              <input
                type="checkbox"
                checked={cashSaleMode}
                onChange={(e) => setCashSaleMode(e.target.checked)}
                className="h-4 w-4 accent-cobalt"
              />
              Transaksi Langsung Lunas (uang sudah diterima)
            </label>
          </div>

          {cashSaleMode && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Akun Kas Penerima</span>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="invoa-input"
              >
                {cashAccounts.filter(a=>a.active).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatRupiah(a.balanceRp)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Totals Summary */}
          <div className="invoa-card-alt space-y-1.5 p-4 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--invoa-muted)]">Subtotal</span>
              <span className="tabular-nums font-semibold">{formatRupiah(draftSubtotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-400">
              <span>Diskon efektif</span>
              <span className="tabular-nums font-semibold">-{formatRupiah(draftDiscount)}</span>
            </div>
            {applyTax && (
              <div className="flex justify-between">
                <span className="text-[var(--invoa-muted)]">Pajak ({profile.taxPct}%)</span>
                <span className="tabular-nums font-semibold">{formatRupiah(draftTax)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-[var(--invoa-border)] pt-2 text-base font-extrabold">
              <span>Total</span>
              <span className="tabular-nums">{formatRupiah(draftTotal)}</span>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {!cashSaleMode && (
              <button
                type="button"
                className="invoa-btn invoa-btn-secondary"
                onClick={() => handleCreateSubmit(false)}
              >
                Simpan Draft
              </button>
            )}
            <button
              type="button"
              className="invoa-btn invoa-btn-primary"
              onClick={() => handleCreateSubmit(true)}
            >
              {cashSaleMode ? "Simpan Lunas & Buat Kwitansi" : "Terbitkan Invoice"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Inline Add Mitra inside Invoice Draft */}
      <Modal
        open={inlinePartnerOpen}
        onClose={() => setInlinePartnerOpen(false)}
        title="Tambah Pelanggan Baru"
        subtitle="Draft invoice Anda tetap tersimpan utuh!"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleInlinePartnerSubmit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Nama Pelanggan *</span>
            <input
              type="text"
              required
              value={newPartnerName}
              onChange={(e) => setNewPartnerName(e.target.value)}
              className="invoa-input"
              placeholder="Contoh: Ibu Laila"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Telepon / WhatsApp</span>
            <input
              type="tel"
              value={newPartnerPhone}
              onChange={(e) => setNewPartnerPhone(e.target.value)}
              className="invoa-input"
              placeholder="0812xxxxxxxx"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="invoa-btn invoa-btn-secondary"
              onClick={() => setInlinePartnerOpen(false)}
            >
              Batal
            </button>
            <button type="submit" className="invoa-btn invoa-btn-primary">
              Simpan &amp; Pilih
            </button>
          </div>
        </form>
      </Modal>

      {/* Receive Full Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Konfirmasi Pembayaran Penuh"
        subtitle={payTarget ? `${payTarget.number} — ${payTarget.customerName}` : ""}
        maxWidth="max-w-md"
      >
        {payTarget && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--invoa-muted)]">
              Pembayaran terjadi di luar INVOA. Aksi ini akan mengubah status menjadi{" "}
              <strong className="text-emerald-400">Lunas</strong>, menambah saldo kas tepat sekali,
              dan membuat kwitansi terpisah.
            </p>
            <div className="invoa-card-alt p-4 text-center">
              <p className="text-xs text-[var(--invoa-muted)]">Total Diterima</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums">
                {formatRupiah(payTarget.totalRp)}
              </p>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Akun Kas Penerima</span>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="invoa-input"
              >
                {cashAccounts.filter(a=>a.active).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatRupiah(a.balanceRp)})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="invoa-btn invoa-btn-secondary"
                onClick={() => setPayTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="invoa-btn invoa-btn-primary"
                disabled={remote?.busy}
                onClick={async () => {
                  const result = await payInvoice(payTarget.id, payAccountId);
                  if (result.ok) setPayTarget(null);
                }}
              >
                Konfirmasi Lunas
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* PDF Invoice / Receipt Preview */}
      <Modal
        open={Boolean(pdfTarget)}
        onClose={() => setPdfTarget(null)}
        title={pdfTarget?.kind === "receipt" ? "Pratinjau PDF Kwitansi" : "Pratinjau PDF Invoice"}
        subtitle="Siap dicetak atau disimpan sebagai berkas PDF."
        maxWidth="max-w-lg"
      >
        {pdfTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <p className="text-lg font-extrabold text-[#2B46F5]">INVOA • {profile.name}</p>
                  <p className="text-xs text-slate-500">
                    {pdfTarget.kind === "receipt" ? "KWITANSI PEMBAYARAN" : "INVOICE PENJUALAN"}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-bold">
                    {pdfTarget.kind === "receipt"
                      ? activeReceipt?.number ?? `KWT-${pdfTarget.invoice.number}`
                      : pdfTarget.invoice.number}
                  </p>
                  <p className="text-slate-500">{formatDateId(pdfTarget.invoice.date)}</p>
                </div>
              </div>
              <div className="my-4 text-xs">
                <p className="text-slate-500">Pelanggan:</p>
                <p className="text-sm font-bold">{pdfTarget.invoice.customerName}</p>
              </div>
              <div className="divide-y divide-slate-200 border-y border-slate-200 text-xs">
                {pdfTarget.invoice.lines.map((l, i) => (
                  <div key={i} className="flex justify-between py-2">
                    <span>
                      {l.name} × {l.qty}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatRupiah(l.qty * l.unitPriceRp)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">
                  Status: {STATUS_BADGE[pdfTarget.invoice.status].label}
                </span>
                <p className="text-lg font-extrabold tabular-nums">
                  {formatRupiah(pdfTarget.invoice.totalRp)}
                </p>
              </div>
            </div>
            <div className="no-print flex justify-end gap-2">
              <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setPdfTarget(null)}>
                Tutup
              </button>
              <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => remote ? void downloadPdf() : window.print()}>
                <Printer className="h-4 w-4" /> {remote ? "Unduh PDF" : "Cetak / Simpan PDF"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="invoice" />
    </div>
  );
}
