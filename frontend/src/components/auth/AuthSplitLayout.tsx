import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";

interface AuthSplitLayoutProps {
  children: ReactNode;
  backTo?: string;
  backLabel?: string;
  panelBadge?: string;
  panelTitle?: string;
  panelDesc?: string;
  mascotSrc?: string;
  mascotAlt?: string;
  wide?: boolean;
}

export function AuthSplitLayout({
  children,
  backTo = "/",
  backLabel = "Kembali ke beranda",
  panelBadge = "INVOA AGENT · VOA AI",
  panelTitle = "Usahamu, lebih rapi bersama VOA.",
  panelDesc = "Kelola invoice, kas, stok bahan, dan HPP dalam satu ruang kerja aman dengan persetujuan penuh di tanganmu.",
  mascotSrc = "/assets/voa-mascot/voa-cream-02-invoice.png",
  mascotAlt = "Maskot VOA 3D Cream Edition",
  wide = false,
}: AuthSplitLayoutProps) {
  return (
    <div className="invoa-hero-bg flex min-h-screen flex-col items-center justify-center px-4 py-8 text-white sm:py-10">
      <div className={`w-full ${wide ? "max-w-[980px]" : "max-w-[920px]"}`}>
        <Link
          to={backTo}
          className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-skyGlow transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </Link>

        <div className="grid overflow-hidden rounded-3xl border border-skyGlow/25 bg-[#0B1236]/90 shadow-[0_32px_80px_rgba(3,8,38,0.65)] backdrop-blur-xl md:grid-cols-12">
          {/* Left Visual Brand Column */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#061152] via-[#1226A8] to-[#2B46F5] p-7 md:col-span-5 md:p-8">
            <div
              className="pointer-events-none absolute inset-0 opacity-45"
              style={{
                background:
                  "repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 14px, transparent 14px, transparent 34px), radial-gradient(360px 260px at 78% 18%, rgba(96,181,255,0.45), transparent 70%)",
              }}
            />

            <div className="relative z-10 flex items-center gap-2.5">
              <img
                src="/assets/invoa-app-logo.png"
                alt="INVOA AGENT Logo"
                className="h-10 w-10 rounded-xl object-contain shadow-lg ring-1 ring-white/25"
              />
              <span className="text-[13px] font-extrabold uppercase tracking-[0.07em] text-white">
                INVOA AGENT
              </span>
            </div>

            <div className="relative z-10 my-6 flex flex-col items-center text-center">
              <div className="relative flex h-44 w-44 items-center justify-center sm:h-52 sm:w-52">
                <div className="absolute inset-4 rounded-full bg-[#60B5FF]/25 blur-2xl" />
                <img
                  src={mascotSrc}
                  alt={mascotAlt}
                  className="relative z-10 h-full w-auto object-contain drop-shadow-[0_20px_28px_rgba(3,10,50,0.48)]"
                />
              </div>

              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#DCE8FF] backdrop-blur-md">
                <Sparkles className="h-3 w-3 text-[#F3C43A]" />
                {panelBadge}
              </span>
              <h2 className="mt-3 text-xl font-extrabold leading-snug tracking-tight text-white">
                {panelTitle}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-white/80">{panelDesc}</p>
            </div>

            <div className="relative z-10 flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[11px] text-white/90 backdrop-blur-md">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#6EE7B7]" />
              <span>Data usaha terenkripsi &amp; terisolasi per profil akun.</span>
            </div>
          </div>

          {/* Right Form Column */}
          <div className="p-6 sm:p-8 md:col-span-7 md:p-9">{children}</div>
        </div>
      </div>
    </div>
  );
}
