import { X } from "lucide-react";

interface VoaCompanionDesktopProps {
  firstName: string;
  bubbleOpen: boolean;
  onDismissBubble: () => void;
  onOpenVoa: () => void;
}

/**
 * Compact full-body VOA companion for desktop viewports (sized down so it stays unobtrusive).
 */
export function VoaCompanionDesktop({
  firstName,
  bubbleOpen,
  onDismissBubble,
  onOpenVoa,
}: VoaCompanionDesktopProps) {
  return (
    <div className="no-print fixed bottom-3 right-4 z-30 hidden flex-col items-end lg:flex">
      {bubbleOpen && (
        <div className="mb-1 mr-1 flex items-start gap-1.5 rounded-xl rounded-br-sm border border-[var(--invoa-border)] bg-[var(--invoa-surface)] px-2.5 py-2 text-left shadow-[0_10px_24px_rgba(11,18,54,0.14)] transition dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)]">
          <button type="button" onClick={onOpenVoa} className="text-left">
            <p className="flex items-center gap-1.5 text-[10px] font-extrabold text-cobalt dark:text-skyGlow">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              VOA AI · Siaga
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--invoa-text)]">
              Hai, {firstName}! Mau buat draf apa?
            </p>
          </button>
          <button
            type="button"
            aria-label="Sembunyikan sapaan VOA"
            onClick={onDismissBubble}
            className="mt-0.5 rounded p-0.5 text-[var(--invoa-muted)] transition hover:bg-[var(--invoa-surface-alt)] hover:text-[var(--invoa-text)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenVoa}
        aria-label="Buka VOA AI Agent"
        className="group relative flex flex-col items-center focus:outline-none"
      >
        <img
          src="/assets/voa-mascot/voa-cream-01-default.png"
          alt="VOA AI Agent Full Body"
          className="voa-companion-float h-[96px] w-auto select-none object-contain drop-shadow-[0_12px_16px_rgba(11,18,54,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
        />
        <span className="-mt-1.5 h-2 w-14 rounded-full bg-[#0B1236]/20 blur-sm dark:bg-skyGlow/25" />
        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-cobalt/30 bg-[var(--invoa-surface)]/95 px-2.5 py-0.5 text-[10.5px] font-extrabold text-[var(--invoa-text)] shadow-sm backdrop-blur-md transition group-hover:border-cobalt group-hover:bg-cobalt group-hover:text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Tanya VOA
        </span>
      </button>
    </div>
  );
}
