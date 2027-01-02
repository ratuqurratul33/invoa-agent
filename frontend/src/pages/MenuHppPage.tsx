import { useState } from "react";
import { AlertTriangle, Calculator, CheckCircle2, FileSpreadsheet, Plus, Sparkles, Tag } from "lucide-react";
import { currentCampaign } from "../data/campaign";
import { useApp } from "../data/demoStore";
import { computeMenuHpp, formatNumber, formatRupiah, roundUpTo500 } from "../utils/format";
import { Badge, EmptyState, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function MenuHppPage() {
  const { uiMode, setUiMode, menus, ingredients, campaigns, approveNewBasePrice, addMenu } = useApp();
  const [selectedMenuId, setSelectedMenuId] = useState(menus[0]?.id ?? "");
  const [targetFoodCostPct, setTargetFoodCostPct] = useState(40);
  const [simPriceOverride, setSimPriceOverride] = useState<string>("");
  const [csvOpen, setCsvOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const [newName, setNewName] = useState("");
  const [newBatch, setNewBatch] = useState("10");
  const [newPrice, setNewPrice] = useState("20000");
  const [newPack, setNewPack] = useState("1500");

  function handleAddMenu(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = addMenu({
      name: newName,
      batchPortions: Number(newBatch) || 1,
      sellingPriceRp: Number(newPrice) || 0,
      packagingCostRp: Number(newPack) || 0,
    });
    setSelectedMenuId(created.id);
    setNewName("");
    setAddOpen(false);
  }

  const menu = menus.find((m) => m.id === selectedMenuId) ?? menus[0];

  if (!menu) {
    return (
      <div>
        <PageHeader
          eyebrow="Kalkulator HPP"
          title="Menu & HPP"
          description="HPP aktif memakai harga dasar yang disetujui pemilik. Harga beli baru hanya muncul sebagai simulasi sampai Anda menyetujuinya secara terpisah."
          actions={
            <>
              <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
                <FileSpreadsheet className="h-4 w-4" />
                Impor CSV Resep
              </button>
              <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Tambah Menu
              </button>
            </>
          }
        />

        <EmptyState
          compact
          title="Belum ada menu & resep"
          description="Tambahkan menu jualan pertama Anda untuk menghitung HPP aktif, simulasi kenaikan harga bahan, food cost, dan rekomendasi harga jual otomatis."
          actions={
            <>
              <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Tambah Menu Pertama
              </button>
              <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
                <FileSpreadsheet className="h-4 w-4" />
                Impor CSV Resep
              </button>
            </>
          }
        />

        {/* Helpful overview preview cards (desktop/tablet only so mobile stays clean) */}
        <div className="mt-5 hidden gap-4 md:grid md:grid-cols-3">
          <div className="invoa-card border-emerald-500/25 p-5">
            <Badge tone="green">HPP AKTIF (Resmi)</Badge>
            <p className="mt-3 text-sm font-extrabold">Dasar Margin Terkunci</p>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Menggunakan harga dasar bahan yang sudah Anda setujui. Tidak berubah mendadak.
            </p>
          </div>
          <div className="invoa-card border-goldSpark/30 p-5">
            <Badge tone="gold">
              <Sparkles className="h-3 w-3" /> SIMULASI
            </Badge>
            <p className="mt-3 text-sm font-extrabold">Uji Kenaikan Harga Bahan</p>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Lihat dampak food cost &amp; saran harga jual bulat Rp500 sebelum menyetujui harga baru.
            </p>
          </div>
          <div className="invoa-card border-skyGlow/25 p-5">
            <Badge tone="sky">
              <Calculator className="h-3 w-3" /> CAMPAIGN
            </Badge>
            <p className="mt-3 text-sm font-extrabold">Kontrol Diskon Promo</p>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Pantau sisa margin kotor saat diskon campaign diterapkan (1 diskon efektif/item).
            </p>
          </div>
        </div>

        <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Menu Baru">
          <form onSubmit={handleAddMenu} className="space-y-3.5">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Nama Menu *</span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Box Cookies Choco"
                className="invoa-input"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Porsi/Batch</span>
                <input
                  type="number"
                  min={1}
                  value={newBatch}
                  onChange={(e) => setNewBatch(e.target.value)}
                  className="invoa-input tabular-nums"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Harga Jual (Rp)</span>
                <input
                  type="number"
                  min={0}
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="invoa-input tabular-nums"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Kemasan/Porsi</span>
                <input
                  type="number"
                  min={0}
                  value={newPack}
                  onChange={(e) => setNewPack(e.target.value)}
                  className="invoa-input tabular-nums"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setAddOpen(false)}>
                Batal
              </button>
              <button type="submit" className="invoa-btn invoa-btn-primary">
                Simpan Menu
              </button>
            </div>
          </form>
        </Modal>

        <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="recipe" />
      </div>
    );
  }

  const activeCamp = currentCampaign(campaigns, menu.id);
  const active = computeMenuHpp(menu, ingredients, "active");
  const simulated = computeMenuHpp(menu, ingredients, "simulated", {
    overrideSellingPriceRp: simPriceOverride ? Number(simPriceOverride) : undefined,
  });
  const discounted = activeCamp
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
        eyebrow="Kalkulator HPP"
        title="Menu & HPP"
        description="HPP aktif memakai harga dasar yang disetujui pemilik. Harga beli baru hanya muncul sebagai simulasi sampai Anda menyetujuinya secara terpisah."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV Resep
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Tambah Menu
            </button>
          </>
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
                <p className="text-base font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">{active.foodCostPct}%</p>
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
                <p className="text-base font-extrabold text-amber-600 tabular-nums dark:text-goldSpark">{simulated.foodCostPct}%</p>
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
                    <p className="text-base font-extrabold text-cobalt tabular-nums dark:text-skyGlow">{discounted.foodCostPct}%</p>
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
                        <td className={`py-3 font-bold tabular-nums ${changed ? "text-amber-600 dark:text-goldSpark" : ""}`}>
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

              <label className="block">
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
                <p className="mt-1 text-2xl font-extrabold text-cobalt tabular-nums dark:text-skyGlow">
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

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Menu Baru">
        <form onSubmit={handleAddMenu} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Nama Menu *</span>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contoh: Box Cookies Choco"
              className="invoa-input"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Porsi/Batch</span>
              <input
                type="number"
                min={1}
                value={newBatch}
                onChange={(e) => setNewBatch(e.target.value)}
                className="invoa-input tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Harga Jual (Rp)</span>
              <input
                type="number"
                min={0}
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="invoa-input tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Kemasan/Porsi</span>
              <input
                type="number"
                min={0}
                value={newPack}
                onChange={(e) => setNewPack(e.target.value)}
                className="invoa-input tabular-nums"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setAddOpen(false)}>
              Batal
            </button>
            <button type="submit" className="invoa-btn invoa-btn-primary">
              Simpan Menu
            </button>
          </div>
        </form>
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="recipe" />
    </div>
  );
}
