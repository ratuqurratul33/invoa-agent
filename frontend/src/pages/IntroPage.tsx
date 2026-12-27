import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bot, Calculator, CheckCircle2, FileText, ScanLine, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "../data/demoStore";

const FEATURES = [
  {
    icon: FileText,
    title: "Invoice & Kwitansi Terpisah",
    desc: "Invoice terbit tidak menambah kas. Konfirmasi pembayaran penuh membuat status Lunas dan kwitansi otomatis sekali.",
  },
  {
    icon: Bot,
    title: "AI Agent VOA (Human-in-the-Loop)",
    desc: "Draft pembelian, pengeluaran, dan simulasi HPP disusun AI. Data berubah hanya setelah Anda klik Simpan.",
  },
  {
    icon: Calculator,
    title: "HPP Aktif vs Simulasi",
    desc: "Perubahan harga beli memicu peringatan & simulasi food cost tanpa mengubah HPP aktif secara sepihak.",
  },
  {
    icon: ScanLine,
    title: "OCR Bon & CSV 5 Dataset",
    desc: "Unggah bon belanja atau CSV (Pelanggan, Bahan, Resep, Invoice, Pengeluaran) dengan pratinjau valid/duplikat/gagal.",
  },
];

export function IntroPage() {
  const { enterDemoMode } = useApp();
  const navigate = useNavigate();

  function openDemo() {
    enterDemoMode();
    navigate("/app/dashboard");
  }

  return (
    <div className="min-h-screen bg-[#080D26] text-white">
      <div className="invoa-hero-bg">
        {/* Top Nav */}
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cobalt to-skyGlow text-sm font-black shadow-glow">
              IN
            </div>
            <div>
              <p className="text-base font-extrabold tracking-tight">INVOA Agent</p>
              <p className="text-[10px] font-medium uppercase tracking-widest text-skyGlow">
                Invoice Automation
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="invoa-btn rounded-full px-4 text-sm text-slate-200 hover:bg-white/10"
            >
              Masuk
            </Link>
            <button
              type="button"
              onClick={openDemo}
              className="invoa-btn invoa-btn-primary rounded-full px-5 text-sm"
            >
              Coba Demo
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Hero Section */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-12 lg:pb-24 lg:pt-14">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-skyGlow/35 bg-cobalt/20 px-3.5 py-1.5 text-xs font-semibold text-skyGlow">
              <Sparkles className="h-3.5 w-3.5 text-goldSpark" />
              Otomasi Invoice, Stok &amp; HPP untuk UMKM
            </span>

            <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-[54px]">
              Kelola Invoice, Kas &amp; HPP{" "}
              <span className="bg-gradient-to-r from-skyGlow via-[#93A4FF] to-goldSpark bg-clip-text text-transparent">
                Lebih Ringan Bersama VOA
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
              Catat transaksi manual, impor CSV, atau baca bon dengan OCR dalam satu alur. Asisten AI{" "}
              <strong className="text-white">VOA</strong> membantu menghitung dan menyiapkan draft —
              keputusan akhir tetap di tangan pemilik usaha.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={openDemo}
                className="invoa-btn invoa-btn-primary rounded-full px-7 text-base"
              >
                Buka Preview Demo Tanpa Login
                <ArrowRight className="h-5 w-5" />
              </button>
              <Link
                to="/login"
                className="invoa-btn rounded-full border border-white/20 bg-white/5 px-7 text-base text-white hover:bg-white/10"
              >
                Masuk Akun Usaha
              </Link>
            </div>

            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> 8 Menu Lengkap &amp; Responsif
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-skyGlow" /> Human-in-the-Loop &amp; Idempotent
              </span>
            </div>
          </div>

          {/* Floating Hero Visual Card */}
          <div className="lg:col-span-5">
            <div className="relative mx-auto max-w-sm rounded-3xl border border-skyGlow/30 bg-navyCard/85 p-5 shadow-glow backdrop-blur-xl">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-xs font-semibold text-skyGlow">VOA 3D Mascot</span>
                <span className="rounded-full bg-goldSpark/20 px-2.5 py-0.5 text-[10px] font-bold text-goldSpark">
                  CREAM EDITION
                </span>
              </div>
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-white">
                <img
                  src="/assets/voa-3d-cream-brand-board.jpg"
                  alt="VOA 3D Cream Mascot INVOA Agent"
                  className="h-64 w-full object-cover object-top"
                />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
                <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <p className="text-[10px] text-slate-400">HPP Aktif Mochi</p>
                  <p className="mt-0.5 text-lg font-extrabold tabular-nums">Rp6.300</p>
                  <p className="text-[11px] text-emerald-400">Food cost 31,5%</p>
                </div>
                <div className="rounded-xl border border-goldSpark/30 bg-goldSpark/10 p-3">
                  <p className="text-[10px] text-goldSpark">Simulasi Harga Baru</p>
                  <p className="mt-0.5 text-lg font-extrabold tabular-nums text-white">Rp6.550</p>
                  <p className="text-[11px] text-goldSpark">Perlu approval terpisah</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Features Strip */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-skyGlow">
            Fitur Utama
          </p>
          <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
            Ringan untuk Pemilik, Ketat untuk Akurasi Angka
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-skyGlow/15 bg-navyCard p-5 transition hover:border-skyGlow/40"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-cobalt/20 text-skyGlow">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold">{f.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
