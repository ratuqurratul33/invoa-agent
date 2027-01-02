import { readAudit } from "../data/snapshot";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import type { AuditSource } from "../types/domain";
import { formatDateId } from "../utils/format";
import { Badge, FilterPills, Modal, PageHeader } from "../components/ui/Primitives";
import {
  evaluatePassword,
  PasswordStrengthMeter,
} from "../components/auth/PasswordStrengthMeter";

type SettingsTab = "profile" | "business" | "security" | "audit";

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; icon: typeof User }> = [
  { id: "profile", label: "Profil Saya", icon: User },
  { id: "business", label: "Usaha & Invoice", icon: Building2 },
  { id: "security", label: "Keamanan & Sandi", icon: Lock },
  { id: "audit", label: "Audit Log & Data", icon: ShieldCheck },
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function SettingsAuditPage() {
  const {
    activeEmail,
    profile,
    updateProfileTax,
    updateProfileDetails,
    changePassword,
    remote,
    auditLogs: initialLogs,
    resetDemo,
    notify,
  } = useApp();

  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");

  // 1. Personal Profile state
  const [ownerName, setOwnerName] = useState(profile.ownerName);
  const [ownerPhone, setOwnerPhone] = useState(profile.ownerPhone ?? "");

  // 2. Business Profile & Tax state
  const [bizName, setBizName] = useState(profile.name);
  const [bizPhone, setBizPhone] = useState(profile.businessPhone ?? "");
  const [city, setCity] = useState(profile.city ?? "");
  const [address, setAddress] = useState(profile.address ?? "");
  const [taxId, setTaxId] = useState(profile.taxId ?? "");
  const [invoicePrefix, setInvoicePrefix] = useState(profile.invoicePrefix ?? "INV");
  const [bankName, setBankName] = useState(profile.bankName ?? "");
  const [bankAccountNo, setBankAccountNo] = useState(profile.bankAccountNo ?? "");
  const [bankAccountHolder, setBankAccountHolder] = useState(profile.bankAccountHolder ?? "");
  const [taxEnabled, setTaxEnabled] = useState(profile.taxEnabled);
  const [taxPct, setTaxPct] = useState(String(profile.taxPct));

  // 3. Security / Change Password state
  const [currentPass, setCurrentPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState(false);

  // 5. Audit & Danger Zone state
  const [page, setPage] = useState(1);
  const [auditResult, setAuditResult] = useState<Awaited<ReturnType<typeof readAudit>>>();
  const [auditFailed, setAuditFailed] = useState(false);
  const api = remote?.api;
  const first = remote?.auditPage;
  useEffect(() => {
    setAuditResult(undefined);
    setAuditFailed(false);
    if (!api || page === 1) return;
    const controller = new AbortController();
    readAudit(api, controller.signal, page).then(
      data => { if (!controller.signal.aborted) setAuditResult(data); },
      () => { if (!controller.signal.aborted) setAuditFailed(true); },
    );
    return () => controller.abort();
  }, [api, page, first]);
  const current = page === 1 ? first : auditResult?.page === page ? auditResult : undefined;
  const auditLogs = remote ? current?.items ?? [] : initialLogs;
  const [auditSearch, setAuditSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "SYSTEM" | AuditSource>("ALL");
  const [dangerOpen, setDangerOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");

  useEffect(() => {
    setOwnerName(profile.ownerName);
    setOwnerPhone(profile.ownerPhone ?? "");
    setBizName(profile.name);
    setBizPhone(profile.businessPhone ?? "");
    setCity(profile.city ?? "");
    setAddress(profile.address ?? "");
    setTaxId(profile.taxId ?? "");
    setInvoicePrefix(profile.invoicePrefix ?? "INV");
    setBankName(profile.bankName ?? "");
    setBankAccountNo(profile.bankAccountNo ?? "");
    setBankAccountHolder(profile.bankAccountHolder ?? "");
    setTaxEnabled(profile.taxEnabled);
    setTaxPct(String(profile.taxPct));
  }, [profile]);

  const pwEval = evaluatePassword(newPass, activeEmail ?? undefined);
  const confirmMatches = confirmPass.length > 0 && confirmPass === newPass;
  const confirmMismatch = confirmPass.length > 0 && confirmPass !== newPass;

  const filteredLogs = auditLogs.filter((log) => {
    const matchSource = sourceFilter === "ALL" || log.source === sourceFilter;
    const q = auditSearch.trim().toLowerCase();
    const matchText =
      !q ||
      log.action.toLowerCase().includes(q) ||
      log.detail.toLowerCase().includes(q) ||
      log.actor.toLowerCase().includes(q);
    return matchSource && matchText;
  });

  function handleSavePersonal(e: React.FormEvent) {
    e.preventDefault();
    if (remote || !ownerName.trim()) return;
    updateProfileDetails({
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim() || undefined,
    });
  }

  function handleSaveBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!bizName.trim()) return;
    if (remote) {
      void remote.saveBusiness({
        name: bizName.trim(), business_phone: bizPhone.trim(), address: address.trim(),
        invoice_prefix: invoicePrefix.trim().toUpperCase() || "INV",
        tax_enabled: taxEnabled, tax_pct: Number(taxPct),
      });
      return;
    }
    updateProfileDetails({
      name: bizName.trim(),
      businessPhone: bizPhone.trim() || undefined,
      city: city.trim() || undefined,
      address: address.trim() || undefined,
      taxId: taxId.trim() || undefined,
      invoicePrefix: invoicePrefix.trim().toUpperCase() || "INV",
      bankName: bankName.trim() || undefined,
      bankAccountNo: bankAccountNo.trim() || undefined,
      bankAccountHolder: bankAccountHolder.trim() || undefined,
    });
    updateProfileTax(taxEnabled, Number(taxPct) || 0);
  }

  function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwSuccess(false);
    if (!currentPass) {
      setPwError("Masukkan kata sandi saat ini.");
      return;
    }
    if (!pwEval.isStrong) {
      setPwError("Kata sandi baru belum memenuhi seluruh 6 kriteria keamanan.");
      return;
    }
    if (confirmPass !== newPass) {
      setPwError("Konfirmasi kata sandi baru belum cocok.");
      return;
    }
    const res = changePassword(currentPass, newPass);
    if (!res.ok) {
      setPwError(res.error ?? "Gagal memperbarui kata sandi.");
      return;
    }
    setCurrentPass("");
    setNewPass("");
    setConfirmPass("");
    setPwSuccess(true);
  }

  function exportAuditCsv() {
    const header = "Tanggal,Aktor,Sumber,Aksi,Keterangan\n";
    const cell = (s: string) => {
      const plain = s.replace(/[\r\n\t\0]/g, " ");
      const guard = /^[\s\u200b]*[=+@＝＋－＠-]/.test(plain) ? "'" : "";
      return '"' + guard + plain.replace(/"/g, '""') + '"';
    };
    const rows = filteredLogs
      .map(
        (l) =>
          [l.createdAt.slice(0,10),l.actor,l.source,l.action,l.detail].map(cell).join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-log-${profile.name.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "CSV Audit diunduh", `${filteredLogs.length} catatan berhasil diekspor.`);
  }

  function handleConfirmReset() {
    if (confirmName.trim() !== profile.name.trim()) return;
    resetDemo();
    setConfirmName("");
    setDangerOpen(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Pengaturan"
        title="Pengaturan Akun & Usaha"
        description="Kelola profil pribadi, identitas usaha untuk PDF invoice, keamanan kata sandi, dan jejak audit."
      />

      {/* Horizontal Tab Bar */}
      <nav
        aria-label="Tab pengaturan"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-[var(--invoa-border)]"
      >
        {SETTINGS_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={`group relative flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3 text-xs font-bold transition-colors ${
                active
                  ? "text-cobalt dark:text-skyGlow"
                  : "text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
              <span
                className={`absolute inset-x-0 bottom-0 h-0.5 rounded-full transition-all duration-200 ${
                  active
                    ? "bg-cobalt dark:bg-skyGlow opacity-100"
                    : "bg-transparent opacity-0 group-hover:bg-[var(--invoa-border)] group-hover:opacity-100"
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* Active Tab Content — full width */}
      <div className="w-full space-y-5">
          {/* 1. PROFIL SAYA */}
          {activeTab === "profile" && (
            <section className="invoa-card p-6">
              <div className="mb-5 flex flex-wrap items-center gap-4 border-b border-[var(--invoa-border)] pb-5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cobalt to-skyGlow text-xl font-extrabold text-white shadow-glow">
                  {getInitials(profile.ownerName)}
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold">{profile.ownerName}</h2>
                  <p className="text-xs text-[var(--invoa-muted)]">
                    Pemilik usaha <strong className="text-[var(--invoa-text)]">{profile.name}</strong>
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Badge tone="green">Email Terverifikasi</Badge>
                    <Badge tone="slate">ID: {profile.id}</Badge>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSavePersonal} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Nama Lengkap *</span>
                    <input
                      type="text"
                      required
                      disabled={!!remote} value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="invoa-input"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">No. WhatsApp / Telepon</span>
                    <input
                      type="tel"
                      disabled={!!remote} value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                      placeholder="+62 812-xxxx-xxxx"
                      className="invoa-input"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                    <span>Email Akun</span>
                    <span className="text-[10.5px] font-medium text-[var(--invoa-muted)]">
                      Perubahan email memerlukan verifikasi ulang
                    </span>
                  </span>
                  <input
                    type="email"
                    disabled
                    value={activeEmail ?? "-"}
                    className="invoa-input cursor-not-allowed opacity-70"
                  />
                </label>

                <div className="flex justify-end border-t border-[var(--invoa-border)] pt-4">
                  <button disabled={!!remote} type="submit" className="invoa-btn invoa-btn-primary">
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* 2. USAHA & INVOICE */}
          {activeTab === "business" && (
            <form onSubmit={handleSaveBusiness} className="space-y-5">
              <section className="invoa-card p-6">
                <h2 className="text-base font-extrabold">Identitas Usaha (Header PDF Invoice)</h2>
                <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">
                  Informasi ini tampil di sidebar aplikasi serta dokumen PDF Invoice &amp; Kwitansi.
                </p>

                <div className="mt-4 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">Nama Usaha *</span>
                      <input
                        type="text"
                        required
                        value={bizName}
                        onChange={(e) => setBizName(e.target.value)}
                        className="invoa-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">No. Telepon Usaha</span>
                      <input
                        type="tel"
                        value={bizPhone}
                        onChange={(e) => setBizPhone(e.target.value)}
                        placeholder="+62 812-xxxx-xxxx"
                        className="invoa-input"
                      />
                    </label>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">Kota</span>
                      <input
                        type="text"
                        disabled={!!remote} value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Bogor"
                        className="invoa-input"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">NPWP / NIK (Opsional)</span>
                      <input
                        type="text"
                        disabled={!!remote} value={taxId}
                        onChange={(e) => setTaxId(e.target.value)}
                        placeholder="00.000.000.0-000.000"
                        className="invoa-input font-mono text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">Prefix Nomor Invoice</span>
                      <input
                        type="text"
                        maxLength={8}
                        value={invoicePrefix}
                        onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                        placeholder="INV"
                        className="invoa-input font-mono uppercase"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Alamat Usaha</span>
                    <textarea
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Jl. Contoh No. 12, Kecamatan, Kode Pos"
                      className="invoa-input py-2.5"
                    />
                  </label>
                </div>
              </section>

              <section className="invoa-card p-6">
                <h2 className="text-base font-extrabold">Rekening Pembayaran Default &amp; Pajak</h2>
                <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">
                  Rekening tujuan transfer dan aturan pajak opsional setelah diskon.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Nama Bank / E-Wallet</span>
                    <input
                      type="text"
                      disabled={!!remote} value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="BCA / Mandiri / BRI"
                      className="invoa-input"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Nomor Rekening</span>
                    <input
                      type="text"
                      disabled={!!remote} value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="1234567890"
                      className="invoa-input font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Atas Nama</span>
                    <input
                      type="text"
                      disabled={!!remote} value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      placeholder={bizName || "Nama pemilik rekening"}
                      className="invoa-input"
                    />
                  </label>
                </div>

                <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={taxEnabled}
                      onChange={(e) => setTaxEnabled(e.target.checked)}
                      className="h-4 w-4 accent-cobalt"
                    />
                    Aktifkan Pajak Opsional Secara Default (dihitung setelah diskon)
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <span>Tarif (%)</span>
                    <input
                      type="number"
                      min={0}
                      required step="0.01" max={100}
                      value={taxPct}
                      onChange={(e) => setTaxPct(e.target.value)}
                      className="invoa-input w-20 text-center tabular-nums"
                    />
                  </label>
                </div>

                <div className="mt-5 flex justify-end">
                  {remote && <span className="mr-3 text-xs">Kolom nonaktif belum tersedia di server.</span>}
                  <button disabled={remote?.busy} type="submit" className="invoa-btn invoa-btn-primary">
                    Simpan Profil Usaha
                  </button>
                </div>
              </section>
            </form>
          )}

          {/* 3. KEAMANAN & KATA SANDI */}
          {activeTab === "security" && (
            <div className="space-y-5">
              <section className="invoa-card p-6">
                <h2 className="text-base font-extrabold">Ganti Kata Sandi</h2>
                <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">
                  Gunakan kombinasi minimal 8 karakter dengan huruf besar, huruf kecil, angka, dan
                  karakter khusus.
                </p>

                {pwError && (
                  <div
                    className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
                    role="alert"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{pwError}</span>
                  </div>
                )}

                {pwSuccess && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Kata sandi berhasil diperbarui dan langsung aktif untuk login berikutnya.</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} noValidate className="mt-4 space-y-4">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold">Kata Sandi Saat Ini *</span>
                    <div className="relative">
                      <input
                        type={showCurrent ? "text" : "password"}
                        value={currentPass}
                        onChange={(e) => {
                          setCurrentPass(e.target.value);
                          setPwError("");
                          setPwSuccess(false);
                        }}
                        placeholder="Masukkan kata sandi lama"
                        autoComplete="current-password"
                        className="invoa-input pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrent((v) => !v)}
                        aria-label={showCurrent ? "Sembunyikan sandi lama" : "Tampilkan sandi lama"}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
                      >
                        {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>

                  <div>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold">Kata Sandi Baru *</span>
                      <div className="relative">
                        <input
                          type={showNew ? "text" : "password"}
                          value={newPass}
                          onChange={(e) => {
                            setNewPass(e.target.value);
                            setPwError("");
                            setPwSuccess(false);
                          }}
                          placeholder="Contoh: AmanKopi#2026"
                          autoComplete="new-password"
                          className="invoa-input pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNew((v) => !v)}
                          aria-label={showNew ? "Sembunyikan sandi baru" : "Tampilkan sandi baru"}
                          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
                        >
                          {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>
                    <PasswordStrengthMeter
                      variant="surface"
                      password={newPass}
                      email={activeEmail ?? undefined}
                    />
                  </div>

                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                      <span>Konfirmasi Kata Sandi Baru *</span>
                      {confirmMatches && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Cocok
                        </span>
                      )}
                      {confirmMismatch && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-rose-500 dark:text-rose-300">
                          <AlertCircle className="h-3.5 w-3.5" /> Belum cocok
                        </span>
                      )}
                    </span>
                    <div className="relative">
                      <input
                        type={showConfirm ? "text" : "password"}
                        value={confirmPass}
                        onChange={(e) => {
                          setConfirmPass(e.target.value);
                          setPwError("");
                        }}
                        placeholder="Ketik ulang kata sandi baru"
                        autoComplete="new-password"
                        className="invoa-input pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? "Sembunyikan konfirmasi" : "Tampilkan konfirmasi"}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--invoa-muted)] hover:text-[var(--invoa-text)]"
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>

                  <div className="flex justify-end border-t border-[var(--invoa-border)] pt-4">
                    <button type="submit" className="invoa-btn invoa-btn-primary">
                      Perbarui Kata Sandi
                    </button>
                  </div>
                </form>
              </section>

              <section className="invoa-card p-6">
                <h2 className="text-base font-extrabold">Sesi Login Aktif</h2>
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/60 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      <Smartphone className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-bold">Perangkat Browser Ini</p>
                      <p className="text-[11px] text-[var(--invoa-muted)]">
                        {activeEmail ?? "Sesi lokal"} • Aktif sekarang
                      </p>
                    </div>
                  </div>
                  <Badge tone="green">Aktif</Badge>
                </div>
              </section>
            </div>
          )}

          {/* 4. AUDIT LOG & ZONA BERBAHAYA */}
          {activeTab === "audit" && (
            <div className="space-y-5">
              <section className="invoa-card p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-extrabold">
                      <ShieldCheck className="h-5 w-5 text-cobalt dark:text-skyGlow" />
                      Audit Log (Read-Only)
                    </h2>
                    <p className="text-[11px] text-[var(--invoa-muted)]">
                      Riwayat aktivitas bersifat permanen (append-only) dan tidak dapat diubah.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="invoa-btn invoa-btn-secondary min-h-[38px] px-3 text-xs"
                    onClick={exportAuditCsv}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh CSV Audit
                  </button>
                </div>

                {/* Search & Rounded Pill Source Filter */}
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative w-full lg:max-w-md">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--invoa-muted)]" />
                    <input
                      type="search"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Cari aktivitas atau nama aktor..."
                      className="invoa-input bg-[var(--invoa-surface)] pl-11 pr-4 text-xs"
                    />
                  </div>
                  <FilterPills
                    ariaLabel="Filter sumber audit log"
                    value={sourceFilter}
                    onChange={setSourceFilter}
                    items={(["ALL", "MANUAL", "CSV", "OCR", "AI", "SYSTEM"] as const).map((src) => ({
                      id: src,
                      label: src === "ALL" ? "Semua" : src,
                      count:
                        src === "ALL"
                          ? auditLogs.length
                          : auditLogs.filter((l) => l.source === src).length,
                    }))}
                  />
                </div>

                {remote && (
                  <div className="flex items-center justify-between gap-2 py-2 text-xs">
                    <button type="button" disabled={page <= 1} onClick={() => setPage(page-1)}>Sebelumnya</button>
                    <span>Halaman {page} / {Math.max(1,current?.totalPages ?? first?.totalPages ?? 1)} · Filter dan CSV untuk halaman ini</span>
                    <button type="button" disabled={!current || page >= current.totalPages} onClick={() => setPage(page+1)}>Berikutnya</button>
                  </div>
                )}
                <div className="max-h-[420px] divide-y divide-[var(--invoa-border)] overflow-y-auto text-xs">
                  {filteredLogs.length === 0 ? (
                    <p className="py-8 text-center text-[var(--invoa-muted)]">
                      {auditFailed ? "Audit gagal dimuat. Kembali ke halaman sebelumnya." : remote && !current ? "Memuat audit…" : "Tidak ada catatan audit yang cocok dengan filter."}
                    </p>
                  ) : (
                    filteredLogs.map((log) => (
                      <div key={log.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge
                              tone={
                                log.source === "AI"
                                  ? "cobalt"
                                  : log.source === "OCR"
                                    ? "sky"
                                    : log.source === "CSV"
                                      ? "gold"
                                      : "slate"
                              }
                            >
                              {log.source}
                            </Badge>
                            <span className="font-bold text-[var(--invoa-text)]">{log.action}</span>
                            <span className="text-[11px] text-[var(--invoa-muted)]">• {log.actor}</span>
                          </div>
                          <span className="text-[11px] text-[var(--invoa-muted)]">
                            {formatDateId(log.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-[var(--invoa-muted)]">{log.detail}</p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Isolated Danger Zone */}
              <section className="rounded-2xl border border-rose-500/35 bg-rose-500/[0.04] p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
                    <div>
                      <h3 className="text-sm font-extrabold text-rose-600 dark:text-rose-400">
                        Zona Berbahaya — Kosongkan Data Usaha
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--invoa-muted)]">
                        Menghapus seluruh invoice, mitra, bahan, menu, dan riwayat kas di ruang kerja{" "}
                        <strong>{profile.name}</strong>. Akun login Anda tetap aman.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmName("");
                      setDangerOpen(true);
                    }}
                    className="invoa-btn shrink-0 bg-rose-600 text-white hover:bg-rose-700"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Kosongkan Data
                  </button>
                </div>
              </section>
            </div>
          )}
      </div>

      {/* High-friction Confirmation Modal for Danger Zone */}
      <Modal
        open={dangerOpen}
        onClose={() => setDangerOpen(false)}
        title="Konfirmasi Pengosongan Data"
        subtitle="Tindakan ini tidak dapat dibatalkan."
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[var(--invoa-muted)]">
            Untuk memastikan ini bukan salah klik, ketik persis nama usaha{" "}
            <strong className="text-[var(--invoa-text)]">{profile.name}</strong> di bawah ini:
          </p>
          <input
            type="text"
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            placeholder={profile.name}
            className="invoa-input"
          />
          <div className="flex justify-end gap-2">
            <button type="button" className="invoa-btn invoa-btn-secondary" onClick={() => setDangerOpen(false)}>
              Batalkan
            </button>
            <button
              type="button"
              disabled={confirmName.trim() !== profile.name.trim()}
              onClick={handleConfirmReset}
              className="invoa-btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-45"
            >
              Ya, Kosongkan Permanen
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
