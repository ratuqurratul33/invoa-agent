import { z } from "zod";
import { data, segment, type Backend } from "./backend.ts";
import { camel } from "./snapshot.ts";

const prices = z
  .object({
    batchBreakdown: z.array(z.object({ batchCostRp: z.int() })),
    ingredientBreakdown: z.array(
      z.object({
        componentId: z.string(),
        ingredientId: z.string(),
        ingredientName: z.string(),
        qtyBase: z.number(),
        baseUnit: z.string(),
        usedUnitPriceRp: z.number(),
        batchCostRp: z.int(),
      }),
    ),
    packagingCostRp: z.int(),
    hppPerPortionRp: z.int(),
    sellingPriceRp: z.int().positive(),
    foodCostPct: z.number(),
    grossMarginPct: z.number(),
  })
  .transform((p) => ({
    ...p,
    batchCostRp: p.batchBreakdown.reduce((sum, b) => sum + b.batchCostRp, 0),
    lines: p.ingredientBreakdown.map((i) => ({
      ingredientId: i.componentId + ":" + i.ingredientId,
      name: i.ingredientName,
      qtyBase: i.qtyBase,
      baseUnit: i.baseUnit,
      unitPriceRp: i.usedUnitPriceRp,
      costRp: i.batchCostRp,
    })),
  }));
export function readHpp(api: Backend, id: string, signal: AbortSignal) {
  return api.http.read(
    "/api/v1/menus/" + segment(id),
    (body) => {
      const report = z
        .object({
          menuId: z.literal(id),
          active: prices,
          simulated: prices,
          discountedActive: z
            .object({
              discountedSellingPriceRp: z.int(),
              foodCostPct: z.number(),
              grossMarginPct: z.number(),
            })
            .transform((d) => ({ ...d, sellingPriceRp: d.discountedSellingPriceRp }))
            .nullish(),
        })
        .parse(camel(data(body)));
      const rows = report.active.lines.map((a) =>
        report.simulated.lines.find((s) => s.ingredientId === a.ingredientId),
      );
      if (rows.some((r) => !r) || rows.length !== report.simulated.lines.length)
        throw Error("Recipe mismatch");
      return { ...report, simulated: { ...report.simulated, lines: rows.map((r) => r!) } };
    },
    signal,
  );
}
