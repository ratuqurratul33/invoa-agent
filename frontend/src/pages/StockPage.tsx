import { useState } from "react";
import { AlertTriangle, Boxes, FileSpreadsheet, Plus, Power } from "lucide-react";
import { useApp } from "../data/demoStore";
import type { BaseUnit, Ingredient } from "../types/domain";
import { formatDateId, formatNumber, formatRupiah } from "../utils/format";
import { Badge, EmptyState, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function StockPage() {
  const { remote, uiMode, setUiMode, ingredients, stockMovements, priceHistory, addIngredient, toggleIngredientActive } =
    useApp();
  const [csvOpen, setCsvOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<Ingredient["category"]>("Bahan");
  const [baseUnit, setBaseUnit] = useState<BaseUnit>("g");
  const [stockBase, setStockBase] = useState("1000");
  const [minimumBase, setMinimumBase] = useState("500");
  const [baseUnitPriceRp, setBaseUnitPriceRp] = useState("20");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if(await addIngredient({
      name,
      category,
      baseUnit,
      stockBase: Number(stockBase) || 0,
      minimumBase: Number(minimumBase) || 0,
      baseUnitPriceRp: Number(baseUnitPriceRp) || 1,
    })===false)return;
    setName("");
    setAddOpen(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Persediaan Bahan"
        title="Bahan & Stok"
        description="Daftar bahan & kemasan dalam satuan dasar (g, ml, pcs). Harga beli terbaru dicatat terpisah dari harga dasar HPP aktif."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Tambah Bahan
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        {ingredients.length === 0 ? (
          <EmptyState
            compact
            title="Belum ada bahan atau kemasan"
            description="Tambahkan bahan baku pertama dalam satuan dasar (g, ml, pcs) untuk memantau stok menipis dan riwayat harga beli otomatis."
            actions={
              <>
                <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Tambah Bahan Pertama
                </button>
                <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Impor CSV Bahan
                </button>
              </>
            }
          />
        ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ingredients.map((ing) => {
            const low = ing.stockBase <= ing.minimumBase;
            const diffPrice = ing.latestPurchasePriceRp !== ing.baseUnitPriceRp;
            return (
              <div key={ing.id} className={`invoa-card p-5 hover:border-cobalt/35 ${!ing.active ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cobalt/12 text-cobalt dark:bg-cobalt/20 dark:text-skyGlow">
                      <Boxes className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">{ing.name}</h3>
                      <p className="text-[11px] text-[var(--invoa-muted)]">{ing.category}</p>
                    </div>
                  </div>
                  <Badge tone={low ? "red" : "green"}>{low ? "Menipis" : "Aman"}</Badge>
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <p className="text-2xl font-extrabold tabular-nums">
                    {formatNumber(ing.stockBase)}{" "}
                    <span className="text-sm font-semibold text-[var(--invoa-muted)]">{ing.baseUnit}</span>
                  </p>
                  <p className="text-[11px] text-[var(--invoa-muted)]">
                    Min: {formatNumber(ing.minimumBase)} {ing.baseUnit}
                  </p>
                </div>

                <div className="mt-3 space-y-1 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--invoa-muted)]">Harga dasar HPP</span>
                    <span className="font-bold tabular-nums">
                      {formatRupiah(ing.baseUnitPriceRp)}/{ing.baseUnit}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--invoa-muted)]">Harga beli terakhir</span>
                    <span className={`font-bold tabular-nums ${diffPrice ? "text-amber-600 dark:text-goldSpark" : ""}`}>
                      {formatRupiah(ing.latestPurchasePriceRp)}/{ing.baseUnit}
                    </span>
                  </div>
                </div>

                {diffPrice && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-goldSpark">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Harga berubah — tinjau simulasi di Menu &amp; HPP.
                  </p>
                )}

                <div className="mt-3 flex justify-end border-t border-[var(--invoa-border)] pt-2.5">
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-ghost min-h-[34px] px-2.5 text-xs"
                    onClick={() => toggleIngredientActive(ing.id)}
                  >
                    <Power className="h-3.5 w-3.5" /> {ing.active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )}

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <section className="invoa-card p-5">
            <h2 className="mb-3 text-base font-extrabold">Mutasi Stok Terbaru</h2>
            {stockMovements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/50 px-4 py-8 text-center text-xs text-[var(--invoa-muted)]">
                <Boxes className="mx-auto mb-2 h-6 w-6 opacity-60" />
                Belum ada mutasi stok tercatat.
              </div>
            ) : (
            <div className="divide-y divide-[var(--invoa-border)] text-xs">
              {remote && <p>Mutasi stok belum terhubung ke API.</p>}
              {stockMovements.slice(0, 8).map((sm) => {
                const ing = ingredients.find((i) => i.id === sm.ingredientId);
                return (
                  <div key={sm.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{sm.note}</p>
                      <p className="text-[11px] text-[var(--invoa-muted)]">
                        {sm.sourceType} • {formatDateId(sm.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-extrabold tabular-nums ${
                        sm.deltaBase >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {sm.deltaBase >= 0 ? "+" : ""}
                      {formatNumber(sm.deltaBase)} {ing?.baseUnit ?? ""}
                    </span>
                  </div>
                );
              })}
            </div>
            )}
          </section>

          <section className="invoa-card p-5">
            <h2 className="mb-3 text-base font-extrabold">Riwayat Harga Beli</h2>
            {priceHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/50 px-4 py-8 text-center text-xs text-[var(--invoa-muted)]">
                <AlertTriangle className="mx-auto mb-2 h-6 w-6 opacity-60" />
                Belum ada riwayat harga beli tercatat.
              </div>
            ) : (
            <div className="divide-y divide-[var(--invoa-border)] text-xs">
              {remote && <p>Riwayat harga belum terhubung ke API.</p>}
              {priceHistory.slice(0, 8).map((ph) => {
                const ing = ingredients.find((i) => i.id === ph.ingredientId);
                return (
                  <div key={ph.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-semibold">{ing?.name ?? ph.ingredientId}</p>
                      <p className="text-[11px] text-[var(--invoa-muted)]">
                        {ph.supplierName} • {formatDateId(ph.date)} • {ph.source}
                      </p>
                    </div>
                    <span className="font-extrabold tabular-nums">
                      {formatRupiah(ph.pricePerBaseRp)}/{ing?.baseUnit ?? ""}
                    </span>
                  </div>
                );
              })}
            </div>
            )}
          </section>
        </div>
      </StateGate>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Bahan / Kemasan">
        <form onSubmit={handleAdd} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Nama Bahan *</span>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="invoa-input" placeholder="Contoh: Coklat Bubuk" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Kategori</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as Ingredient["category"])} className="invoa-input">
                <option value="Bahan">Bahan</option>
                <option value="Kemasan">Kemasan</option>
                <option value="Operasional">Operasional</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Satuan Dasar</span>
              <select value={baseUnit} onChange={(e) => setBaseUnit(e.target.value as BaseUnit)} className="invoa-input">
                <option value="g">g (gram)</option>
                <option value="ml">ml (mililiter)</option>
                <option value="pcs">pcs</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Stok Awal</span>
              <input type="number" min={0} value={stockBase} onChange={(e) => setStockBase(e.target.value)} className="invoa-input tabular-nums" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Min. Stok</span>
              <input type="number" min={0} value={minimumBase} onChange={(e) => setMinimumBase(e.target.value)} className="invoa-input tabular-nums" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Harga/{baseUnit}</span>
              <input type="number" min={1} value={baseUnitPriceRp} onChange={(e) => setBaseUnitPriceRp(e.target.value)} className="invoa-input tabular-nums" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setAddOpen(false)}>Batal</button>
            <button type="submit" className="invoa-btn invoa-btn-primary">Simpan Bahan</button>
          </div>
        </form>
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="material" />
    </div>
  );
}
