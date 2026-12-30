import { useState } from "react";
import { FileSpreadsheet, Pencil, Phone, Plus, Power, Search, Users } from "lucide-react";
import { useApp } from "../data/demoStore";
import type { Partner, PartnerRole } from "../types/domain";
import { Badge, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

export function PartnersPage() {
  const { uiMode, setUiMode, partners, addPartner, updatePartner, togglePartnerActive } = useApp();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | PartnerRole>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);

  const [role, setRole] = useState<PartnerRole>("customer");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");

  const filtered = partners.filter((p) => {
    const matchRole =
      roleFilter === "all" ||
      p.role === roleFilter ||
      (roleFilter !== "both" && p.role === "both");
    const matchText =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.phone.toLowerCase().includes(search.toLowerCase());
    return matchRole && matchText;
  });

  function openCreate() {
    setEditing(null);
    setRole("customer");
    setName("");
    setPhone("");
    setNote("");
    setModalOpen(true);
  }

  function openEdit(p: Partner) {
    setEditing(p);
    setRole(p.role);
    setName(p.name);
    setPhone(p.phone);
    setNote(p.note ?? "");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (editing) {
      if(await updatePartner(editing.id, { name, phone, note })===false)return;
    } else {
      if(!await addPartner({ role, name, phone, note }))return;
    }
    setModalOpen(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow="M10 • Menu #8"
        title="Mitra (Pelanggan & Pemasok)"
        description="Satu daftar terpadu untuk pelanggan invoice dan pemasok bahan. Mitra terpakai dinonaktifkan (soft delete), tidak dihapus permanen."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Mitra
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--invoa-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau nomor telepon mitra..."
              className="invoa-input pl-10"
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface)] p-1">
            {(["all", "customer", "supplier", "both"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition ${
                  roleFilter === r
                    ? "bg-cobalt text-white"
                    : "text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
                }`}
              >
                {r === "all"
                  ? "Semua"
                  : r === "customer"
                    ? "Pelanggan"
                    : r === "supplier"
                      ? "Pemasok"
                      : "Keduanya"}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <div key={p.id} className={`invoa-card p-4 ${!p.active ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cobalt/15 text-skyGlow">
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold">{p.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--invoa-muted)]">
                      <Phone className="h-3 w-3" /> {p.phone || "-"}
                    </p>
                  </div>
                </div>
                <Badge tone={p.role === "customer" ? "sky" : p.role === "both" ? "cobalt" : "gold"}>
                  {p.role === "customer"
                    ? "Pelanggan"
                    : p.role === "both"
                      ? "Pelanggan & Pemasok"
                      : "Pemasok"}
                </Badge>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--invoa-border)] pt-3">
                <Badge tone={p.active ? "green" : "slate"}>{p.active ? "Aktif" : "Nonaktif"}</Badge>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-ghost min-h-[36px] px-2.5 text-xs"
                    onClick={() => openEdit(p)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-ghost min-h-[36px] px-2.5 text-xs"
                    onClick={() => togglePartnerActive(p.id)}
                  >
                    <Power className="h-3.5 w-3.5" /> {p.active ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </StateGate>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Mitra" : "Tambah Mitra Baru"}
        subtitle="Mitra baru langsung tersedia di dropdown Invoice & Pembelian."
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && (
            <div>
              <p className="mb-1.5 text-xs font-semibold">Jenis Mitra</p>
              <div className="grid grid-cols-3 gap-2">
                {(["customer", "supplier", "both"] as PartnerRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold transition ${
                      role === r
                        ? "border-cobalt bg-cobalt text-white"
                        : "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]"
                    }`}
                  >
                    {r === "customer" ? "Pelanggan" : r === "supplier" ? "Pemasok" : "Keduanya"}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">Nama Mitra *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Bu Sari / Toko Bahan Jaya"
              className="invoa-input"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">No. Telepon / WhatsApp</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812xxxxxxxx"
              className="invoa-input"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">Catatan (opsional)</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Alamat singkat / jadwal antar"
              className="invoa-input"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setModalOpen(false)}>
              Batal
            </button>
            <button type="submit" className="invoa-btn invoa-btn-primary">
              Simpan Mitra
            </button>
          </div>
        </form>
      </Modal>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} dataset="customer" />
    </div>
  );
}
