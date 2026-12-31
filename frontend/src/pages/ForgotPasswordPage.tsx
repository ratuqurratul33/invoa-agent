import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RotateCcw,
} from "lucide-react";
import { AuthSplitLayout } from "../components/auth/AuthSplitLayout";
import {
  evaluatePassword,
  PasswordStrengthMeter,
} from "../components/auth/PasswordStrengthMeter";
import { useApp } from "../data/demoStore";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Step = "request" | "verify" | "reset" | "done";

export function ForgotPasswordPage() {
  const { resetAccountPassword } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [countdown, setCountdown] = useState(0);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pwEval = evaluatePassword(newPassword, email);
  const confirmMatches = confirmPassword.length > 0 && confirmPassword === newPassword;
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [countdown]);

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!EMAIL_REGEX.test(email.trim())) {
      setError("Masukkan format email yang valid (contoh: nama@usaha.id).");
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 450));
    setBusy(false);
    setCountdown(60);
    setStep("verify");
    window.setTimeout(() => otpRefs.current[0]?.focus(), 100);
  }

  function handleOtpChange(idx: number, val: string) {
    const clean = val.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[idx] = clean;
    setOtp(next);
    setError("");
    if (clean && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    pasted.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setOtp(next);
    otpRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const code = otp.join("");
    if (code.length !== 6) {
      setError("Masukkan lengkap 6 digit kode verifikasi yang dikirim ke email Anda.");
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 400));
    setBusy(false);
    setStep("reset");
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!pwEval.isStrong) {
      setError(
        "Kata sandi baru belum kuat. Pastikan seluruh 6 kriteria (huruf besar, huruf kecil, angka, simbol, min. 8 karakter, tanpa spasi/pola umum) terpenuhi."
      );
      return;
    }
    if (confirmPassword !== newPassword) {
      setError("Konfirmasi kata sandi baru belum cocok.");
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 400));
    resetAccountPassword(email, newPassword);
    setBusy(false);
    setStep("done");
  }

  async function handleResend() {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    setError("");
    setCountdown(60);
    otpRefs.current[0]?.focus();
  }

  const stepIndex = step === "request" ? 1 : step === "verify" ? 2 : 3;

  return (
    <AuthSplitLayout
      wide
      backTo="/login"
      backLabel="Kembali ke halaman masuk"
      panelBadge="PEMULIHAN AKUN"
      panelTitle={
        step === "done"
          ? "Sandi baru siap digunakan!"
          : "Pulihkan akses akun dengan aman."
      }
      panelDesc="Verifikasi 6 digit kode OTP lalu buat kombinasi kata sandi kuat baru agar catatan kas dan invoice tetap terlindungi."
      mascotSrc={
        step === "done"
          ? "/assets/voa-mascot/voa-cream-03-celebration.png"
          : "/assets/voa-mascot/voa-cream-02-invoice.png"
      }
    >
      {/* Stepper Indicator */}
      {step !== "done" && (
        <div className="mb-6 flex items-center gap-2 text-[11px] font-bold">
          {[
            { n: 1, label: "Email" },
            { n: 2, label: "Verifikasi Kode" },
            { n: 3, label: "Sandi Baru" },
          ].map((item, idx) => {
            const active = stepIndex === item.n;
            const completed = stepIndex > item.n;
            return (
              <div key={item.n} className="flex flex-1 items-center gap-2">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] transition-colors ${
                    completed
                      ? "bg-emerald-500 text-white"
                      : active
                        ? "bg-[#2B46F5] text-white"
                        : "bg-white/10 text-slate-400"
                  }`}
                >
                  {completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : item.n}
                </span>
                <span
                  className={`whitespace-nowrap ${
                    active || completed ? "text-white" : "text-slate-400"
                  }`}
                >
                  {item.label}
                </span>
                {idx < 2 && <span className="h-px flex-1 bg-white/15" />}
              </div>
            );
          })}
        </div>
      )}

      {/* STEP 1: Request Email */}
      {step === "request" && (
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Lupa Kata Sandi?
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Masukkan email akun Anda. Kami akan mengirimkan 6 digit kode verifikasi untuk mengatur
            ulang kata sandi secara aman.
          </p>

          {error && (
            <div
              className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleRequestOtp} noValidate className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Mail className="h-3.5 w-3.5 text-skyGlow" /> Email Terdaftar
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                placeholder="nama@usaha.id"
                autoComplete="email"
                className="invoa-input border-white/15 bg-white/5 text-white placeholder:text-slate-400"
              />
            </label>

            <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
              {busy ? "Mengirim kode..." : "Kirim Kode Verifikasi"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Ingat kata sandi?{" "}
            <Link to="/login" className="font-bold text-skyGlow hover:underline">
              Kembali masuk
            </Link>
          </p>
        </div>
      )}

      {/* STEP 2: Verify 6-digit OTP */}
      {step === "verify" && (
        <div>
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#2B46F5]/20 text-skyGlow">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            Masukkan Kode Verifikasi
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Jika <strong className="text-white">{email.trim()}</strong> terdaftar, kami telah
            mengirim 6 digit kode ke kotak masuk atau folder spam Anda.
          </p>

          {error && (
            <div
              className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-5">
            <div className="grid grid-cols-6 gap-2 sm:gap-3" onPaste={handleOtpPaste}>
              {otp.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    otpRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  aria-label={`Digit ${idx + 1}`}
                  onChange={(e) => handleOtpChange(idx, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !otp[idx] && idx > 0) {
                      otpRefs.current[idx - 1]?.focus();
                    }
                  }}
                  className="h-14 w-full rounded-xl border border-white/20 bg-white/5 text-center text-xl font-extrabold tabular-nums text-white outline-none transition focus:border-[#2B46F5] focus:ring-2 focus:ring-[#2B46F5]/30"
                />
              ))}
            </div>

            <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
              {busy ? "Memverifikasi kode..." : "Verifikasi & Lanjut"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <button
              type="button"
              onClick={() => {
                setStep("request");
                setError("");
              }}
              className="font-semibold text-slate-300 transition hover:text-white"
            >
              ← Ubah email
            </button>
            <button
              type="button"
              disabled={countdown > 0}
              onClick={handleResend}
              className={`inline-flex items-center gap-1.5 font-bold transition ${
                countdown > 0
                  ? "cursor-not-allowed text-slate-500"
                  : "text-skyGlow hover:text-white"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {countdown > 0 ? `Kirim ulang dalam ${countdown} dtk` : "Kirim ulang kode"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Create New Strong Password */}
      {step === "reset" && (
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Buat Kata Sandi Baru
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Gunakan kata sandi yang unik dan belum pernah dipakai sebelumnya untuk{" "}
            <strong className="text-white">{email.trim()}</strong>.
          </p>

          {error && (
            <div
              className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleResetPassword} noValidate className="mt-5 space-y-4">
            <div>
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Lock className="h-3.5 w-3.5 text-skyGlow" /> Kata Sandi Baru
                </span>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setError("");
                    }}
                    placeholder="Contoh: MajuTerus@2026"
                    autoComplete="new-password"
                    className="invoa-input border-white/15 bg-white/5 pr-11 text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? "Sembunyikan sandi" : "Tampilkan sandi"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-300 hover:text-white"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <PasswordStrengthMeter password={newPassword} email={email} />
            </div>

            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-skyGlow" /> Konfirmasi Kata Sandi Baru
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
                    setError("");
                  }}
                  placeholder="Ketik ulang kata sandi baru"
                  autoComplete="new-password"
                  className={`invoa-input bg-white/5 pr-11 text-white placeholder:text-slate-400 ${
                    confirmMismatch
                      ? "border-rose-400/70"
                      : confirmMatches
                        ? "border-emerald-400/60"
                        : "border-white/15"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? "Sembunyikan konfirmasi" : "Tampilkan konfirmasi"}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-300 hover:text-white"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
              {busy ? "Menyimpan kata sandi..." : "Simpan Kata Sandi Baru"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* STEP 4: Success */}
      {step === "done" && (
        <div className="flex h-full flex-col justify-center py-6 text-center md:text-left">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 md:mx-0">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
            Kata Sandi Berhasil Diperbarui!
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Akun <strong className="text-white">{email.trim()}</strong> sekarang dilindungi dengan
            kombinasi kata sandi baru berstandar kuat ({pwEval.label}, 6/6 kriteria). Demi keamanan,
            sesi lama di perangkat lain akan diminta masuk ulang.
          </p>

          <button
            type="button"
            onClick={() => navigate("/login")}
            className="invoa-btn invoa-btn-primary mt-6 w-full"
          >
            Masuk dengan Sandi Baru
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </AuthSplitLayout>
  );
}
