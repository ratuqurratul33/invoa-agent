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
    hint: "Header wajib: Pelanggan, Telepon",
  },
  material: {
    label: "Bahan & Stok",
    sampleFile: "/fixtures/csv/materials.csv",
    hint: "Header wajib: Bahan, Kategori, Satuan, Stok, Harga dasar, Tanggal",
  },
  recipe: {
    label: "Menu & Resep",
    sampleFile: "/fixtures/csv/recipes.csv",
    hint: "Header wajib: Menu, Porsi, Harga jual, Bahan, Jumlah, Satuan",
  },
  invoice: {
    label: "Invoice Historis",
    sampleFile: "/fixtures/csv/invoices.csv",
    hint: "BR-15: Invoice historis (termasuk Lunas) TIDAK menambah saldo kas atau pemasukan.",
  },
  expense: {
    label: "Pengeluaran",
    sampleFile: "/fixtures/csv/expenses.csv",
    hint: "Menampilkan dampak saldo per rekening melalui impact.cash_by_account.",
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
  const { cashAccounts, notify, importHistoricalInvoices, addPartner, addIngredient } = useApp();
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [rawName, setRawName] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const meta = DATASET_META[dataset];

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
    if (!file) return;
    const text = await file.text();
    await processText(text, file.name);
  }

  function handleConfirm() {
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
      onClose={() => {
        setPreview(null);
        setError("");
        onClose();
      }}
      title={`Impor CSV — ${meta.label}`}
      subtitle="Menggunakan csvMapper.ts (PR #17) + fixture resmi PR #18"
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
          <strong>Catatan Kontrak:</strong> {meta.hint}
        </div>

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
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={loadFixtureSample} disabled={busy}>
              <Sparkles className="h-4 w-4 text-goldSpark" />
              Muat Contoh PR #18
            </button>
            <label className="invoa-btn invoa-btn-primary cursor-pointer">
              <Upload className="h-4 w-4" />
              Upload CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
            </label>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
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
                Mapping: {preview.mappingSource === "ai" ? "AI Mapper" : "Local Fallback"}
              </Badge>
            </div>

            {dataset === "expense" && cashByAccount.length > 0 && (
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
                          {row.values[col] || <span className="text-[var(--invoa-muted)]">—</span>}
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
                onClick={() => {
                  setPreview(null);
                  onClose();
                }}
              >
                Batal (0 Mutasi)
              </button>
              <button
                type="button"
                className="invoa-btn invoa-btn-primary"
                disabled={preview.summary.valid === 0}
                onClick={handleConfirm}
              >
                Konfirmasi Impor ({preview.summary.valid} Baris Valid)
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
