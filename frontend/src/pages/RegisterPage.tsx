import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { AuthSplitLayout } from "../components/auth/AuthSplitLayout";
import {
  evaluatePassword,
  PasswordStrengthMeter,
} from "../components/auth/PasswordStrengthMeter";
import { useApp } from "../data/demoStore";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface FieldErrors {
  fullName?: string;
  businessName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  agreed?: string;
}

export function RegisterPage() {
  const { registerAccount } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  const pwEval = evaluatePassword(password, email);
  const confirmMatches = confirmPassword.length > 0 && confirmPassword === password;
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== password;

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (fullName.trim().length < 2) {
      next.fullName = "Nama lengkap minimal 2 karakter.";
    }
    if (businessName.trim().length < 2) {
      next.businessName = "Nama usaha minimal 2 karakter.";
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      next.email = "Masukkan format email yang valid (contoh: nama@usaha.id).";
    }
    if (!pwEval.isStrong) {
      next.password =
        "Kata sandi belum memenuhi seluruh 6 kriteria keamanan (huruf besar, kecil, angka, simbol, min. 8 karakter, tanpa spasi/pola umum).";
    }
    if (!confirmPassword) {
      next.confirmPassword = "Ulangi kata sandi untuk konfirmasi.";
    } else if (confirmPassword !== password) {
      next.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
    }
    if (!agreed) {
      next.agreed = "Setujui Syarat Layanan & Kebijakan Privasi untuk melanjutkan.";
    }
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setBusy(true);
    await new Promise((r) => setTimeout(r, 400));
    const res = registerAccount({
      fullName,
      businessName,
      email,
      password,
    });
    setBusy(false);
    if (!res.ok) {
      setErrors({ email: res.error ?? "Gagal mendaftarkan akun." });
      return;
    }
    setSuccess(true);
  }

  if (success) {
    return (
      <AuthSplitLayout
        backTo="/login"
        backLabel="Ke halaman masuk"
        panelBadge="PENDAFTARAN BERHASIL"
        panelTitle="Selamat datang di INVOA!"
        panelDesc="Ruang kerja usahamu siap digunakan. Masuk sekarang untuk mulai membuat invoice pertama bersama VOA."
        mascotSrc="/assets/voa-mascot/voa-cream-03-celebration.png"
        mascotAlt="VOA merayakan akun baru"
      >
        <div className="flex h-full flex-col justify-center py-4 text-center md:text-left">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 md:mx-0">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
            Akun berhasil dibuat!
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Tautan verifikasi dikirim ke{" "}
            <strong className="text-white">{email.trim()}</strong> untuk profil usaha{" "}
            <strong className="text-white">{businessName.trim()}</strong>. Setelah verifikasi,
            silakan masuk untuk mulai mengelola transaksi.
          </p>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-left text-xs text-slate-300">
            <p className="font-bold text-white">Ringkasan Profil Akun</p>
            <dl className="mt-2 space-y-1.5">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Nama Pemilik</dt>
                <dd className="font-semibold text-white">{fullName.trim()}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Nama Usaha</dt>
                <dd className="font-semibold text-white">{businessName.trim()}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Status Sandi</dt>
                <dd className="font-semibold text-emerald-300">{pwEval.label} (6/6 kriteria)</dd>
              </div>
            </dl>
          </div>

          <button
            type="button"
            onClick={() => navigate("/login")}
            className="invoa-btn invoa-btn-primary mt-6 w-full"
          >
            Lanjut ke Halaman Masuk
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </AuthSplitLayout>
    );
  }

  return (
    <AuthSplitLayout
      wide
      backTo="/"
      backLabel="Kembali ke beranda"
      panelBadge="MULAI GRATIS"
      panelTitle="Buat akun usahamu dalam 1 menit."
      panelDesc="Lengkapi data diri dan gunakan kombinasi kata sandi kuat untuk menjaga keamanan catatan kas & tagihan."
    >
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">
          Daftar Akun INVOA
        </h1>
        <p className="mt-1 text-xs text-slate-300">
          Sudah punya akun?{" "}
          <Link to="/login" className="font-bold text-skyGlow hover:underline">
            Masuk di sini
          </Link>
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
          {/* Nama & Nama Usaha */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <User className="h-3.5 w-3.5 text-skyGlow" /> Nama Lengkap
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (errors.fullName) setErrors((p) => ({ ...p, fullName: undefined }));
                }}
                placeholder="Salma Oktavia"
                className={`invoa-input bg-white/5 text-white placeholder:text-slate-400 ${
                  errors.fullName ? "border-rose-400/70" : "border-white/15"
                }`}
              />
              {errors.fullName && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
                  <AlertCircle className="h-3 w-3 shrink-0" /> {errors.fullName}
                </p>
              )}
            </label>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Building2 className="h-3.5 w-3.5 text-skyGlow" /> Nama Usaha
              </span>
              <input
                type="text"
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  if (errors.businessName)
                    setErrors((p) => ({ ...p, businessName: undefined }));
                }}
                placeholder="Kedai Kopi Nusantara"
                className={`invoa-input bg-white/5 text-white placeholder:text-slate-400 ${
                  errors.businessName ? "border-rose-400/70" : "border-white/15"
                }`}
              />
              {errors.businessName && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
                  <AlertCircle className="h-3 w-3 shrink-0" /> {errors.businessName}
                </p>
              )}
            </label>
          </div>

          {/* Email */}
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Mail className="h-3.5 w-3.5 text-skyGlow" /> Email Usaha
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="nama@usaha.id"
              autoComplete="email"
              className={`invoa-input bg-white/5 text-white placeholder:text-slate-400 ${
                errors.email ? "border-rose-400/70" : "border-white/15"
              }`}
            />
            {errors.email && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
                <AlertCircle className="h-3 w-3 shrink-0" /> {errors.email}
              </p>
            )}
          </label>

          {/* Kata Sandi + Strength Meter */}
          <div>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Lock className="h-3.5 w-3.5 text-skyGlow" /> Kata Sandi Kuat
              </span>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
                  }}
                  placeholder="Contoh: KopiPagi#2026"
                  autoComplete="new-password"
                  className={`invoa-input bg-white/5 pr-11 text-white placeholder:text-slate-400 ${
                    errors.password ? "border-rose-400/70" : "border-white/15"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-300 transition hover:text-white"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <PasswordStrengthMeter password={password} email={email} />

            {errors.password && (
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-rose-300" role="alert">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {errors.password}
              </p>
            )}
          </div>

          {/* Konfirmasi Kata Sandi */}
          <label className="block">
            <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-skyGlow" /> Konfirmasi Kata Sandi
              </span>
              {confirmMatches && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Cocok
                </span>
              )}
              {confirmMismatch && (
                <span className="inline-flex items-center gap-1 text-[11px] text-rose-300">
                  <AlertCircle className="h-3.5 w-3.5" /> Belum cocok
                </span>
              )}
            </span>
            <div className="relative">
              <input
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errors.confirmPassword)
                    setErrors((p) => ({ ...p, confirmPassword: undefined }));
                }}
                placeholder="Ketik ulang kata sandi"
                autoComplete="new-password"
                className={`invoa-input bg-white/5 pr-11 text-white placeholder:text-slate-400 ${
                  confirmMismatch || errors.confirmPassword
                    ? "border-rose-400/70"
                    : confirmMatches
                      ? "border-emerald-400/60"
                      : "border-white/15"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={
                  showConfirm ? "Sembunyikan konfirmasi sandi" : "Tampilkan konfirmasi sandi"
                }
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-300 transition hover:text-white"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
                <AlertCircle className="h-3 w-3 shrink-0" /> {errors.confirmPassword}
              </p>
            )}
          </label>

          {/* Persetujuan Syarat */}
          <div>
            <label className="flex cursor-pointer items-start gap-2.5 text-[11.5px] text-slate-300">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  if (errors.agreed) setErrors((p) => ({ ...p, agreed: undefined }));
                }}
                className="mt-0.5 h-4 w-4 rounded border-white/25 bg-white/10 accent-[#2B46F5]"
              />
              <span className="leading-relaxed">
                Saya menyetujui{" "}
                <span className="font-semibold text-white">Syarat Layanan</span> dan{" "}
                <span className="font-semibold text-white">Kebijakan Privasi</span> INVOA AGENT.
              </span>
            </label>
            {errors.agreed && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
                <AlertCircle className="h-3 w-3 shrink-0" /> {errors.agreed}
              </p>
            )}
          </div>

          <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
            {busy ? "Membuat akun..." : "Daftar Sekarang"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
