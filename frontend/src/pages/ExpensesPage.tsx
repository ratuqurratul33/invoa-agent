import {scan} from "../data/imports";
import { useState } from "react";
import { AlertTriangle, FileSpreadsheet, Plus, Receipt, ScanLine, Sparkles } from "lucide-react";
import { useApp } from "../data/demoStore";
import expectedBon from "../integrations/contracts/bon-gula-10kg.expected.json";
import { formatDateId, formatNumber, formatRupiah, todayIso } from "../utils/format";
import { Badge, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function ExpensesPage() {
  const { profile,remote,uiMode, setUiMode, cashAccounts, partners, ingredients, expenses, recordExpense } = useApp();
  const [csvOpen, setCsvOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);

  const [receiptNumber, setReceiptNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayIso);
  // Manual form
  const [kind, setKind] = useState<"purchase" | "operational">("purchase");
  const [title, setTitle] = useState("");
  const [accountId, setAccountId] = useState(cashAccounts[0]?.id??"");
  const [supplierId, setSupplierId] = useState(partners.find(p=>(p.role==="supplier"||p.role==="both")&&p.active)?.id??"");
  const [ingredientId, setIngredientId] = useState(ingredients[0]?.id??"");
  const [qtyKg, setQtyKg] = useState(remote?"":"10");
  const [amountRp, setAmountRp] = useState(remote?"":"175000");

  // OCR Draft state (mirrors PR #18 bon-gula-10kg fixture & PR #20 revision flow)
  const [scanResult,setScanResult]=useState<Awaited<ReturnType<typeof scan>>>();
  const [scanning,setScanning]=useState(false);
  const [scanError,setScanError]=useState("");
  const [ocrLoaded, setOcrLoaded] = useState(false);
  const [ocrSupplierName, setOcrSupplierName] = useState("");
  const [ocrReceiptNo, setOcrReceiptNo] = useState("");
  const [ocrQtyKg, setOcrQtyKg] = useState(remote?"":"10");
  const [ocrTotalRp, setOcrTotalRp] = useState(remote?"":"175000");
  const [ocrAccountId, setOcrAccountId] = useState(cashAccounts[0]?.id??"");

  const suppliers = partners.filter((p) => (p.role === "supplier" || p.role === "both") && p.active);
  const ocrCash = cashAccounts.find((a) => a.id === ocrAccountId) ?? cashAccounts[0];
  const ocrGula = ingredients.find((i) => i.id === "ing_gula") ?? ingredients[0];
  const ocrQtyBase = Math.round((Number(ocrQtyKg) || 0) * 1000);
  const ocrTotalNum = Number(ocrTotalRp) || 0;
  const ocrUnitPricePerBase = ocrQtyBase > 0 ? ocrTotalNum / ocrQtyBase : 0;

  function loadSampleBon() {
    setOcrLoaded(true);
    setOcrSupplierName(expectedBon.supplier_name);
    setOcrReceiptNo(expectedBon.receipt_number);
    setOcrQtyKg(String(expectedBon.quantity));
    setOcrTotalRp(String(expectedBon.total_price_rp));
    setOcrAccountId(expectedBon.cash_account_id);
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaveError("");
    const res = await recordExpense({
      kind,
      title:
        title.trim() ||
        (kind === "purchase"
          ? `Pembelian ${ingredients.find((i) => i.id === ingredientId)?.name ?? "Bahan"}`
          : "Biaya Operasional"),
      amountRp: Number(amountRp) || 0,
      accountId,
      date: remote && kind === "purchase" ? purchaseDate : todayIso(),
      receiptNumber: remote && kind === "purchase" ? receiptNumber.trim() || undefined : undefined,
      supplierId: kind === "purchase" ? supplierId : undefined,
      ingredientId: kind === "purchase" ? ingredientId : undefined,
      qtyBase: kind === "purchase" ? (Number(qtyKg) || 0) * (ingredients.find(i=>i.id===ingredientId)?.baseUnit==="pcs"?1:1000) : undefined,
      source: "MANUAL",
    });
    if (res.ok) {
      setManualOpen(false);
      setTitle("");
    } else if (remote) setSaveError(res.message);
  }

  async function handleOcrConfirm() {
    const res = await recordExpense({
      kind: "purchase",
      title: `Pembelian ${ocrGula.name} (${ocrQtyKg} kg • OCR ${ocrReceiptNo})`,
      amountRp: ocrTotalNum,
      accountId: ocrAccountId,
      date: expectedBon.receipt_date,
      supplierId: "partner_supp_jaya",
      ingredientId: ocrGula.id,
      qtyBase: ocrQtyBase,
      receiptNumber: ocrReceiptNo,
      source: "OCR",
    });
    if (res.ok) {
      setOcrOpen(false);
      setOcrLoaded(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="M14–M15 • Pembelian, Biaya & OCR"
        title="Pengeluaran"
        description="Catat biaya operasional atau pembelian bahan (manual, OCR bon, atau CSV). Pembelian bahan menambah stok & tidak langsung mengubah HPP aktif."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setOcrOpen(true)}>
              <ScanLine className="h-4 w-4 text-skyGlow" />
              Scan OCR Bon
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => {
              if (remote) {
                setPurchaseDate(todayIso());
                setReceiptNumber("");
                setTitle("");
                setQtyKg("");
                setAmountRp("");
              }
              setSaveError(""); setManualOpen(true);
            }}>
              <Plus className="h-4 w-4" />
              Catat Pengeluaran
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        {expenses.length === 0 ? (
          <div className="invoa-card p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cobalt/15 text-skyGlow">
              <Receipt className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold">Belum ada pengeluaran tercatat</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--invoa-muted)]">
              {remote?"Pilih Scan OCR Bon untuk meninjau foto atau catat pembelian manual.":<>Coba klik <strong>Scan OCR Bon</strong> lalu muat contoh <code>bon-gula-10kg.svg</code>{" "}
              dari PR #18, atau gunakan tombol <strong>Tanya VOA Agent</strong>.</>}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className="invoa-btn invoa-btn-primary" style={remote?{display:"none"}:undefined} onClick={() => { loadSampleBon(); setOcrOpen(true); }}>
                <Sparkles className="h-4 w-4" />
                Uji Bon Gula 10 kg (PR #18)
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {expenses.map((exp) => {
              const acct = cashAccounts.find((a) => a.id === exp.accountId);
              return (
                <div key={exp.id} className="invoa-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold">{exp.title}</h3>
                      <Badge tone={exp.kind === "purchase" ? "sky" : "slate"}>
                        {exp.kind === "purchase" ? "Pembelian Bahan" : "Operasional"}
                      </Badge>
                      <Badge tone="gold">{exp.source}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--invoa-muted)]">
                      {formatDateId(exp.date)} • {acct?.name ?? exp.accountId}
                      {exp.receiptNumber ? ` • Bon #${exp.receiptNumber}` : ""}
                    </p>
                  </div>
                  <p className="shrink-0 text-lg font-extrabold text-rose-400 tabular-nums">
                    -{formatRupiah(exp.amountRp)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </StateGate>

      {/* Manual Expense / Purchase Modal */}
      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Catat Pengeluaran / Pembelian">
        <form onChange={() => setSaveError("")} onSubmit={handleManualSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            {(["purchase", "operational"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                  kind === k
                    ? "border-cobalt bg-cobalt text-white"
                    : "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]"
                }`}
              >
                {k === "purchase" ? "Pembelian Bahan (+Stok)" : "Biaya Operasional"}
              </button>
            ))}
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Judul / Keterangan</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="invoa-input"
              placeholder={kind === "purchase" ? "Pembelian Gula Pasir" : "Gas LPG 3 kg / Listrik"}
            />
          </label>

          {remote && kind === "purchase" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Nomor bon
                <input className="invoa-input" value={receiptNumber} onChange={e => setReceiptNumber(e.target.value)} />
              </label>
              <label>Tanggal pembelian
                <input className="invoa-input" type="date" required value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} />
              </label>
            </div>
          )}
          {kind === "purchase" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Bahan</span>
                <select required value={ingredientId} onChange={(e) => {setIngredientId(e.target.value); if(remote)setQtyKg("");}} className="invoa-input">
                  <option value="">Pilih bahan</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.baseUnit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Pemasok (Mitra)</span>
                <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="invoa-input">
                  <option value="">Pilih pemasok</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {kind === "purchase" && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Jumlah ({ingredients.find(i=>i.id===ingredientId)?.baseUnit==="pcs"?"pcs":ingredients.find(i=>i.id===ingredientId)?.baseUnit==="ml"?"l":"kg"})</span>
                <input type="number" required min={0.001} step="any" value={qtyKg} onChange={(e) => setQtyKg(e.target.value)} className="invoa-input tabular-nums" />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Total Nominal (Rp)</span>
              <input type="number" required min={1} value={amountRp} onChange={(e) => setAmountRp(e.target.value)} className="invoa-input tabular-nums" />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Sumber Kas</span>
            <select required value={accountId} onChange={(e) => setAccountId(e.target.value)} className="invoa-input">
              {remote && <option value="">Pilih sumber kas</option>}
              {cashAccounts.filter(a => !remote || a.active).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatRupiah(a.balanceRp)})
                </option>
              ))}
            </select>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setManualOpen(false)}>Batal</button>
            {saveError && <p role="alert">{saveError}</p>}
            <button type="submit" className="invoa-btn invoa-btn-primary">Simpan Pengeluaran</button>
          </div>
        </form>
      </Modal>

      {/* OCR Receipt Correction Draft Modal */}
      <Modal
        open={ocrOpen}
        onClose={() => setOcrOpen(false)}
        title="OCR Bon Pembelian (Koreksi Draft)"
        subtitle="Output OCR dianggap untrusted hingga Anda menyetujui pratinjau dampak."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          {remote?<section className="space-y-4">
            <label className="block">Foto bon hingga 5 MiB
              <input className="invoa-input" disabled={scanning} type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
                const file=e.target.files?.[0];if(!file)return;
                e.target.value="";setScanning(true);setScanResult(undefined);setScanError("");
                try{setScanResult(await scan(remote.api,file,profile.id))}
                catch(err){setScanError(err instanceof Error?err.message:"Bon gagal dibaca.")}
                finally{setScanning(false)}
              }}/>
            </label>
            {scanning&&<p role="status">Membaca bon...</p>}
            {scanError&&<p role="alert">{scanError}</p>}
            {scanResult&&<div className="space-y-2">
              <strong>{scanResult.ingredient_name??"Bahan belum dikenali"} ({scanResult.quantity_scaled/1000} {scanResult.unit})</strong>
              <p>{scanResult.supplier_name} {scanResult.receipt_number}</p>
              <p>{formatRupiah(scanResult.total_price_rp)}</p>
              <p>{[...scanResult.warnings,...scanResult.uncertain_fields].join(" ")}</p>
              {scanResult.needs_correction && <p role="alert">Ada data bon yang perlu dikoreksi.</p>}
              <p>Pratinjau saja. Periksa dan lengkapi pembelian secara manual sebelum menyimpan.</p>
              <button className="invoa-btn invoa-btn-primary" onClick={()=>{
                setKind("purchase");setAmountRp(String(scanResult.total_price_rp));
                const item = ingredients.find(i => i.active && i.id === scanResult.ingredient_id && i.baseUnit === scanResult.base_unit);
                const scaled = scanResult.quantity_base_scaled;
                setTitle(scanResult.ingredient_name ?? "");
                setReceiptNumber(scanResult.receipt_number ?? "");
                setPurchaseDate(scanResult.receipt_date ?? "");
                setSupplierId(suppliers.find(s => s.id === scanResult.supplier_id)?.id ?? "");
                setIngredientId(item?.id ?? "");
                setAccountId(cashAccounts.find(a => a.active && a.id === scanResult.cash_account_id)?.id ?? "");
                setQtyKg(item && scaled > 0 ? String(scaled / (item.baseUnit === "pcs" ? 1000 : 1000000)) : "");
                setScanResult(undefined);
                setOcrOpen(false);setSaveError(""); setManualOpen(true);
              }}>Lengkapi di formulir</button>
            </div>}
          </section>:!ocrLoaded ? (
            <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-8 text-center">
              <ScanLine className="mx-auto mb-3 h-10 w-10 text-skyGlow" />
              <p className="text-sm font-bold">Unggah foto bon atau pakai fixture resmi PR #18</p>
              <p className="mt-1 text-xs text-[var(--invoa-muted)]">
                Menjalankan alur extract → koreksi → pratinjau dampak → konfirmasi atomik.
              </p>
              <button type="button" className="invoa-btn invoa-btn-primary mt-4" onClick={loadSampleBon}>
                <Sparkles className="h-4 w-4" /> Muat Bon Gula 10 kg (bon-gula-10kg.svg)
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-[var(--invoa-border)] bg-white p-2">
                <img
                  src="/fixtures/receipts/bon-gula-10kg.svg"
                  alt="Fixture Bon Gula 10 kg"
                  className="h-full max-h-80 w-full object-contain"
                />
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">No. Bon</span>
                    <input value={ocrReceiptNo} onChange={(e) => setOcrReceiptNo(e.target.value)} className="invoa-input text-xs" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Pemasok</span>
                    <input value={ocrSupplierName} onChange={(e) => setOcrSupplierName(e.target.value)} className="invoa-input text-xs" />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Jumlah (kg)</span>
                    <input type="number" step="any" min={0.1} value={ocrQtyKg} onChange={(e) => setOcrQtyKg(e.target.value)} className="invoa-input text-xs tabular-nums" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Total (Rp)</span>
                    <input type="number" min={1} value={ocrTotalRp} onChange={(e) => setOcrTotalRp(e.target.value)} className="invoa-input text-xs tabular-nums" />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold">Sumber Kas</span>
                  <select value={ocrAccountId} onChange={(e) => setOcrAccountId(e.target.value)} className="invoa-input text-xs">
                    {cashAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatRupiah(a.balanceRp)})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="invoa-card-alt space-y-1.5 p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--invoa-muted)]">Dampak Kas</span>
                    <span className="font-bold tabular-nums">
                      {formatRupiah(ocrCash.balanceRp)} → {formatRupiah(ocrCash.balanceRp - ocrTotalNum)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--invoa-muted)]">Dampak Stok ({ocrGula.name})</span>
                    <span className="font-bold tabular-nums">
                      {formatNumber(ocrGula.stockBase)} → {formatNumber(ocrGula.stockBase + ocrQtyBase)} {ocrGula.baseUnit}
                    </span>
                  </div>
                </div>

                {ocrUnitPricePerBase !== ocrGula.baseUnitPriceRp && (
                  <p className="flex items-start gap-2 rounded-xl border border-goldSpark/40 bg-goldSpark/10 p-2.5 text-[11px] text-amber-700 dark:text-goldSpark">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Harga beli baru ({formatRupiah(ocrUnitPricePerBase)}/{ocrGula.baseUnit}) berbeda dari harga dasar HPP aktif ({formatRupiah(ocrGula.baseUnitPriceRp)}/{ocrGula.baseUnit}). HPP aktif TIDAK berubah otomatis.
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setOcrOpen(false)}>
                    Batal (0 Mutasi)
                  </button>
                  <button type="button" className="invoa-btn invoa-btn-primary" onClick={handleOcrConfirm}>
                    Setujui &amp; Simpan
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="expense" />
    </div>
  );
}
