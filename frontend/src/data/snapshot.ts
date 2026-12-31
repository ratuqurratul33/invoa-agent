import { z } from "zod";
import { data, segment, type Backend } from "./backend.ts";

const id = z.string().min(1),
  str = z.string(),
  num = z.number(),
  rp = z.int(),
  bool = z.boolean();
const source = z.enum(["MANUAL", "CSV", "OCR", "AI"]);
const profile = z.object({ id, name: id, ownerName: id, currency: z.literal("IDR") });
const partner = z.object({
  id,
  name: id,
  role: z.enum(["supplier", "customer", "both"]),
  phone: str,
  email: str.optional(),
  note: str.optional(),
  active: bool,
  usedInTransaction: bool,
});
const account = z.object({
  id,
  name: id,
  type: z.enum(["cash", "bank"]),
  balanceRp: rp,
  active: bool,
});
const movement = z.object({
  id,
  accountId: id,
  direction: z.enum(["in", "out"]),
  amountRp: rp,
  label: str,
  source,
  refId: id,
  createdAt: id,
});
const ingredient = z.object({
  id,
  name: id,
  category: z.enum(["Bahan", "Kemasan", "Operasional"]),
  baseUnit: z.enum(["g", "ml", "pcs"]),
  stockBase: num,
  minimumBase: num,
  baseUnitPriceRp: num,
  latestPurchasePriceRp: num,
  active: bool,
});
const menu = z.object({
  id,
  name: id,
  batchPortions: num.positive(),
  sellingPriceRp: rp,
  packagingCostRp: rp,
  active: bool,
  recipe: z.array(z.object({ ingredientId: id, qtyBase: num.positive() })),
});
const line = z.object({
  menuId: id,
  name: id,
  qty: num,
  unitPriceRp: rp,
  campaignDiscountRp: rp,
  manualDiscountRp: rp,
  discountSource: z.enum(["none", "campaign", "manual"]),
});
export const invoiceStatus = z.preprocess(
  (value) => {
    if (value === "LUNAS") return "paid";
    return typeof value === "string" ? value.toLowerCase() : value;
  },
  z.enum(["draft", "unpaid", "paid", "cancelled"]),
);
const invoice = z.object({
  id,
  number: id,
  customerId: id,
  customerName: id,
  date: id,
  dueDate: id,
  lines: z.array(line),
  subtotalRp: rp,
  discountTotalRp: rp,
  taxPct: num,
  taxRp: rp,
  totalRp: rp,
  status: invoiceStatus,
  isHistorical: bool,
  receiptId: id.optional(),
  cashAccountId: id.optional(),
  createdAt: id,
});
const expense = z.object({
  id,
  kind: z.enum(["purchase", "operational"]),
  title: id,
  date: id,
  amountRp: rp,
  accountId: id,
  supplierId: id.optional(),
  ingredientId: id.optional(),
  qtyBase: num.optional(),
  receiptNumber: str.optional(),
  source,
  isHistorical: bool,
});
const campaign = z.object({
  id,
  name: id,
  menuId: id,
  discountRp: rp,
  startDate: id,
  endDate: id,
  active: bool,
});
const audit = z.object({ id, actor: str, source, action: str, detail: str, createdAt: id });
const totals = z.object({ totalCashRp: rp, receivedRevenueRp: rp, totalExpensesRp: rp });
const tax = z.object({ taxEnabled: bool, taxPct: num.min(0).max(100) });

export function camel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camel);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
      camel(v),
    ]),
  );
}

const invoicePage = z.union([
  z.array(invoice).transform((items) => ({ items, page: 1, totalPages: 1 })),
  z.object({
    items: z.array(invoice),
    page: z.int().positive().default(1),
    totalPages: z.int().nonnegative().max(100).default(1),
  }),
]);

// Dashboard totals and status filters both depend on a complete invoice list.
export async function readInvoices(api: Backend, signal: AbortSignal) {
  const rows: z.infer<typeof invoice>[] = [];
  const seen = new Set<string>();
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const path = "/api/v1/invoices" + (page === 1 ? "" : "?page=" + page);
    const result = await api.http.read(
      path,
      (body) => {
        const value = invoicePage.parse(camel(data(body)));
        if (
          value.page !== page ||
          (page > 1 && value.totalPages !== pages) ||
          (!value.items.length && value.totalPages > 1) ||
          (value.items.length && !value.totalPages)
        )
          throw Error("Invalid invoice pagination");
        for (const item of value.items) {
          if (seen.has(item.id)) throw Error("Duplicate invoice across pages");
          seen.add(item.id);
        }
        return value;
      },
      signal,
    );
    pages = result.totalPages;
    rows.push(...result.items);
  }
  return rows;
}

export async function loadSnapshot(api: Backend, signal: AbortSignal, settings: boolean) {
  const read = <T>(path: string, schema: z.ZodType<T>) =>
    api.http.read("/api/v1/" + path, (body) => schema.parse(camel(data(body))), signal);
  const list = <T>(path: string, schema: z.ZodType<T>) =>
    read(
      path,
      z.union([z.array(schema), z.object({ items: z.array(schema) }).transform((v) => v.items)]),
    );
  const session = await read("session", z.object({ profileId: id }));
  const business = await read("profile", profile);
  if (session.profileId !== business.id) throw Error("Profile mismatch");
  const [
    dashboard,
    customers,
    suppliers,
    cashAccounts,
    ingredients,
    menus,
    campaigns,
    invoices,
    expenses,
    taxes,
    auditLogs,
  ] = await Promise.all([
    read("dashboard/summary", totals),
    list("partners?role=customer", partner),
    list("partners?role=supplier", partner),
    list("cash-accounts", account),
    list("ingredients", ingredient),
    list("menus", menu),
    list("campaigns", campaign),
    readInvoices(api, signal),
    list("expenses", expense),
    read("settings/tax", tax),
    settings ? list("audit-logs", audit) : [],
  ]);
  const ledger = await Promise.all(
    cashAccounts.map((a) => list("cash-accounts/" + segment(a.id) + "/movements", movement)),
  );
  const partnersById = new Map<string, z.infer<typeof partner>>();
  for (const item of [...customers, ...suppliers]) {
    const existing = partnersById.get(item.id);
    partnersById.set(
      item.id,
      existing && existing.role !== item.role ? { ...existing, ...item, role: "both" } : item,
    );
  }
  return {
    profile: { ...business, ...taxes },
    dashboard,
    partners: Array.from(partnersById.values()),
    cashAccounts,
    cashMovements: ledger.flat(),
    ingredients,
    menus,
    campaigns,
    invoices,
    expenses,
    auditLogs,
    receipts: [],
    priceHistory: [],
    stockMovements: [],
  };
}
export type Snapshot = Awaited<ReturnType<typeof loadSnapshot>>;
