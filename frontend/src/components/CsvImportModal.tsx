import {confirmCsv,previewCsv,reviseCsv,cancelCsv} from "../data/imports";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Copy, FileSpreadsheet, Sparkles, Upload } from "lucide-react";
import { buildCsvPreview, parseRupiahCell, type CsvPreviewResult } from "../integrations/agent-security/lib/csvMapper";
import type { CsvDataset } from "../integrations/agent-security/types";
import { useApp } from "../data/demoStore";
import { formatRupiah } from "../utils/format";
import { Badge, Modal } from "./ui/Primitives";

const DATASET_META: Record<CsvDataset, { label: string; sampleFile: string; hint: string }> = {
  customer: {
    label: "Pelanggan (Mitra)",
    sampleFile: "/fixtures/csv/customers.csv",
    hint: "Pelanggan wajib diisi. Telepon opsional.",
  },
  material: {
    label: "Bahan & Stok",
    sampleFile: "/fixtures/csv/materials.csv",
    hint: "Kolom wajib meliputi Bahan, Satuan dan Harga dasar.",
  },
  recipe: {
    label: "Menu & Resep",
    sampleFile: "/fixtures/csv/recipes.csv",
    hint: "Header wajib: Menu, Porsi, Harga jual, Bahan, Jumlah, Satuan",
  },
  invoice: {
    label: "Invoice Historis",
    sampleFile: "/fixtures/csv/invoices.csv",
    hint: "Isi Nomor, Pelanggan, Tanggal, Item, Jumlah, Harga, Total dan Status. Invoice historis tidak menambah kas.",
  },
  expense: {
    label: "Pengeluaran",
    sampleFile: "/fixtures/csv/expenses.csv",
    hint: "Isi Biaya, Tanggal dan Total. Kas menentukan rekening yang dipakai.",
  },
};

export function CsvImportModal({
  open,
  onClose,
  dataset,
}: {
  open: boolean;
  onClose: () => void;
  dataset: CsvDataset;
}) {
  const { profile,remote,cashAccounts, notify, importHistoricalInvoices, addPartner, addIngredient } = useApp();
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [rawName, setRawName] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const [batch,setBatch]=useState<Awaited<ReturnType<typeof previewCsv>>>();
  const meta = DATASET_META[dataset];
  const [cash, setCash] = useState(() => cashAccounts.find(a=>a.active)?.id ?? "");
  const [mapping, setMapping] = useState<Record<string,number|null>>({});
  const [edits, setEdits] = useState<Record<number,Record<string,string>>>({});
  const [mode, setMode] = useState("historical");
  const dirty = Object.keys(mapping).length > 0 || Object.keys(edits).length > 0 ||
    (!!batch && mode !== batch.expenseMode);
  function clearPatch() { setMapping({}); setEdits({}); setMode("historical"); }
  function discard() {
    clearPatch(); setBatch(undefined); setPreview(null); setError(""); setRawName(""); onClose();
  }
  async function cancel() {
    if (busy) return;
    setBusy(true);
    try {
      if (remote && batch) await cancelCsv(remote.api,batch);
      discard();
    } catch(e) { setError(e instanceof Error ? e.message : "Gagal membatalkan."); }
    finally { setBusy(false); }
  }
  async function revise() {
    if (!remote || !batch || busy) return;
    setBusy(true); setError("");
    try {
      const next = await reviseCsv(remote.api,batch,profile.id,{
        ...(Object.keys(mapping).length ? {mapping} : {}),
        ...(dataset==="expense" ? {expense_mode: mode} : {}),
        row_edits: edits,
      });
      clearPatch(); setMode(next.expenseMode); setBatch(next); setPreview(next);
    } catch(e) { setError(e instanceof Error ? e.message : "Gagal memeriksa koreksi."); }
    finally { setBusy(false); }
  }

  async function processText(text: string, sourceLabel: string) {
    setBusy(true);
    setError("");
    try {
      const result = await buildCsvPreview(text, dataset, {
        existingKeys: new Set(),
      });
      setPreview(result);
      setRawName(sourceLabel);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : "Format CSV tidak valid.");
    } finally {
      setBusy(false);
    }
  }

  async function loadFixtureSample() {
    const res = await fetch(meta.sampleFile);
    const text = await res.text();
    await processText(text, meta.sampleFile.split("/").pop() ?? "sample.csv");
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if(!file||busy)return;
    e.target.value="";
    setBusy(true); setBatch(undefined); setPreview(null); setError("");
    try{
      if(file.size>1048576||!file.name.toLowerCase().endsWith(".csv"))throw Error("Pilih berkas CSV hingga 1 MiB.");
      if(remote){
        const result=await previewCsv(remote.api,file,dataset,profile.id,dataset==="expense" ? cash : undefined);
        setBatch(result);setPreview(result);setRawName(file.name);
      }else await processText(await file.text(), file.name);
    }catch(e){setError(e instanceof Error?e.message:"Berkas gagal dibaca.")}
    finally{setBusy(false)}

  }

  async function handleConfirm() {
    if(busy)return;
    if(remote){
      if(!batch||!batch.summary.valid||dirty)return;
      setBusy(true);setError("");
      try{
        await confirmCsv(remote.api,batch);
        clearPatch();setBatch(undefined);setPreview(null);setRawName("");onClose();
        notify("success","Impor dikonfirmasi.");
        await remote.refresh();
      }catch(e){setError(e instanceof Error?e.message:"Periksa status impor.")}
      finally{setBusy(false)}
      return;
    }
    if (!preview || preview.summary.valid === 0) return;
    const validRows = preview.rows.filter((r) => r.status === "valid");

    if (dataset === "invoice") {
      importHistoricalInvoices(
        validRows.map((r) => ({
          number: r.values.Nomor,
          customerName: r.values.Pelanggan,
          date: r.values.Tanggal,
          item: r.values.Item,
          qty: Number(r.values.Jumlah) || 1,
          unitPriceRp: parseRupiahCell(r.values.Harga || r.values.Total) || 0,
          totalRp: parseRupiahCell(r.values.Total) || 0,
          status: r.values.Status,
        })),
      );
    } else if (dataset === "customer") {
      validRows.forEach((r) => {
        addPartner({ role: "customer", name: r.values.Pelanggan, phone: r.values.Telepon || "-" });
      });
    } else if (dataset === "material") {
      validRows.forEach((r) => {
        const unit = r.values.Satuan === "ml" || r.values.Satuan === "pcs" ? r.values.Satuan : "g";
        const cat = r.values.Kategori === "Kemasan" || r.values.Kategori === "Operasional" ? r.values.Kategori : "Bahan";
        addIngredient({
          name: r.values.Bahan,
          category: cat,
          baseUnit: unit,
          stockBase: Number(r.values.Stok) || 0,
          minimumBase: 500,
          baseUnitPriceRp: parseRupiahCell(r.values["Harga dasar"]) || 100,
        });
      });
    } else {
      notify(
        "success",
        `Konfirmasi CSV ${meta.label}`,
        `${validRows.length} baris valid telah masuk ke pratinjau integrasi (${preview.summary.duplicate} duplikat & ${preview.summary.error} gagal dilewati).`,
      );
    }

    setPreview(null);
    setRawName("");
    onClose();
  }

  // PR #20 impact.cash_by_account preview for expenses CSV
  const cashByAccount = (() => {
    if (dataset !== "expense" || !preview) return [];
    if(remote)return Object.entries(batch?.impact.cash_by_account??{}).map(([id,a])=>({
      name:cashAccounts.find(c=>c.id===id)?.name??id,before:a.before_rp,after:a.after_rp,delta:a.before_rp-a.after_rp
    }));
    const grouped = new Map<string, number>();
    for (const r of preview.rows.filter((x) => x.status === "valid")) {
      const acctName = (r.values.Kas || "Kas Utama").trim();
      const total = parseRupiahCell(r.values.Total || "0");
      if (Number.isFinite(total)) grouped.set(acctName, (grouped.get(acctName) ?? 0) + total);
    }
    return Array.from(grouped.entries()).map(([acctName, delta]) => {
      const found = cashAccounts.find((a) => a.name.toLowerCase() === acctName.toLowerCase());
      const before = found?.balanceRp ?? 0;
      return { name: acctName, before, delta, after: before - delta };
    });
  })();

  return (
    <Modal
      open={open}
      onClose={() => void cancel()}
      title={`Impor CSV — ${meta.label}`}
      subtitle={remote?"Tinjau hasil pemeriksaan server sebelum menyimpan.":"Pratinjau data demo"}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div
          className={`rounded-xl border p-3 text-xs leading-relaxed ${
            dataset === "invoice"
              ? "border-goldSpark/40 bg-goldSpark/10 text-amber-700 dark:text-goldSpark"
              : "border-skyGlow/30 bg-skyGlow/10 text-sky-800 dark:text-skyGlow"
          }`}
        >
          {meta.hint}
          {batch?.impact.notes.map((n,i)=><p key={i}>{n}</p>)}
        </div>

        {remote && dataset==="expense" && <label className="block text-sm">Kas jika kolom Kas kosong
          <select className="invoa-input" disabled={!!batch || busy} value={cash} onChange={e=>setCash(e.target.value)}>
            {cashAccounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>}
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-5 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cobalt/15 text-skyGlow">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold">{rawName || "Pilih file CSV atau muat contoh tim"}</p>
              <p className="text-xs text-[var(--invoa-muted)]">UTF-8 • Pemisah koma / titik koma / tab • Maks. 100 baris</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" style={remote?{display:"none"}:undefined} onClick={loadFixtureSample} disabled={busy}>
              <Sparkles className="h-4 w-4 text-goldSpark" />
              Muat contoh
            </button>
            <label className="invoa-btn invoa-btn-primary cursor-pointer">
              <Upload className="h-4 w-4" />
              Upload CSV
              <input type="file" disabled={busy || !!batch} accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
            </label>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
            {batch && <button type="button" disabled={busy} onClick={discard}>Tutup tanpa membatalkan di server</button>}
          </div>
        )}

        {preview && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="green">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {preview.summary.valid} Valid
                </Badge>
                <Badge tone="gold">
                  <Copy className="h-3.5 w-3.5" /> {preview.summary.duplicate} Duplikat
                </Badge>
                <Badge tone="red">
                  <AlertCircle className="h-3.5 w-3.5" /> {preview.summary.error} Gagal
                </Badge>
              </div>
              <Badge tone="sky">
                Mapping: {batch?.manual ? "Manual" : preview.mappingSource === "ai" ? "AI Mapper" : "Local Fallback"}
              </Badge>
            </div>

            {batch && <fieldset disabled={busy} className="space-y-2 text-sm">
              {dataset==="expense" && <label className="block">Dampak pengeluaran
                <select className="invoa-input" value={mode} onChange={e=>setMode(e.target.value)}>
                  <option value="historical">Riwayat · saldo tetap</option>
                  <option value="current_transaction">Transaksi baru · kurangi saldo</option>
                </select>
              </label>}
              <details><summary>Koreksi pemetaan kolom</summary>
                {Object.keys(batch.mapping).map(k=><label className="block" key={k}>{k}
                  <select className="invoa-input" value={k in mapping ? mapping[k] ?? -1 : batch.mapping[k]}
                    onChange={e=>setMapping({...mapping,[k]:e.target.value==="-1"?null:Number(e.target.value)})}>
                    <option value={-1}>Tidak dipetakan</option>
                    {batch.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}
                  </select>
                </label>)}
              </details>
              {dirty && <button className="invoa-btn invoa-btn-primary" type="button" onClick={revise}>Periksa ulang perubahan</button>}
              <p>{dirty ? "Ringkasan sebelumnya. Periksa ulang sebelum konfirmasi." : (batch.summary.error+batch.summary.duplicate)+" baris gagal atau duplikat akan dilewati."}</p>
            </fieldset>}
            {!dirty && dataset === "expense" && cashByAccount.length > 0 && (
              <div className="invoa-card-alt p-3">
                <p className="mb-2 text-xs font-bold">Pratinjau Dampak Saldo per Rekening (impact.cash_by_account)</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cashByAccount.map((a) => (
                    <div key={a.name} className="rounded-lg border border-[var(--invoa-border)] bg-[var(--invoa-surface)] p-2.5 text-xs">
                      <p className="font-bold">{a.name}</p>
                      <p className="mt-1 tabular-nums text-[var(--invoa-muted)]">
                        {formatRupiah(a.before)} → <strong className="text-[var(--invoa-text)]">{formatRupiah(a.after)}</strong>{" "}
                        <span className="text-rose-400">(-{formatRupiah(a.delta)})</span>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-[var(--invoa-border)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--invoa-surface-alt)] text-[var(--invoa-muted)]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">#</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    {Object.keys(preview.mapping).map((col) => (
                      <th key={col} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 font-semibold">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--invoa-border)]">
                  {preview.rows.map((row) => (
                    <tr key={row.rowIndex} className="hover:bg-[var(--invoa-surface-alt)]/50">
                      <td className="px-3 py-2 tabular-nums">{row.rowIndex}</td>
                      <td className="px-3 py-2">
                        <Badge
                          tone={
                            row.status === "valid"
                              ? "green"
                              : row.status === "duplicate"
                                ? "gold"
                                : "red"
                          }
                        >
                          {row.status}
                        </Badge>
                      </td>
                      {Object.keys(preview.mapping).map((col) => (
                        <td key={col} className="px-3 py-2 whitespace-nowrap">
                          {batch ? <input className="invoa-input min-w-32" disabled={busy} aria-label={col+" baris "+row.rowIndex}
                            value={edits[row.rowIndex]?.[col] ?? row.values[col] ?? ""}
                            onChange={e=>setEdits({...edits,[row.rowIndex]:{...edits[row.rowIndex],[col]:e.target.value}})} /> : row.values[col] || <span className="text-[var(--invoa-muted)]">—</span>}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-[var(--invoa-muted)]">
                        {row.issues.length ? row.issues.join(" ") : "Siap diimpor"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="invoa-btn invoa-btn-secondary"
                onClick={() => void cancel()}
              >
                Batal (0 Mutasi)
              </button>
              <button
                type="button"
                className="invoa-btn invoa-btn-primary"
                disabled={busy || dirty || preview.summary.valid === 0 || (!remote && (dataset==="expense" || dataset==="recipe"))}
                onClick={handleConfirm}
              >
                {!remote && (dataset==="expense"||dataset==="recipe")?"Demo hanya menampilkan pratinjau":"Konfirmasi impor ("+preview.summary.valid+" baris valid)"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
