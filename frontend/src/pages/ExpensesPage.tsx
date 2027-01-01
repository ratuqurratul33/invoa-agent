import { scan } from "../data/imports";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, FileSpreadsheet, FileText, Plus, ScanLine, Sparkles, Upload } from "lucide-react";
import { useApp } from "../data/demoStore";
import expectedBon from "../integrations/contracts/bon-gula-10kg.expected.json";
import { formatDateId, formatNumber, formatRupiah, todayIso } from "../utils/format";
import { Badge, EmptyState, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function ExpensesPage() {
  const { profile,remote,uiMode, setUiMode, cashAccounts, partners, ingredients, expenses, recordExpense } = useApp();
  const [csvOpen, setCsvOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);

  const [receiptNumber, setReceiptNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayIso);
  const [scanResult, setScanResult] = useState<Awaited<ReturnType<typeof scan>>>();
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  // Manual form
  const [kind, setKind] = useState<"purchase" | "operational">("purchase");
  const [title, setTitle] = useState("");
  const [accountId, setAccountId] = useState(() => cashAccounts.find(a => a.active)?.id ?? "");
  const [supplierId, setSupplierId] = useState("");
  const [ingredientId, setIngredientId] = useState("");
  const [qtyKg, setQtyKg] = useState("10");
  const [amountRp, setAmountRp] = useState("175000");

  // OCR Draft & Camera state
  const [ocrLoaded, setOcrLoaded] = useState(false);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string>("/fixtures/receipts/bon-gula-10kg.svg");
  const [ocrFileName, setOcrFileName] = useState("");
  const [ocrIsPdf, setOcrIsPdf] = useState(false);
  const [ocrSupplierName, setOcrSupplierName] = useState("");
  const [ocrReceiptNo, setOcrReceiptNo] = useState("");
  const [ocrQtyKg, setOcrQtyKg] = useState("10");
  const [ocrTotalRp, setOcrTotalRp] = useState("175000");
  const [ocrAccountId, setOcrAccountId] = useState("cash_kas_utama");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraFileRef = useRef<HTMLInputElement | null>(null);
  const uploadFileRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  function revokePreviewUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }

  useEffect(() => {
    if (!ocrOpen) {
      stopCamera();
    }
  }, [ocrOpen]);

  useEffect(() => {
    return () => {
      stopCamera();
      revokePreviewUrl();
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const suppliers = partners.filter((p) => (p.role === "supplier" || p.role === "both") && p.active);

  useEffect(() => {
    if (remote) return;
    if (cashAccounts.length > 0 && !cashAccounts.some((a) => a.id === accountId)) {
      setAccountId(cashAccounts[0].id);
    }
  }, [cashAccounts, accountId]);

  useEffect(() => {
    if (remote) return;
    if (ingredients.length > 0 && !ingredients.some((i) => i.id === ingredientId)) {
      setIngredientId(ingredients[0].id);
    } else if (ingredients.length === 0 && ingredientId) {
      setIngredientId("");
    }
  }, [ingredients, ingredientId]);

  useEffect(() => {
    if (remote) return;
    if (suppliers.length > 0 && !suppliers.some((s) => s.id === supplierId)) {
      setSupplierId(suppliers[0].id);
    } else if (suppliers.length === 0 && supplierId) {
      setSupplierId("");
    }
  }, [suppliers, supplierId]);

  const unit = ingredients.find(i => i.id === ingredientId)?.baseUnit;
  const ocrCash = cashAccounts.find((a) => a.id === ocrAccountId) ?? cashAccounts[0];
  const ocrGula = ingredients.find((i) => i.id === "ing_gula") ?? ingredients[0];
  const ocrQtyBase = Math.round((Number(ocrQtyKg) || 0) * 1000);
  const ocrTotalNum = Number(ocrTotalRp) || 0;
  const ocrUnitPricePerBase = ocrQtyBase > 0 ? ocrTotalNum / ocrQtyBase : 0;

  async function startLiveCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      // Fallback straight to native file/camera picker
      cameraFileRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError(
        "Akses kamera langsung tidak tersedia atau ditolak. Gunakan tombol unggah foto/kamera perangkat di bawah.",
      );
    }
  }

  function captureSnapshot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    stopCamera();
    revokePreviewUrl();
    setOcrPreviewUrl(dataUrl);
    setOcrFileName(`kamera-bon-${todayIso()}.jpg`);
    setOcrIsPdf(false);
    setOcrReceiptNo(`BON-${Date.now().toString().slice(-4)}`);
    setOcrSupplierName("");
    setOcrQtyKg("1");
    setOcrTotalRp("");
    setOcrAccountId(cashAccounts[0]?.id ?? "cash_kas_utama");
    setOcrLoaded(true);
  }

  function handleOcrFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setCameraError("Ukuran berkas melebihi 5 MiB. Pilih foto/PDF yang lebih kecil.");
      return;
    }
    setCameraError("");
    stopCamera();
    revokePreviewUrl();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setOcrPreviewUrl(url);
    setOcrFileName(file.name);
    setOcrIsPdf(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    setOcrReceiptNo(`BON-${Date.now().toString().slice(-4)}`);
    setOcrSupplierName("");
    setOcrQtyKg("1");
    setOcrTotalRp("");
    setOcrAccountId(cashAccounts[0]?.id ?? "cash_kas_utama");
    setOcrLoaded(true);
  }

  function loadSampleBon() {
    stopCamera();
    revokePreviewUrl();
    setCameraError("");
    setOcrPreviewUrl("/fixtures/receipts/bon-gula-10kg.svg");
    setOcrFileName("contoh-bon.svg");
    setOcrIsPdf(false);
    setOcrLoaded(true);
    setOcrSupplierName(expectedBon.supplier_name);
    setOcrReceiptNo(expectedBon.receipt_number);
    setOcrQtyKg(String(expectedBon.quantity));
    setOcrTotalRp(String(expectedBon.total_price_rp));
    setOcrAccountId(expectedBon.cash_account_id);
  }

  function resetOcrModal() {
    stopCamera();
    revokePreviewUrl();
    setCameraError("");
    setOcrLoaded(false);
    setScanResult(undefined);
    setScanError("");
    setOcrOpen(false);
  }

  function openManualExpense() {
    if (remote) {
      setPurchaseDate(todayIso());
      setReceiptNumber("");
      setTitle("");
      setQtyKg("");
      setAmountRp("");
      setAccountId("");
      setIngredientId("");
      setSupplierId("");
    }
    setSaveError("");
    setManualOpen(true);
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
      qtyBase: kind === "purchase" ? Number(qtyKg) * (unit === "pcs" ? 1 : 1000) : undefined,
      source: "MANUAL",
    });
    if (res.ok) {
      setManualOpen(false);
      setTitle("");
    } else if (remote) setSaveError(res.message);
  }

  async function handleOcrConfirm() {
    const res = await recordExpense({
      kind: ocrGula ? "purchase" : "operational",
      title: ocrGula
        ? `Pembelian ${ocrGula.name} (${ocrQtyKg} kg • OCR ${ocrReceiptNo})`
        : `Pengeluaran OCR ${ocrReceiptNo || "Bon"} (${ocrSupplierName || "Pemasok"})`,
      amountRp: ocrTotalNum,
      accountId: ocrAccountId,
      date: expectedBon.receipt_date,
      supplierId: suppliers[0]?.id,
      ingredientId: ocrGula?.id,
      qtyBase: ocrGula ? ocrQtyBase : undefined,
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
        eyebrow="Pembelian, Biaya & OCR"
        title="Pengeluaran"
        description="Catat biaya operasional atau pembelian bahan (manual, OCR bon, atau CSV). Pembelian bahan menambah stok & tidak langsung mengubah HPP aktif."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setOcrOpen(true)}>
              <ScanLine className="h-4 w-4 text-cobalt dark:text-skyGlow" />
              Scan OCR Bon
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={openManualExpense}>
              <Plus className="h-4 w-4" />
              Catat Pengeluaran
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        {expenses.length === 0 ? (
          <EmptyState
            title="Belum ada pengeluaran tercatat"
            description="Catat biaya operasional atau pembelian bahan baku pertama Anda secara manual, unggah foto bon lewat Scan OCR Bon, atau gunakan Impor CSV."
            actions={
              <>
                <button type="button" className="invoa-btn invoa-btn-primary" onClick={openManualExpense}>
                  <Plus className="h-4 w-4" />
                  Catat Pengeluaran Pertama
                </button>
                <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setOcrOpen(true)}>
                  <ScanLine className="h-4 w-4" />
                  Scan OCR Bon
                </button>
              </>
            }
          />
        ) : (
          <div className="space-y-3">
            {expenses.map((exp) => {
              const acct = cashAccounts.find((a) => a.id === exp.accountId);
              return (
                <div key={exp.id} className="invoa-card flex flex-col gap-3 p-4 hover:border-cobalt/35 sm:flex-row sm:items-center sm:justify-between">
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
                  <p className="shrink-0 text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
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
                  {ingredients.filter(i => i.active).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.baseUnit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Supplier</span>
                <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="invoa-input">
                  <option value="">Pilih supplier</option>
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
                <span className="mb-1 block text-xs font-semibold">Jumlah ({unit === "pcs" ? "pcs" : unit === "ml" ? "l" : "kg"})</span>
                <input type="number" required min={unit === "pcs" ? 1 : 0.001} step={unit === "pcs" ? 1 : 0.001} value={qtyKg} onChange={(e) => setQtyKg(e.target.value)} className="invoa-input tabular-nums" />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Total Nominal (Rp)</span>
              <input type="number" min={1} value={amountRp} onChange={(e) => setAmountRp(e.target.value)} className="invoa-input tabular-nums" />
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

          {saveError && <p role="alert">{saveError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setManualOpen(false)}>Batal</button>
            <button type="submit" className="invoa-btn invoa-btn-primary">Simpan Pengeluaran</button>
          </div>
        </form>
      </Modal>

      {/* OCR Receipt Camera & Correction Draft Modal */}
      <Modal
        open={ocrOpen}
        onClose={resetOcrModal}
        title="Scan Kamera & OCR Bon"
        subtitle="Foto bon langsung dengan kamera atau unggah berkas. Hasil wajib Anda periksa sebelum disimpan."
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
          </section>: <>
          {/* Hidden native camera & file inputs */}
          <input
            ref={cameraFileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleOcrFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={uploadFileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              handleOcrFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {cameraError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-goldSpark">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {cameraActive ? (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-xl border border-[var(--invoa-border)] bg-black">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="max-h-[60vh] w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-dashed border-white/60" />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="invoa-btn invoa-btn-secondary"
                  onClick={stopCamera}
                >
                  Tutup Kamera
                </button>
                <button
                  type="button"
                  className="invoa-btn invoa-btn-primary"
                  onClick={captureSnapshot}
                >
                  <Camera className="h-4 w-4" />
                  Ambil Foto Bon
                </button>
              </div>
            </div>
          ) : !ocrLoaded ? (
            <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/70 p-6 text-center sm:p-8">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-cobalt/12 text-cobalt dark:bg-cobalt/20 dark:text-skyGlow">
                <Camera className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold">Foto bon dengan kamera atau unggah berkas</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[var(--invoa-muted)]">
                Mendukung foto JPG/PNG/WEBP dan PDF (maks. 5 MiB). Data hasil baca akan tampil
                sebagai draf untuk Anda koreksi sebelum disimpan.
              </p>
              <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  className="invoa-btn invoa-btn-primary"
                  onClick={startLiveCamera}
                >
                  <Camera className="h-4 w-4" /> Buka Kamera
                </button>
                <button
                  type="button"
                  className="invoa-btn invoa-btn-secondary"
                  onClick={() => uploadFileRef.current?.click()}
                >
                  <Upload className="h-4 w-4" /> Unggah Foto / PDF
                </button>
              </div>
              <button
                type="button"
                onClick={loadSampleBon}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-cobalt hover:underline dark:text-skyGlow"
              >
                <Sparkles className="h-3.5 w-3.5" /> Gunakan contoh bon untuk pratinjau
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div className="flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl border border-[var(--invoa-border)] bg-white p-2">
                  {ocrIsPdf ? (
                    <div className="p-6 text-center text-slate-700">
                      <FileText className="mx-auto mb-2 h-10 w-10 text-cobalt" />
                      <p className="text-xs font-bold">{ocrFileName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">Dokumen PDF siap diperiksa</p>
                    </div>
                  ) : (
                    <img
                      src={ocrPreviewUrl}
                      alt={ocrFileName || "Pratinjau foto bon"}
                      className="h-full max-h-80 w-full object-contain"
                    />
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-secondary min-h-[36px] flex-1 px-2.5 text-xs"
                    onClick={startLiveCamera}
                  >
                    <Camera className="h-3.5 w-3.5" /> Foto Ulang
                  </button>
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-secondary min-h-[36px] flex-1 px-2.5 text-xs"
                    onClick={() => uploadFileRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" /> Ganti Berkas
                  </button>
                </div>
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
                      {formatRupiah(ocrCash?.balanceRp ?? 0)} → {formatRupiah((ocrCash?.balanceRp ?? 0) - ocrTotalNum)}
                    </span>
                  </div>
                  {ocrGula && (
                    <div className="flex justify-between">
                      <span className="text-[var(--invoa-muted)]">Dampak Stok ({ocrGula.name})</span>
                      <span className="font-bold tabular-nums">
                        {formatNumber(ocrGula.stockBase)} → {formatNumber(ocrGula.stockBase + ocrQtyBase)} {ocrGula.baseUnit}
                      </span>
                    </div>
                  )}
                </div>

                {ocrGula && ocrUnitPricePerBase !== ocrGula.baseUnitPriceRp && (
                  <p className="flex items-start gap-2 rounded-xl border border-goldSpark/40 bg-goldSpark/10 p-2.5 text-[11px] text-amber-700 dark:text-goldSpark">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Harga beli baru ({formatRupiah(ocrUnitPricePerBase)}/{ocrGula.baseUnit}) berbeda dari harga dasar HPP aktif ({formatRupiah(ocrGula.baseUnitPriceRp)}/{ocrGula.baseUnit}). HPP aktif TIDAK berubah otomatis.
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" className="invoa-btn invoa-btn-secondary" onClick={resetOcrModal}>
                    Batal (0 Mutasi)
                  </button>
                  <button type="button" className="invoa-btn invoa-btn-primary" onClick={handleOcrConfirm}>
                    Setujui &amp; Simpan
                  </button>
                </div>
              </div>
            </div>
          )}
          </>}
        </div>
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="expense" />
    </div>
  );
}
