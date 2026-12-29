import type { Ingredient, MenuItem } from "../types/domain";

export function formatRupiah(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}Rp${Math.abs(Math.round(amount)).toLocaleString("id-ID")}`;
}

export function formatNumber(value: number, maxFraction = 2): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: maxFraction });
}

export function formatDateId(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function roundUpTo500(value: number): number {
  return Math.ceil(value / 500) * 500;
}

export interface HppSnapshot {
  batchCostRp: number;
  componentCostPerPortionRp: number;
  packagingCostRp: number;
  hppPerPortionRp: number;
  sellingPriceRp: number;
  foodCostPct: number;
  grossMarginPct: number;
  lines: Array<{
    ingredientId: string;
    name: string;
    qtyBase: number;
    baseUnit: string;
    unitPriceRp: number;
    costRp: number;
  }>;
}

/**
 * Deterministic menu HPP engine mirroring PR #19 (`invoa-hpp-calculator`)
 * separating active approved base prices from simulated latest purchase prices.
 */
export function computeMenuHpp(
  menu: MenuItem,
  ingredients: Ingredient[],
  mode: "active" | "simulated",
  options?: {
    overrideSellingPriceRp?: number;
    overridePrices?: Record<string, number>;
    discountRp?: number;
  },
): HppSnapshot {
  const lines = menu.recipe.map((r) => {
    const ing = ingredients.find((i) => i.id === r.ingredientId);
    const unitPriceRp =
      options?.overridePrices?.[r.ingredientId] ??
      (mode === "simulated" ? ing?.latestPurchasePriceRp ?? 0 : ing?.baseUnitPriceRp ?? 0);
    const costRp = Math.round(r.qtyBase * unitPriceRp);
    return {
      ingredientId: r.ingredientId,
      name: ing?.name ?? r.ingredientId,
      qtyBase: r.qtyBase,
      baseUnit: ing?.baseUnit ?? "unit",
      unitPriceRp,
      costRp,
    };
  });

  const batchCostRp = lines.reduce((sum, l) => sum + l.costRp, 0);
  const componentCostPerPortionRp = Math.round(batchCostRp / Math.max(1, menu.batchPortions));
  const hppPerPortionRp = componentCostPerPortionRp + menu.packagingCostRp;
  const baseSelling = options?.overrideSellingPriceRp ?? menu.sellingPriceRp;
  const sellingPriceRp = Math.max(1, baseSelling - (options?.discountRp ?? 0));
  const foodCostPct = Number(((hppPerPortionRp / sellingPriceRp) * 100).toFixed(2));
  const grossMarginPct = Number((((sellingPriceRp - hppPerPortionRp) / sellingPriceRp) * 100).toFixed(2));

  return {
    batchCostRp,
    componentCostPerPortionRp,
    packagingCostRp: menu.packagingCostRp,
    hppPerPortionRp,
    sellingPriceRp,
    foodCostPct,
    grossMarginPct,
    lines,
  };
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
