import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, ArrowRight, Lock, Mail, Sparkles } from "lucide-react";
import { useApp } from "../data/demoStore";

export function LoginPage() {
  const { signIn, enterDemoMode } = useApp();
  const navigate = useNavigate();

  const [email, setEmail] = useState("owner@mochihipud.demo");
  const [password, setPassword] = useState("demo1234");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    await new Promise((r) => setTimeout(r, 320));
    const res = signIn(email, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Gagal masuk.");
      return;
    }
    navigate("/app/dashboard");
  }

  return (
    <div className="invoa-hero-bg flex min-h-screen flex-col items-center justify-center px-4 py-10 text-white">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-skyGlow hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke halaman pengenalan
        </Link>

        <div className="rounded-3xl border border-skyGlow/25 bg-navyCard/95 p-6 shadow-glow backdrop-blur-xl sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cobalt to-skyGlow font-black shadow-glow">
              IN
            </div>
            <div>
              <h1 className="text-xl font-extrabold">Masuk ke INVOA Agent</h1>
              <p className="text-xs text-slate-300">Sesi aman terisolasi per profil usaha</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Gagal Masuk</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Mail className="h-3.5 w-3.5 text-skyGlow" /> Email Akun
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="invoa-input border-white/15 bg-white/5 text-white"
                placeholder="nama@usaha.com"
                required
              />
            </label>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Lock className="h-3.5 w-3.5 text-skyGlow" /> Kata Sandi
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="invoa-input border-white/15 bg-white/5 text-white"
                placeholder="Minimal 6 karakter"
                required
              />
            </label>

            <button type="submit" disabled={busy} className="invoa-btn invoa-btn-primary w-full">
              {busy ? "Memverifikasi sesi..." : "Masuk"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-[11px] text-slate-400">
            <div className="h-px flex-1 bg-white/10" />
            <span>ATAU</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <button
            type="button"
            onClick={() => {
              enterDemoMode();
              navigate("/app/dashboard");
            }}
            className="invoa-btn w-full border border-goldSpark/40 bg-goldSpark/15 text-goldSpark hover:bg-goldSpark/25"
          >
            <Sparkles className="h-4 w-4" />
            Lanjut Langsung dengan Akun Demo Mochi Hipud
          </button>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Tips uji gagal login: kosongkan format email atau isi sandi &lt; 6 karakter.
          </p>
        </div>
      </div>
    </div>
  );
}
