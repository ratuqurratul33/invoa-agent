import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calculator,
  ChevronDown,
  FileText,
  Home,
  LayoutGrid,
  Receipt,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useApp } from "../data/demoStore";
import { HeroThreeBackdrop } from "../components/HeroThreeBackdrop";

gsap.registerPlugin(ScrollTrigger);

const FEATURE_CARDS = [
  {
    key: "dashboard",
    title: "Dashboard",
    desc: "Pantau kas dan aktivitas usaha dalam satu tampilan.",
    icon: Home,
    route: "/app/dashboard",
  },
  {
    key: "invoices",
    title: "Invoice & Kwitansi",
    desc: "Buat tagihan rapi dan catat pelunasan dengan mudah.",
    icon: FileText,
    route: "/app/invoices",
  },
  {
    key: "menus",
    title: "Menu & HPP",
    desc: "Hitung biaya per porsi dan temukan harga jual yang tepat.",
    icon: Calculator,
    route: "/app/menus",
  },
  {
    key: "stock",
    title: "Bahan & Stok",
    desc: "Kelola bahan, satuan, dan riwayat harga beli.",
    icon: Boxes,
    route: "/app/stock",
  },
  {
    key: "expenses",
    title: "Pengeluaran",
    desc: "Catat biaya dan baca bon belanja dengan VOA.",
    icon: Receipt,
    route: "/app/expenses",
  },
  {
    key: "cash",
    title: "Kas & Laporan",
    desc: "Lihat semua aliran kas dan arsip laporan.",
    icon: TrendingUp,
    route: "/app/cash",
  },
  {
    key: "campaigns",
    title: "Campaign & Diskon",
    desc: "Jalankan promo tanpa kehilangan kendali atas margin.",
    icon: Tag,
    route: "/app/campaigns",
  },
  {
    key: "partners",
    title: "Mitra",
    desc: "Rapikan data pelanggan dan pemasok di satu tempat.",
    icon: Users,
    route: "/app/partners",
  },
];

const STEPS = [
  {
    num: "01",
    title: "Input Data",
    desc: "Isi manual, impor CSV, atau baca bon dengan VOA.",
  },
  {
    num: "02",
    title: "Tinjau & Simulasi",
    desc: "Periksa draf dan lihat dampaknya sebelum menyimpan.",
  },
  {
    num: "03",
    title: "Setujui & Cetak PDF",
    desc: "Simpan catatan dan unduh invoice atau kwitansi.",
  },
];

const FAQS = [
  {
    q: "Apa itu INVOA AGENT?",
    a: "INVOA AGENT adalah aplikasi otomasi invoice, pencatatan kas, stok bahan, dan perhitungan HPP berbasis AI (VOA) yang dirancang sederhana untuk pemilik UMKM.",
  },
  {
    q: "Apakah pelanggan membayar lewat INVOA?",
    a: "Tidak. Pembayaran dan pengeluaran terjadi di luar INVOA. Aplikasi hanya mencatat kas masuk/keluar yang sudah terjadi dan menghasilkan PDF invoice serta kwitansi terpisah.",
  },
  {
    q: "Apakah VOA langsung mengubah data?",
    a: "Tidak pernah. VOA hanya menyusun draf, melakukan perhitungan, dan menampilkan simulasi dampak. Saldo kas, stok, dan dasar HPP aktif baru berubah setelah Anda menyetujuinya.",
  },
  {
    q: "Apakah akun demo memakai data usaha asli?",
    a: "Tidak. Akun demo menggunakan data sintetis Mochi Hipud agar Anda bisa mencoba seluruh alur (invoice, OCR bon, CSV, HPP, dan persetujuan VOA) dengan aman.",
  },
];

const MINI_BARS = [24, 30, 28, 36, 44, 52, 62, 68, 76, 88];

export function IntroPage() {
  const { enterDemoMode } = useApp();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeCard, setActiveCard] = useState("dashboard");
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  function openFeature(route: string) {
    if(!import.meta.env.VITE_API_BASE_URL)enterDemoMode();
    navigate(route);
  }

  // GSAP slicing choreography following greensock/gsap-skills:
  // scoped gsap.context, autoAlpha + transforms, matchMedia for reduced motion.
  useLayoutEffect(() => {
    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // 1. Hero entrance timeline
        const heroTl = gsap.timeline({ defaults: { ease: "power3.out" } });
        heroTl
          .from(".gsap-nav", { autoAlpha: 0, y: -16, duration: 0.55 })
          .from(".gsap-hero-badge", { autoAlpha: 0, y: 18, scale: 0.96, duration: 0.5 }, "-=0.3")
          .from(".gsap-hero-title", { autoAlpha: 0, y: 30, duration: 0.7 }, "-=0.3")
          .from(".gsap-hero-sub", { autoAlpha: 0, y: 20, duration: 0.55 }, "-=0.4")
          .from(".gsap-hero-cta", { autoAlpha: 0, y: 18, scale: 0.94, duration: 0.5 }, "-=0.35")
          .from(
            ".gsap-hero-card",
            {
              autoAlpha: 0,
              y: 48,
              scale: 0.94,
              duration: 0.75,
              stagger: 0.12,
              clearProps: "transform",
            },
            "-=0.3",
          );

        // 2. Subtle continuous floating motion on hero cards
        gsap.to(".gsap-float-left", {
          y: -8,
          duration: 3.1,
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
        });
        gsap.to(".gsap-float-center", {
          y: -10,
          duration: 3.6,
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
          delay: 0.25,
        });
        gsap.to(".gsap-float-right", {
          y: -7,
          duration: 2.9,
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
          delay: 0.5,
        });

        // 3. Scroll-scrubbed parallax drift on the hero showcase
        gsap.to(".gsap-hero-showcase", {
          y: -36,
          ease: "none",
          scrollTrigger: {
            trigger: "#beranda",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        });

        // 4. Scroll reveals using safe fromTo + immediateRefresh: false so
        // elements NEVER get stuck hidden on fast scrolls or hash-anchor jumps.
        const revealSection = (selector: string, trigger: string, stagger = 0) => {
          const targets = gsap.utils.toArray<HTMLElement>(selector);
          if (!targets.length) return;
          const triggerEl = document.querySelector(trigger);
          if (!triggerEl) return;

          // If the user loaded at or scrolled past this section already, show instantly
          const rect = triggerEl.getBoundingClientRect();
          if (rect.top < window.innerHeight * 0.95) {
            gsap.set(targets, { autoAlpha: 1, y: 0, scale: 1 });
            return;
          }

          gsap.fromTo(
            targets,
            { autoAlpha: 0, y: 26, scale: 0.97 },
            {
              autoAlpha: 1,
              y: 0,
              scale: 1,
              duration: 0.6,
              stagger,
              ease: "power3.out",
              clearProps: "transform",
              scrollTrigger: {
                trigger: triggerEl,
                start: "top 95%",
                once: true,
              },
            },
          );
        };

        revealSection(".gsap-feature-head", "#fitur");
        revealSection(".gsap-feature-card", ".gsap-feature-grid", 0.055);
        revealSection(".gsap-step-card", "#cara-kerja", 0.09);
        revealSection(".gsap-faq-item", "#faq", 0.07);

        // Recalculate trigger offsets after layout/images settle
        requestAnimationFrame(() => ScrollTrigger.refresh());
        window.setTimeout(() => ScrollTrigger.refresh(), 350);
      });
    }, rootRef);

    return () => {
      mm.revert();
      ctx.revert();
    };
  }, []);

  return (
    <div ref={rootRef} id="beranda" className="min-h-screen bg-[#F6F7FC] text-[#0B1236]">
      {/* Top Fluted Royal Blue Hero Section powered by Three.js shader */}
      <section className="invoa-fluted-hero overflow-hidden text-white">
        <HeroThreeBackdrop />

        {/* Top Navbar — clean, no "Coba Demo" button beside "Masuk" */}
        <header className="gsap-nav relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <a href="#beranda" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[12px] font-extrabold tracking-tight text-[#1E35D8] shadow-md">
              IA
            </span>
            <span className="text-[13px] font-extrabold tracking-[0.06em] uppercase">
              INVOA AGENT
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-xs font-semibold text-white/80 md:flex">
            <a href="#beranda" className="text-white transition hover:text-white">
              Beranda
            </a>
            <a href="#fitur" className="transition hover:text-white">
              Fitur
            </a>
            <a href="#cara-kerja" className="transition hover:text-white">
              Cara Kerja
            </a>
            <a href="#faq" className="transition hover:text-white">
              FAQ
            </a>
          </nav>

          <Link
            to="/login"
            className="text-xs font-bold text-white/95 transition hover:text-white hover:underline"
          >
            Masuk
          </Link>
        </header>

        {/* Hero Copy */}
        <div className="relative z-10 mx-auto max-w-3xl px-5 pb-12 pt-8 text-center sm:px-8 sm:pt-12">
          <span className="gsap-hero-badge inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[11px] font-semibold text-white/95 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-[#9DC5FF]" />
            Kelola lebih cerdas bersama VOA AI
          </span>

          <h1 className="gsap-hero-title mt-5 text-[38px] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[54px] lg:text-[60px]">
            Rapikan Invoice &amp; HPP
            <br />
            Tanpa Ribet.
          </h1>

          <p className="gsap-hero-sub mx-auto mt-4 max-w-md text-[13px] leading-relaxed text-white/80 sm:text-sm">
            Kelola tagihan, biaya menu, dan kas usaha di satu tempat.
            <br className="hidden sm:inline" /> VOA siapkan drafnya, kamu yang pegang kendali.
          </p>

          <div className="gsap-hero-cta mt-7 flex justify-center">
            <Link
              to="/login"
              className="group inline-flex min-h-[48px] items-center gap-3 rounded-full bg-gradient-to-r from-[#2D4BF7] to-[#4A68FF] py-1.5 pl-6 pr-1.5 text-sm font-bold text-white shadow-[0_12px_32px_rgba(33,58,240,0.48)] ring-1 ring-white/25 transition hover:brightness-110 active:scale-[0.98]"
            >
              <span>Masuk Sekarang</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#1E35D8] transition group-hover:translate-x-0.5">
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
          </div>
        </div>

        {/* 3 Floating Tilted Preview Cards */}
        <div className="gsap-hero-showcase relative z-10 mx-auto max-w-5xl px-4 pb-16 pt-2 sm:px-8 sm:pb-24">
          <div className="grid items-center gap-4 md:grid-cols-12 md:gap-5">
            {/* Left Tilted White Card */}
            <div className="gsap-hero-card gsap-float-left mx-auto w-full max-w-[260px] rounded-2xl border border-white/80 bg-white p-4 text-[#0B1236] shadow-[0_24px_60px_rgba(4,10,58,0.42)] md:col-span-3 md:max-w-none md:-rotate-[5deg]">
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#2B46F5]">
                  <Wallet className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-[#E6FAEE] px-2.5 py-0.5 text-[10px] font-bold text-[#149A51]">
                  Tercatat
                </span>
              </div>
              <p className="mt-4 text-[11px] font-medium text-[#667295]">Saldo kas usaha</p>
              <p className="mt-0.5 text-[22px] font-extrabold tracking-tight tabular-nums text-[#0B1236]">
                Rp1.000.000
              </p>
              <div className="mt-4 flex h-10 items-end gap-1.5">
                {MINI_BARS.map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`flex-1 rounded-t-sm ${
                      i >= 7
                        ? "bg-gradient-to-t from-[#2441F0] to-[#60B5FF]"
                        : "bg-gradient-to-t from-[#CBD8FF] to-[#98B4FF]"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Center Main Mascot Card — PEMINDAI VOA */}
            <div className="gsap-hero-card gsap-float-center relative mx-auto w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/95 bg-white text-[#0B1236] shadow-[0_30px_70px_rgba(4,10,58,0.5)] md:col-span-6 md:max-w-none">
              <div className="grid grid-cols-12 items-center gap-2 p-2.5 sm:p-3">
                <div className="col-span-6 p-2.5 sm:col-span-6 sm:p-3.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E6EEFF] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.06em] text-[#2441F0]">
                    <Sparkles className="h-3 w-3" />
                    PEMINDAI VOA
                  </span>
                  <h2 className="mt-3 text-[17px] font-extrabold leading-snug tracking-tight text-[#0B1236] sm:text-[21px]">
                    Bon rapi dalam
                    <br />
                    hitungan detik.
                  </h2>
                  <div className="mt-4 flex items-center gap-2.5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#1F39E8] bg-white text-xs font-extrabold tabular-nums text-[#0B1236] shadow-sm">
                      94%
                    </span>
                    <span className="text-[11px] leading-tight text-[#5F6B8F]">
                      Kecocokan
                      <br />
                      teks bon
                    </span>
                  </div>
                </div>
                <div className="col-span-6">
                  <div className="overflow-hidden rounded-xl bg-gradient-to-br from-[#2B46F5] to-[#1329B8] shadow-[0_10px_26px_rgba(24,52,196,0.22)] ring-1 ring-[#DCE6FF]">
                    <img
                      src="/assets/voa-waving-crop.jpg"
                      alt="VOA 3D Cream Mascot"
                      className="block h-[180px] w-full object-cover object-center sm:h-[205px]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Tilted Cobalt Glass Card */}
            <div className="gsap-hero-card gsap-float-right mx-auto w-full max-w-[260px] rounded-2xl border border-white/25 bg-gradient-to-br from-[#1C36BA]/90 via-[#15288C]/90 to-[#0C1966]/95 p-4 text-white shadow-[0_24px_60px_rgba(4,10,58,0.46)] backdrop-blur-xl md:col-span-3 md:max-w-none md:rotate-[5deg]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold text-white/95">
                <AlertTriangle className="h-3 w-3 text-[#F3C43A]" />
                Perlu perhatian
              </span>
              <p className="mt-4 text-[11px] font-medium text-white/75">Harga gula pasir</p>
              <p className="mt-0.5 text-[28px] font-extrabold tracking-tight tabular-nums leading-none text-[#F3C43A]">
                +16,7%
              </p>
              <p className="mt-2 text-[11px] text-white/75">Dasar HPP tetap aman.</p>
              <button
                type="button"
                onClick={() => openFeature("/app/menus")}
                aria-label="Lihat simulasi HPP"
                className="mt-4 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#1C36BA] shadow transition hover:scale-105"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Smooth Center-Peak White Curve Cutout Matching Reference */}
        <div className="relative z-10 -mb-px h-14 w-full overflow-hidden sm:h-20">
          <svg
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <defs>
              <linearGradient id="invoaCurveGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E4E9FF" />
                <stop offset="55%" stopColor="#F6F7FC" />
                <stop offset="100%" stopColor="#F6F7FC" />
              </linearGradient>
            </defs>
            <path
              d="M0,118 C220,118 520,108 665,34 C700,14 740,14 775,34 C920,108 1220,118 1440,118 L1440,120 L0,120 Z"
              fill="url(#invoaCurveGrad)"
            />
          </svg>
        </div>
      </section>

      {/* FITUR INVOA — 4x2 Grid */}
      <section id="fitur" className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <div className="gsap-feature-head text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE3F8] bg-white px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#2B46F5] shadow-sm">
            <LayoutGrid className="h-3 w-3" />
            FITUR INVOA
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-[-0.02em] text-[#0B1236] sm:text-[38px]">
            Satu ruang kerja untuk usahamu.
          </h2>
          <p className="mx-auto mt-2.5 max-w-md text-xs text-[#647093] sm:text-sm">
            Delapan fitur yang saling terhubung, dari tagihan pertama sampai laporan kas.
          </p>
        </div>

        <div className="gsap-feature-grid mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            const isSelected = activeCard === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onMouseEnter={() => setActiveCard(card.key)}
                onClick={() => openFeature(card.route)}
                className={`gsap-feature-card group flex min-h-[196px] flex-col items-start justify-between rounded-2xl border p-5 text-left transition duration-200 ${
                  isSelected
                    ? "border-[#1F39E8] bg-gradient-to-br from-[#2844F5] to-[#1A31C9] text-white shadow-[0_18px_38px_rgba(31,57,232,0.32)]"
                    : "border-[#E6EAF5] bg-white text-[#0B1236] shadow-[0_4px_18px_rgba(15,23,66,0.035)] hover:border-[#BFCBFF]"
                }`}
              >
                <div>
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                      isSelected
                        ? "bg-white/15 text-white"
                        : "bg-[#EEF2FF] text-[#2B46F5]"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <h3 className="mt-5 text-[15px] font-extrabold tracking-tight">
                    {card.title}
                  </h3>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isSelected ? "text-white/80" : "text-[#6A7596]"
                    }`}
                  >
                    {card.desc}
                  </p>
                </div>

                <span
                  className={`mt-5 inline-flex items-center gap-1.5 text-xs font-bold transition ${
                    isSelected ? "text-white" : "text-[#2B46F5]"
                  }`}
                >
                  Jelajahi
                  <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cara Kerja Section */}
      <section id="cara-kerja" className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
        <h2 className="text-center text-2xl font-extrabold tracking-[-0.02em] text-[#0B1236] sm:text-[32px]">
          Tiga langkah, kamu tetap pegang kendali.
        </h2>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step) => (
            <div
              key={step.num}
              className="gsap-step-card rounded-2xl border border-[#E6EAF5] bg-white p-5 shadow-[0_4px_16px_rgba(15,23,66,0.03)]"
            >
              <span className="text-[11px] font-extrabold tracking-wider text-[#2B46F5]">
                {step.num}
              </span>
              <h3 className="mt-2 text-sm font-extrabold text-[#0B1236]">{step.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6A7596]">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="mx-auto max-w-2xl px-5 pb-20 pt-8 sm:px-8 sm:pt-12">
        <h2 className="text-center text-2xl font-extrabold tracking-[-0.02em] text-[#0B1236] sm:text-[30px]">
          Pertanyaan umum
        </h2>

        <div className="mt-7 space-y-2.5">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className={`gsap-faq-item overflow-hidden rounded-xl border bg-white transition-all duration-300 ${
                  isOpen
                    ? "border-[#BFCBFF] shadow-[0_10px_28px_rgba(43,70,245,0.1)]"
                    : "border-[#E6EAF5] shadow-[0_2px_10px_rgba(15,23,66,0.025)] hover:border-[#D4DDF6]"
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex min-h-[54px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left text-xs font-bold text-[#0B1236] transition-colors hover:bg-[#F8FAFF] sm:text-[13px]"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-all duration-300 ${
                        isOpen
                          ? "rotate-180 bg-[#2B46F5] text-white"
                          : "bg-[#EEF2FF] text-[#2B46F5]"
                      }`}
                    >
                      {isOpen ? "–" : "+"}
                    </span>
                    <span>{item.q}</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#6A7596] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isOpen ? "rotate-180 text-[#2B46F5]" : ""
                    }`}
                  />
                </button>
                <div className="faq-collapse" data-open={isOpen ? "true" : "false"}>
                  <div className="faq-collapse-inner">
                    <div className="border-t border-[#EEF1FA] px-5 pb-4 pl-[52px] pt-3 text-xs leading-relaxed text-[#5F6B8F]">
                      {item.a}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dark Navy Footer */}
      <footer className="bg-[#0A0F33] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[12px] font-extrabold text-[#1E35D8]">
              IA
            </span>
            <span className="text-[13px] font-extrabold tracking-[0.06em] uppercase">
              INVOA AGENT
            </span>
          </div>

          <Link
            to="/login"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-gradient-to-r from-[#2D4BF7] to-[#4A68FF] px-5 text-xs font-bold text-white shadow-glow transition hover:brightness-110"
          >
            Masuk
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
