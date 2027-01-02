import { useEffect, useState } from "react";
import { Percent, Plus, Power, Tag } from "lucide-react";
import { useApp } from "../data/demoStore";
import { businessDate, campaignState } from "../data/campaign";
import { formatDateId, formatRupiah } from "../utils/format";
import { Badge, EmptyState, Modal, PageHeader, StateGate } from "../components/ui/Primitives";

export function CampaignsPage() {
  const { uiMode, setUiMode, campaigns, menus: allMenus, addCampaign, toggleCampaignActive, remote, notify } = useApp();
  const menus = allMenus.filter(m => m.active);
  const overlaps = (menu: string, start: string, end: string, ignore?: string) =>
    campaigns.some(c => c.id !== ignore && c.menuId === menu && c.active && c.startDate <= end && c.endDate >= start);
  const conflict = () => notify("error", "Periode campaign menu ini bertabrakan.");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [menuId, setMenuId] = useState(menus[0]?.id ?? "");
  const [discountRp, setDiscountRp] = useState("2000");
  const [startDate, setStartDate] = useState(businessDate);
  const [endDate, setEndDate] = useState(businessDate);

  useEffect(() => {
    if (menus.length > 0 && !menus.some((m) => m.id === menuId)) {
      setMenuId(menus[0].id);
    }
  }, [menus, menuId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (overlaps(menuId, startDate, endDate)) return conflict();
    const saved = await addCampaign({
      name,
      menuId,
      discountRp: Number(discountRp),
      startDate,
      endDate,
    });
    if (saved === false) return;
    setName("");
    setOpen(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Promo Terkontrol"
        title="Campaign & Diskon"
        description="Atur diskon per item menu sesuai periode aktif. Sistem menjamin 1 diskon efektif per item (tidak ditumpuk dengan diskon manual)."
        actions={
          <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat Campaign
          </button>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        <div className="mb-5 rounded-xl border border-cobalt/20 bg-cobalt/[0.06] p-3.5 text-xs text-[var(--invoa-text)] dark:border-skyGlow/30 dark:bg-skyGlow/10 dark:text-skyGlow">
          <strong className="text-cobalt dark:text-skyGlow">Info Diskon:</strong> Diskon campaign
          dan diskon manual tidak pernah digabung pada item yang sama. Pajak opsional dihitung dari
          nilai setelah diskon.
        </div>

        {campaigns.length === 0 ? (
          <EmptyState
            title="Belum ada campaign diskon"
            description="Buat promo diskon per menu dengan batas periode aktif agar margin usaha tetap aman."
            actions={
              <button type="button" className="invoa-btn invoa-btn-primary" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                Buat Campaign Pertama
              </button>
            }
          />
        ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {campaigns.map((c) => {
            const state = campaignState(c);
            const menu = allMenus.find((m) => m.id === c.menuId);
            return (
              <div key={c.id} className={`invoa-card p-5 hover:border-cobalt/35 ${!c.active ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cobalt/12 text-cobalt dark:bg-cobalt/20 dark:text-skyGlow">
                      <Tag className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">{c.name}</h3>
                      <p className="text-xs text-[var(--invoa-muted)]">
                        Target: {menu?.name ?? c.menuId}
                      </p>
                    </div>
                  </div>
                  <Badge tone={state === "Aktif" ? "green" : "slate"}>{state}</Badge>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--invoa-surface-alt)] p-3 text-xs">
                  <span className="flex items-center gap-1.5 text-[var(--invoa-muted)]">
                    <Percent className="h-3.5 w-3.5 text-amber-600 dark:text-goldSpark" />
                    {formatDateId(c.startDate)} – {formatDateId(c.endDate)}
                  </span>
                  <span className="text-sm font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
                    -{formatRupiah(c.discountRp)}/item
                  </span>
                </div>

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-ghost min-h-[36px] px-3 text-xs"
                    disabled={remote?.busy || state === "Berakhir"}
                    onClick={() => {
                      if (!c.active && overlaps(c.menuId, c.startDate, c.endDate, c.id)) return conflict();
                      void toggleCampaignActive(c.id);
                    }}
                  >
                    <Power className="h-3.5 w-3.5" /> {state === "Berakhir" ? state : c.active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </StateGate>

      <Modal open={open} onClose={() => setOpen(false)} title="Buat Campaign Baru">
        <form onSubmit={handleSave} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold">Nama Campaign *</span>
            <input type="text" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="invoa-input" placeholder="Promo Akhir Bulan" />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Menu Sasaran</span>
              <select required value={menuId} onChange={(e) => setMenuId(e.target.value)} className="invoa-input">
                {menus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Diskon/Item (Rp)</span>
              <input type="number" required min={100} max={menus.find(m => m.id === menuId)?.sellingPriceRp} value={discountRp} onChange={(e) => setDiscountRp(e.target.value)} className="invoa-input tabular-nums" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Mulai</span>
              <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="invoa-input" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold">Selesai</span>
              <input type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="invoa-input" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setOpen(false)}>Batal</button>
            <button type="submit" disabled={remote?.busy || !menus.length} className="invoa-btn invoa-btn-primary">Simpan Campaign</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
