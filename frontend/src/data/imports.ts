import { z } from "zod";
import { data, type Backend } from "./backend.ts";
import type { CsvDataset } from "../integrations/agent-security/types";

const amounts = z.object({ before_rp: z.int(), after_rp: z.int() });
const csv = z.object({
  profile_id: z.string().min(1),
  batch_id: z.string().min(1),
  expense_mode: z.enum(["historical","current_transaction"]).default("historical"),
  version: z.int().positive(),
  status: z.literal("preview"),
  dataset: z.string(),
  is_duplicate_batch: z.boolean(),
  headers: z.array(z.string()).max(24),
  mapping: z.record(z.string(), z.int().nullable()),
  mapping_source: z.enum(["local_fallback", "ai", "manual"]),
  rows: z
    .array(
      z.object({
        row_index: z.int(),
        values: z.record(z.string(), z.string()),
        status: z.enum(["valid", "duplicate", "error"]),
        issues: z.array(z.string()),
      }),
    )
    .max(100),
  summary: z.object({
    valid: z.int().nonnegative(),
    duplicate: z.int().nonnegative(),
    error: z.int().nonnegative(),
  }),
  impact: z.object({
    cash_by_account: z.record(z.string(), amounts).optional(),
    notes: z.array(z.string()),
  }),
});
export async function previewCsv(api: Backend, file: File, dataset: CsvDataset, profileId: string, cashAccount?: string) {
  if (file.size > 1048576 || !file.name.toLowerCase().endsWith(".csv"))
    throw Error("Pilih CSV hingga 1 MiB.");
  const form = new FormData();
  form.append("file", file);
  form.append("dataset", dataset);
  if (cashAccount) form.append("cash_account_id", cashAccount);
  const p = await api.http.post(
    "/api/v1/imports/csv/preview",
    form,
    (b) => csv.parse(data(b)),
    crypto.randomUUID(),
  );
  return reviewed(p, dataset, profileId);
}
function reviewed(p: z.infer<typeof csv>, dataset: CsvDataset, profileId: string) {
  if (p.profile_id !== profileId) throw Error("Pratinjau tidak sesuai dengan profil aktif.");
  if (p.dataset !== dataset || p.is_duplicate_batch)
    throw Error("Periksa jenis data atau berkas yang sudah diimpor.");
  for (const status of ["valid", "duplicate", "error"] as const) {
    if (p.rows.filter((r) => r.status === status).length !== p.summary[status])
      throw Error("Ringkasan impor tidak sesuai dengan baris yang ditampilkan.");
  }
  return {
    batch: p.batch_id,
    expenseMode: p.expense_mode,
    manual: p.mapping_source === "manual",
    version: p.version,
    impact: p.impact,
    dataset,
    headers: p.headers,
    mapping: Object.fromEntries(Object.entries(p.mapping).map(([key, v]) => [key, v ?? -1])),
    mappingSource: p.mapping_source === "ai" ? ("ai" as const) : ("local_fallback" as const),
    summary: p.summary,
    rows: p.rows.map((row) => ({ ...row, rowIndex: row.row_index })),
  };
}
export function confirmCsv(api: Backend, preview: Awaited<ReturnType<typeof previewCsv>>) {
  return api.write(
    "imports/csv/confirm",
    { batch_id: preview.batch, expected_version: preview.version },
    "post",
    undefined,
    preview.batch + ":v" + preview.version,
  );
}

type Batch = Awaited<ReturnType<typeof previewCsv>>;
export async function reviseCsv(api: Backend, b: Batch, profileId: string, patch: Record<string,unknown>) {
  const updated = csv.parse(await api.write("imports/csv/preview", {
    batch_id: b.batch, expected_version: b.version, patch,
  }, "patch", undefined, b.batch + ":edit:" + b.version));
  if (updated.batch_id !== b.batch || updated.version !== b.version + 1) throw Error("Versi CSV tidak sesuai.");
  return reviewed(updated, b.dataset, profileId);
}
export function cancelCsv(api: Backend, b: Batch) {
  return api.write("imports/csv/cancel", { batch_id:b.batch, expected_version:b.version },
    "post", undefined, b.batch + ":cancel:" + b.version);
}
const receipt = z.object({
  impact: z.object({cash_before_rp: z.int(),cash_after_rp:z.int(),stock_before_base_scaled:z.int(),stock_after_base_scaled:z.int()}).nullish(),
  total_discrepancy_rp: z.int().optional(),
  id: z.string().min(1),
  profile_id: z.string().min(1),
  status: z.literal("awaiting_approval"),
  version: z.int().positive(),
  supplier_id: z.string().nullish(),
  ingredient_id: z.string().nullish(),
  cash_account_id: z.string(),
  quantity_base_scaled: z.int(),
  base_unit: z.enum(["g", "ml", "pcs"]),
  needs_correction: z.boolean(),
  receipt_date: z.string().nullish(),
  ingredient_name: z.string().nullish(),
  supplier_name: z.string().nullish(),
  receipt_number: z.string().nullish(),
  quantity_scaled: z.int(),
  unit: z.string(),
  total_price_rp: z.int(),
  warnings: z.array(z.string()),
  uncertain_fields: z.array(z.string()),
});
export async function scan(api: Backend, file: File, profileId: string, cashAccount?: string) {
  if (file.size > 5 * 1048576 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error("Pilih gambar JPEG, PNG atau WebP hingga 5 MiB.");
  const form = new FormData();
  form.append("file", file);
  if (cashAccount) form.append("cash_account_id", cashAccount);
  const draft = await api.http.post(
    "/api/v1/ocr/receipts",
    form,
    (b) => receipt.parse(data(b)),
    crypto.randomUUID(),
  );
  if (draft.profile_id !== profileId) throw Error("Bon tidak sesuai dengan profil aktif.");
  return draft;
}

export type ReceiptDraft = z.infer<typeof receipt>;
export async function reviseReceipt(api: Backend, d: ReceiptDraft, patch: Record<string,unknown>) {
  const next=receipt.parse(await api.write("ocr/receipts", {
    id:d.id, expected_version:d.version, patch,
  }, "patch", undefined, d.id + ":edit:" + d.version));
  if (next.id !== d.id || next.profile_id !== d.profile_id || next.version !== d.version+1)
    throw Error("Revisi bon tidak sesuai draft.");
  return next;
}
export function finishReceipt(api:Backend, d:ReceiptDraft, action:"cancel"|"confirm") {
  if (action==="confirm" && (d.needs_correction || !d.impact)) throw Error("Periksa koreksi bon terlebih dahulu.");
  return api.write("ocr/receipts/" + encodeURIComponent(d.id) + "/" + action,
    {expected_version:d.version},"post",undefined,d.id + ":" + action + ":" + d.version);
}
