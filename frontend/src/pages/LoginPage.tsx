import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useApp } from "../data/demoStore";
import { AuthSplitLayout } from "../components/auth/AuthSplitLayout";

export function LoginPage() {
  const { signIn } = useApp();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Masukkan email dan kata sandi akun Anda.");
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 320));
    const res = signIn(email, password, remember);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Email atau kata sandi tidak sesuai.");
      return;
    }
    navigate("/app/dashboard");
  }

  return (
    <AuthSplitLayout
      backTo="/"
      backLabel="Kembali ke beranda"
      panelBadge="INVOA AGENT · VOA AI"
      panelTitle="Usahamu, lebih rapi bersama VOA."
      panelDesc="Masuk untuk mengelola invoice, kas, stok bahan, dan HPP dalam satu ruang kerja aman."
    >
      <div className="flex h-full flex-col justify-center">
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Masuk ke INVOA</h1>
        <p className="mt-1 text-xs text-slate-300">
          Belum punya akun?{" "}
          <Link to="/register" className="font-bold text-skyGlow hover:underline">
            Daftar sekarang
          </Link>
        </p>

        {error && (
          <div
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200"
            role="alert"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">Gagal Masuk</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Mail className="h-3.5 w-3.5 text-skyGlow" /> Email Akun
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
              className="invoa-input border-white/15 bg-white/5 text-white placeholder:text-slate-400"
              placeholder="nama@usaha.id"
              autoComplete="email"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Lock className="h-3.5 w-3.5 text-skyGlow" /> Kata Sandi
            </span>
            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                className="invoa-input border-white/15 bg-white/5 pr-11 text-white placeholder:text-slate-400"
                placeholder="Masukkan kata sandi akun"
                autoComplete="current-password"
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

          <div className="flex items-center justify-between text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 bg-white/10 accent-[#2B46F5]"
              />
              <span>Ingat sesi</span>
            </label>
            <Link to="/forgot-password" className="font-semibold text-skyGlow hover:underline">
              Lupa kata sandi?
            </Link>
          </div>

          <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
            {busy ? "Memverifikasi sesi..." : "Masuk"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 border-t border-white/10 pt-4 text-center text-xs text-slate-400">
          Baru pertama kali menggunakan INVOA?{" "}
          <Link to="/register" className="font-bold text-white hover:text-skyGlow hover:underline">
            Buat akun usaha
          </Link>
        </div>
      </div>
    </AuthSplitLayout>
  );
}
