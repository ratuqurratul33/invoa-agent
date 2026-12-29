import {readHpp} from "../data/hpp";
import { useEffect,useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Sparkles, Tag } from "lucide-react";
import { useApp } from "../data/demoStore";
import { computeMenuHpp, formatNumber, formatRupiah, roundUpTo500 } from "../utils/format";
import { Badge, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function MenuHppPage() {
  const { remote,uiMode, setUiMode, menus, ingredients, campaigns, approveNewBasePrice } = useApp();
  const [selectedMenuId, setSelectedMenuId] = useState(menus[0]?.id ?? "");
  const [targetFoodCostPct, setTargetFoodCostPct] = useState(35);
  const [simPriceOverride, setSimPriceOverride] = useState<string>("");
  const [csvOpen, setCsvOpen] = useState(false);

  const menu = menus.find((m) => m.id === selectedMenuId) ?? menus[0];
  const api=remote?.api;
  const [report,setReport]=useState<Awaited<ReturnType<typeof readHpp>>>();
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!api||!menu)return;
    const controller=new AbortController();
    setReport(undefined);setFailed(false);
    readHpp(api,menu.id,controller.signal).then(value=>{
      if(!controller.signal.aborted)setReport(value);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    return ()=>controller.abort();
  },[menu,api,attempt]);
  if (!menu) return <p role="status">Belum ada menu untuk simulasi HPP.</p>;

  if(api&&(!report||report.menuId!==menu.id))return failed?
    <button className="invoa-btn invoa-btn-primary" onClick={()=>retry(n=>n+1)}>HPP gagal dimuat. Coba lagi</button>:<p role="status">Memuat HPP...</p>;
  const activeCamp = campaigns.find((c) => c.active && c.menuId === menu.id);
  const active = report?.active ?? computeMenuHpp(menu, ingredients, "active");
  const simulated = report?.simulated ?? computeMenuHpp(menu, ingredients, "simulated", {
    overrideSellingPriceRp: simPriceOverride ? Number(simPriceOverride) : undefined,
  });
  const discounted = report ? report.discountedActive : activeCamp
    ? computeMenuHpp(menu, ingredients, "active", { discountRp: activeCamp.discountRp })
    : null;

  const mismatchedIngredients = menu.recipe
    .map((r) => ingredients.find((i) => i.id === r.ingredientId))
    .filter((i): i is NonNullable<typeof i> => Boolean(i && i.latestPurchasePriceRp !== i.baseUnitPriceRp));

  const recommendedRaw = simulated.hppPerPortionRp / Math.max(0.01, targetFoodCostPct / 100);
  const recommendedRounded = roundUpTo500(recommendedRaw);
  const recommendedActualFc = Number(((simulated.hppPerPortionRp / recommendedRounded) * 100).toFixed(2));

  return (
    <div>
      <PageHeader
        eyebrow="M11–M12 • Kalkulator PR #19"
        title="Menu & HPP"
        description="HPP aktif memakai harga dasar yang disetujui pemilik. Harga beli baru hanya muncul sebagai simulasi sampai Anda menyetujuinya secara terpisah."
        actions={
          <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
            <FileSpreadsheet className="h-4 w-4" />
            Impor CSV Resep
          </button>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        {menus.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {menus.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMenuId(m.id)}
                className={`invoa-btn ${m.id === menu.id ? "invoa-btn-primary" : "invoa-btn-secondary"}`}
              >
                {m.name}
              </button>
            ))}
          </div>
        )}

        {/* Alert if purchase price changed */}
        {mismatchedIngredients.length > 0 && (
          <div className="mb-5 rounded-2xl border border-goldSpark/45 bg-goldSpark/10 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-goldSpark" />
                <div>
                  <p className="text-sm font-extrabold">
                    Harga beli baru berbeda dari harga dasar HPP aktif!
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">
                    {mismatchedIngredients
                      .map(
                        (i) =>
                          `${i.name}: dasar ${formatRupiah(i.baseUnitPriceRp)}/${i.baseUnit} → beli baru ${formatRupiah(i.latestPurchasePriceRp)}/${i.baseUnit}`,
                      )
                      .join(" • ")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {mismatchedIngredients.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    className="invoa-btn invoa-btn-primary min-h-[40px] px-3 text-xs"
                    onClick={() => approveNewBasePrice(i.id, i.latestPurchasePriceRp, menu.id)}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Setujui Dasar Baru ({i.name})
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3 Clearly Separated Comparison Cards (PR #19 contract) */}
        <div className="grid gap-4 md:grid-cols-3">
          {/* Active HPP */}
          <div className="invoa-card border-emerald-500/35 p-5">
            <div className="mb-3 flex items-center justify-between">
              <Badge tone="green">HPP AKTIF (Resmi)</Badge>
              <span className="text-[11px] text-[var(--invoa-muted)]">{menu.batchPortions} porsi/batch</span>
            </div>
            <p className="text-3xl font-extrabold tabular-nums">{formatRupiah(active.hppPerPortionRp)}</p>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Batch {formatRupiah(active.batchCostRp)} + Kemasan {formatRupiah(active.packagingCostRp)}/porsi
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--invoa-border)] pt-3 text-xs">
              <div>
                <p className="text-[var(--invoa-muted)]">Food Cost</p>
                <p className="text-base font-extrabold text-emerald-400 tabular-nums">{active.foodCostPct}%</p>
              </div>
              <div>
                <p className="text-[var(--invoa-muted)]">Margin Kotor</p>
                <p className="text-base font-extrabold tabular-nums">{active.grossMarginPct}%</p>
              </div>
            </div>
          </div>

          {/* Simulated HPP */}
          <div className="invoa-card border-goldSpark/40 p-5">
            <div className="mb-3 flex items-center justify-between">
              <Badge tone="gold">
                <Sparkles className="h-3 w-3" /> SIMULASI (Tidak Aktif)
              </Badge>
            </div>
            <p className="text-3xl font-extrabold tabular-nums">{formatRupiah(simulated.hppPerPortionRp)}</p>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Batch {formatRupiah(simulated.batchCostRp)} • Harga jual {formatRupiah(simulated.sellingPriceRp)}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--invoa-border)] pt-3 text-xs">
              <div>
                <p className="text-[var(--invoa-muted)]">Food Cost Simulasi</p>
                <p className="text-base font-extrabold text-goldSpark tabular-nums">{simulated.foodCostPct}%</p>
              </div>
              <div>
                <p className="text-[var(--invoa-muted)]">Margin Kotor</p>
                <p className="text-base font-extrabold tabular-nums">{simulated.grossMarginPct}%</p>
              </div>
            </div>
          </div>

          {/* Discounted Campaign Impact */}
          <div className="invoa-card border-skyGlow/35 p-5">
            <div className="mb-3 flex items-center justify-between">
              <Badge tone="sky">
                <Tag className="h-3 w-3" /> DAMPAK CAMPAIGN
              </Badge>
            </div>
            {discounted && activeCamp ? (
              <>
                <p className="text-3xl font-extrabold tabular-nums">{formatRupiah(discounted.sellingPriceRp)}</p>
                <p className="mt-1 text-xs text-[var(--invoa-muted)]">
                  {activeCamp.name} (-{formatRupiah(activeCamp.discountRp)}/pcs)
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--invoa-border)] pt-3 text-xs">
                  <div>
                    <p className="text-[var(--invoa-muted)]">Food Cost Promo</p>
                    <p className="text-base font-extrabold text-skyGlow tabular-nums">{discounted.foodCostPct}%</p>
                  </div>
                  <div>
                    <p className="text-[var(--invoa-muted)]">Margin Promo</p>
                    <p className="text-base font-extrabold tabular-nums">{discounted.grossMarginPct}%</p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-[var(--invoa-muted)]">Tidak ada campaign aktif untuk menu ini.</p>
            )}
          </div>
        </div>

        {/* Recipe Breakdown & Target Calculator */}
        <div className="mt-6 grid gap-4 lg:grid-cols-12">
          <section className="invoa-card p-5 lg:col-span-7">
            <h2 className="mb-3 text-base font-extrabold">Rincian Resep — {menu.name}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--invoa-border)] text-[var(--invoa-muted)]">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Bahan</th>
                    <th className="py-2.5 pr-3 font-semibold">Takaran Batch</th>
                    <th className="py-2.5 pr-3 font-semibold">Harga Dasar</th>
                    <th className="py-2.5 pr-3 font-semibold">Biaya Aktif</th>
                    <th className="py-2.5 font-semibold">Biaya Simulasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--invoa-border)]">
                  {active.lines.map((line, i) => {
                    const simLine = simulated.lines[i];
                    const changed = simLine.costRp !== line.costRp;
                    return (
                      <tr key={line.ingredientId}>
                        <td className="py-3 pr-3 font-semibold">{line.name}</td>
                        <td className="py-3 pr-3 tabular-nums">
                          {formatNumber(line.qtyBase)} {line.baseUnit}
                        </td>
                        <td className="py-3 pr-3 tabular-nums">
                          {formatRupiah(line.unitPriceRp)}/{line.baseUnit}
                        </td>
                        <td className="py-3 pr-3 font-semibold tabular-nums">{formatRupiah(line.costRp)}</td>
                        <td className={`py-3 font-bold tabular-nums ${changed ? "text-goldSpark" : ""}`}>
                          {formatRupiah(simLine.costRp)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="invoa-card p-5 lg:col-span-5">
            <h2 className="mb-3 text-base font-extrabold">Simulasi Target Food Cost</h2>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Target Food Cost (%)</span>
                <input
                  type="number"
                  min={10}
                  max={95}
                  value={targetFoodCostPct}
                  onChange={(e) => setTargetFoodCostPct(Math.max(10, Math.min(95, Number(e.target.value))))}
                  className="invoa-input tabular-nums"
                />
              </label>

              <label hidden={!!remote}>
                <span className="mb-1 block text-xs font-semibold">Uji Harga Jual Manual (opsional)</span>
                <input
                  type="number"
                  min={0}
                  value={simPriceOverride}
                  onChange={(e) => setSimPriceOverride(e.target.value)}
                  placeholder={`Default: ${menu.sellingPriceRp}`}
                  className="invoa-input tabular-nums"
                />
              </label>

              <div className="invoa-card-alt p-4">
                <p className="text-[11px] font-semibold text-[var(--invoa-muted)]">
                  Rekomendasi Harga Jual (pembulatan atas kelipatan Rp500)
                </p>
                <p className="mt-1 text-2xl font-extrabold text-skyGlow tabular-nums">
                  {formatRupiah(recommendedRounded)}
                </p>
                <p className="mt-1 text-xs text-[var(--invoa-muted)]">
                  Food cost aktual: <strong>{recommendedActualFc}%</strong> (teoritis {formatRupiah(Math.ceil(recommendedRaw))})
                </p>
              </div>
            </div>
          </section>
        </div>
      </StateGate>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="recipe" />
    </div>
  );
}
