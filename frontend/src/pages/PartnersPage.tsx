import { useState } from "react";
import {
  Building2,
  CreditCard,
  FileSpreadsheet,
  Info,
  Landmark,
  Mail,
  Pencil,
  Phone,
  Plus,
  Power,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import type { Partner, PartnerRole } from "../types/domain";
import { Badge, EmptyState, FilterPills, Modal, PageHeader, StateGate } from "../components/ui/Primitives";
import { CsvImportModal } from "../components/CsvImportModal";

type FormTab = "general" | "bank" | "company" | "contact" | "payment";

const ROLE_META: Record<PartnerRole, { label: string; tone: "sky" | "gold" | "cobalt" }> = {
  customer: { label: "Pelanggan", tone: "sky" },
  supplier: { label: "Pemasok", tone: "gold" },
  both: { label: "Pelanggan & Pemasok", tone: "cobalt" },
};

const FORM_TABS: Array<{ id: FormTab; label: string; optional?: boolean; icon: typeof Info }> = [
  { id: "general", label: "Informasi Umum", icon: Info },
  { id: "bank", label: "Rekening Mitra", optional: true, icon: Landmark },
  { id: "company", label: "Detail Usaha", optional: true, icon: Building2 },
  { id: "contact", label: "Kontak PIC", optional: true, icon: UserCheck },
  { id: "payment", label: "Metode Bayar", optional: true, icon: CreditCard },
];

export function PartnersPage() {
  const { uiMode, setUiMode, partners, addPartner, updatePartner, togglePartnerActive } = useApp();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | PartnerRole>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);
  const [activeTab, setActiveTab] = useState<FormTab>("general");
  const [formError, setFormError] = useState("");

  // Form fields (detailed, inspired by Paper.id partner form, styled in INVOA)
  const [code, setCode] = useState("");
  const [role, setRole] = useState<PartnerRole>("customer");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  // Bank
  const [bankName, setBankName] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  // Company
  const [businessType, setBusinessType] = useState<NonNullable<Partner["businessType"]>>("UMKM");
  const [taxId, setTaxId] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  // PIC
  const [picName, setPicName] = useState("");
  const [picRole, setPicRole] = useState("");
  const [picPhone, setPicPhone] = useState("");
  const [picEmail, setPicEmail] = useState("");
  // Payment
  const [paymentTerm, setPaymentTerm] = useState<NonNullable<Partner["paymentTerm"]>>("Tunai");
  const [preferredMethod, setPreferredMethod] =
    useState<NonNullable<Partner["preferredMethod"]>>("Transfer Bank");

  const filtered = partners.filter((p) => {
    const matchRole = roleFilter === "all" || p.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.code ?? "").toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      (p.email ?? "").toLowerCase().includes(q);
    return matchRole && matchText;
  });

  function resetForm(nextCode: string) {
    setActiveTab("general");
    setCode(nextCode);
    setRole("customer");
    setName("");
    setPhone("");
    setEmail("");
    setCity("");
    setAddress("");
    setNote("");
    setBankName("");
    setBankAccountNo("");
    setBankAccountHolder("");
    setBusinessType("UMKM");
    setTaxId("");
    setBillingAddress("");
    setPicName("");
    setPicRole("");
    setPicPhone("");
    setPicEmail("");
    setPaymentTerm("Tunai");
    setPreferredMethod("Transfer Bank");
  }

  function openCreate() {
    setEditing(null);
    setFormError("");
    resetForm(`MTR-${String(partners.length + 1).padStart(3, "0")}`);
    setModalOpen(true);
  }

  function openEdit(p: Partner) {
    setEditing(p);
    setFormError("");
    setActiveTab("general");
    setCode(p.code ?? "");
    setRole(p.role);
    setName(p.name);
    setPhone(p.phone);
    setEmail(p.email ?? "");
    setCity(p.city ?? "");
    setAddress(p.address ?? "");
    setNote(p.note ?? "");
    setBankName(p.bankName ?? "");
    setBankAccountNo(p.bankAccountNo ?? "");
    setBankAccountHolder(p.bankAccountHolder ?? "");
    setBusinessType(p.businessType ?? "UMKM");
    setTaxId(p.taxId ?? "");
    setBillingAddress(p.billingAddress ?? "");
    setPicName(p.picName ?? "");
    setPicRole(p.picRole ?? "");
    setPicPhone(p.picPhone ?? "");
    setPicEmail(p.picEmail ?? "");
    setPaymentTerm(p.paymentTerm ?? "Tunai");
    setPreferredMethod(p.preferredMethod ?? "Transfer Bank");
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setActiveTab("general");
      setFormError("Nama mitra wajib diisi.");
      return;
    }
    if (!phone.trim()) {
      setActiveTab("general");
      setFormError("No. telepon utama wajib diisi.");
      return;
    }
    setFormError("");
    const payload = {
      code: code.trim() || undefined,
      role,
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || (editing ? "" : undefined),
      city: city.trim() || undefined,
      address: address.trim() || (editing ? "" : undefined),
      note: note.trim() || (editing ? "" : undefined),
      bankName: bankName.trim() || undefined,
      bankAccountNo: bankAccountNo.trim() || undefined,
      bankAccountHolder: bankAccountHolder.trim() || undefined,
      businessType,
      taxId: taxId.trim() || undefined,
      billingAddress: billingAddress.trim() || undefined,
      picName: picName.trim() || undefined,
      picRole: picRole.trim() || undefined,
      picPhone: picPhone.trim() || undefined,
      picEmail: picEmail.trim() || undefined,
      paymentTerm,
      preferredMethod,
    };
    if (editing) {
      updatePartner(editing.id, payload);
    } else {
      addPartner(payload);
    }
    setModalOpen(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Data Mitra"
        title="Mitra"
        description="Kelola profil lengkap pelanggan invoice dan pemasok bahan (rekening, kontak PIC, detail usaha, & termin bayar). Data terpakai dinonaktifkan tanpa menghapus riwayat."
        actions={
          <>
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" />
              Impor CSV
            </button>
            <button type="button" className="invoa-btn invoa-btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Buat Mitra Baru
            </button>
          </>
        }
      />

      <StateGate mode={uiMode} onRetry={() => setUiMode("normal")}>
        {/* Search & Rounded Pill Filter Bar */}
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-md">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--invoa-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, nama mitra, email, atau no. telepon..."
              className="invoa-input bg-[var(--invoa-surface)] pl-11 pr-4"
            />
          </div>

          <FilterPills
            ariaLabel="Filter tipe mitra"
            value={roleFilter}
            onChange={setRoleFilter}
            items={(["all", "customer", "supplier", "both"] as const).map((r) => ({
              id: r,
              label: r === "all" ? "Semua" : ROLE_META[r].label,
              count: r === "all" ? partners.length : partners.filter((p) => p.role === r).length,
            }))}
          />
        </div>

        {/* Empty State vs Data Table */}
        {partners.length === 0 ? (
          <EmptyState
            title="Belum ada mitra terdaftar"
            description="Tambahkan pelanggan atau pemasok lengkap dengan nomor WhatsApp, rekening bank, kontak PIC, dan termin pembayaran agar siap dipakai di setiap invoice & pengeluaran."
            actions={
              <>
                <button type="button" className="invoa-btn invoa-btn-primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Buat Mitra Pertama
                </button>
                <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setCsvOpen(true)}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Unggah Data CSV
                </button>
              </>
            }
          />
        ) : filtered.length === 0 ? (
          <div className="invoa-card px-6 py-10 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-cobalt/10 text-cobalt dark:text-skyGlow">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold">Mitra tidak ditemukan</h3>
            <p className="mt-1 text-xs text-[var(--invoa-muted)]">
              Ubah kata kunci pencarian atau filter tipe mitra.
            </p>
          </div>
        ) : (
          <div className="invoa-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] text-[11px] font-bold uppercase tracking-wider text-[var(--invoa-muted)]">
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Mitra</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3">Kontak</th>
                    <th className="px-4 py-3">Pembayaran</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--invoa-border)]">
                  {filtered.map((p) => {
                    const meta = ROLE_META[p.role];
                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors hover:bg-[var(--invoa-surface-alt)]/55 ${
                          !p.active ? "opacity-60" : ""
                        }`}
                      >
                        <td className="px-4 py-3.5 font-mono text-[11px] font-bold text-[var(--invoa-muted)]">
                          {p.code ?? "-"}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-[var(--invoa-text)]">{p.name}</div>
                          {(p.city || p.picName) && (
                            <div className="mt-0.5 text-[11px] text-[var(--invoa-muted)]">
                              {[p.city, p.picName ? `PIC: ${p.picName}` : ""].filter(Boolean).join(" • ")}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-[var(--invoa-text)]">
                            <Phone className="h-3 w-3 text-[var(--invoa-muted)]" />
                            <span>{p.phone || "-"}</span>
                          </div>
                          {p.email && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--invoa-muted)]">
                              <Mail className="h-3 w-3" />
                              <span>{p.email}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold">{p.paymentTerm ?? "Tunai"}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--invoa-muted)]">
                            {p.bankName ? `${p.bankName} ${p.bankAccountNo ?? ""}` : p.preferredMethod ?? "-"}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge tone={p.active ? "green" : "slate"}>{p.active ? "Aktif" : "Nonaktif"}</Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              className="invoa-btn invoa-btn-ghost min-h-[34px] px-2.5 text-xs"
                              onClick={() => openEdit(p)}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              className="invoa-btn invoa-btn-ghost min-h-[34px] px-2.5 text-xs"
                              onClick={() => togglePartnerActive(p.id)}
                            >
                              <Power className="h-3.5 w-3.5" /> {p.active ? "Nonaktif" : "Aktifkan"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--invoa-border)] px-4 py-2.5 text-[11px] text-[var(--invoa-muted)]">
              <span>Menampilkan {filtered.length} dari {partners.length} mitra</span>
              <span>Soft delete aktif — riwayat transaksi aman</span>
            </div>
          </div>
        )}
      </StateGate>

      {/* Detailed Tabbed Create / Edit Mitra Modal (INVOA Design) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Mitra · ${editing.name}` : "Buat Mitra Baru"}
        subtitle="Lengkapi informasi utama; bagian rekening, usaha, PIC, dan pembayaran bersifat opsional."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} noValidate className="space-y-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {formError}
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-12">
            {/* Section Navigation */}
            <nav className="flex gap-1.5 overflow-x-auto pb-1 md:col-span-4 md:flex-col md:overflow-visible md:border-r md:border-[var(--invoa-border)] md:pr-4">
              {FORM_TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? "bg-cobalt/12 text-cobalt dark:bg-cobalt/25 dark:text-white"
                        : "text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
                    }`}
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Icon className="h-4 w-4 shrink-0" />
                      {t.label}
                    </span>
                    {t.optional && (
                      <span className="hidden text-[10px] font-medium opacity-70 md:inline">Opsional</span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Tab Content */}
            <div className="min-h-[290px] space-y-3.5 md:col-span-8">
              {activeTab === "general" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Kode / No. Mitra</span>
                      <input
                        type="text"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="MTR-001"
                        className="invoa-input font-mono text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">No. Telepon Utama *</span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+62 812-xxxx-xxxx"
                        className="invoa-input"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Nama Mitra *</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Contoh: PT Maju Jaya / Kafe Senja"
                      className="invoa-input"
                    />
                  </label>

                  <div>
                    <span className="mb-1.5 block text-xs font-semibold">Tipe Mitra *</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(["customer", "supplier", "both"] as PartnerRole[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRole(r)}
                          className={`min-h-[40px] rounded-xl border px-2 text-xs font-bold transition ${
                            role === r
                              ? "border-cobalt bg-cobalt text-white"
                              : "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] hover:border-cobalt/50"
                          }`}
                        >
                          {r === "customer" ? "Pelanggan" : r === "supplier" ? "Pemasok" : "Keduanya"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Email</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="kontak@mitra.id"
                        className="invoa-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Kota</span>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Bogor / Jakarta"
                        className="invoa-input"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Alamat / Catatan Singkat</span>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Jl. Pajajaran No. 12 — jadwal kirim tiap Senin"
                      className="invoa-input"
                    />
                  </label>
                </>
              )}

              {activeTab === "bank" && (
                <>
                  <p className="text-xs text-[var(--invoa-muted)]">
                    Digunakan untuk memudahkan pencatatan transfer &amp; pelunasan dengan mitra ini.
                  </p>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Nama Bank / E-Wallet</span>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="BCA / Mandiri / BRI / BSI"
                      className="invoa-input"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Nomor Rekening</span>
                    <input
                      type="text"
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="1234567890"
                      className="invoa-input font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Atas Nama Pemilik Rekening</span>
                    <input
                      type="text"
                      value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      placeholder="Sesuai buku tabungan"
                      className="invoa-input"
                    />
                  </label>
                </>
              )}

              {activeTab === "company" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Bentuk Usaha</span>
                      <select
                        value={businessType}
                        onChange={(e) => setBusinessType(e.target.value as NonNullable<Partner["businessType"]>)}
                        className="invoa-input"
                      >
                        <option value="Perorangan">Perorangan</option>
                        <option value="UMKM">UMKM</option>
                        <option value="CV">CV</option>
                        <option value="PT">PT</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">NPWP / NIK</span>
                      <input
                        type="text"
                        value={taxId}
                        onChange={(e) => setTaxId(e.target.value)}
                        placeholder="Opsional untuk faktur"
                        className="invoa-input font-mono"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Alamat Penagihan (PDF Invoice)</span>
                    <textarea
                      rows={3}
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Alamat lengkap yang akan ditampilkan di dokumen PDF invoice"
                      className="invoa-input py-2.5"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Catatan Internal</span>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Contoh: pelanggan tetap grosir mingguan"
                      className="invoa-input"
                    />
                  </label>
                </>
              )}

              {activeTab === "contact" && (
                <>
                  <p className="text-xs text-[var(--invoa-muted)]">
                    Simpan kontak penanggung jawab (PIC) bagian keuangan atau pembelian mitra.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Nama PIC</span>
                      <input
                        type="text"
                        value={picName}
                        onChange={(e) => setPicName(e.target.value)}
                        placeholder="Contoh: Rina Sari"
                        className="invoa-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Jabatan</span>
                      <input
                        type="text"
                        value={picRole}
                        onChange={(e) => setPicRole(e.target.value)}
                        placeholder="Purchasing / Finance"
                        className="invoa-input"
                      />
                    </label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">No. WhatsApp PIC</span>
                      <input
                        type="tel"
                        value={picPhone}
                        onChange={(e) => setPicPhone(e.target.value)}
                        placeholder="+62 812-xxxx-xxxx"
                        className="invoa-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold">Email PIC</span>
                      <input
                        type="email"
                        value={picEmail}
                        onChange={(e) => setPicEmail(e.target.value)}
                        placeholder="finance@mitra.id"
                        className="invoa-input"
                      />
                    </label>
                  </div>
                </>
              )}

              {activeTab === "payment" && (
                <>
                  <p className="text-xs text-[var(--invoa-muted)]">
                    Atur preferensi bawaan untuk mempercepat pengisian jatuh tempo saat membuat invoice.
                  </p>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Termin Pembayaran</span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(["Tunai", "Net 7", "Net 14", "Net 30"] as const).map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setPaymentTerm(term)}
                          className={`min-h-[40px] rounded-xl border text-xs font-bold transition ${
                            paymentTerm === term
                              ? "border-cobalt bg-cobalt text-white"
                              : "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]"
                          }`}
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold">Metode Pembayaran Utama</span>
                    <select
                      value={preferredMethod}
                      onChange={(e) =>
                        setPreferredMethod(e.target.value as NonNullable<Partner["preferredMethod"]>)
                      }
                      className="invoa-input"
                    >
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS</option>
                      <option value="E-Wallet">E-Wallet</option>
                    </select>
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--invoa-border)] pt-4">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setModalOpen(false)}>
              Batalkan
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
