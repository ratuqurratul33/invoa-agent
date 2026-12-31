interface VoaButtonMobileProps {
  onOpenVoa: () => void;
}

export function VoaButtonMobile({ onOpenVoa }: VoaButtonMobileProps) {
  return (
    <button
      type="button"
      onClick={onOpenVoa}
      aria-label="Buka VOA AI Agent"
      className="no-print fixed bottom-4 right-3.5 z-30 flex items-center gap-1.5 rounded-full border border-cobalt/30 bg-[var(--invoa-surface)]/95 py-1 pl-1 pr-3 shadow-[0_10px_24px_rgba(11,18,54,0.2)] backdrop-blur-md transition active:scale-95 lg:hidden dark:shadow-[0_10px_26px_rgba(0,0,0,0.5)]"
    >
      <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF2FF] p-0.5 dark:bg-cobalt/25">
        <img
          src="/assets/voa-mascot/voa-head-icon.png"
          alt="VOA AI"
          className="h-8 w-8 object-contain"
        />
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--invoa-surface)] bg-emerald-400" />
      </span>
      <span className="text-[11px] font-extrabold text-[var(--invoa-text)]">VOA</span>
    </button>
  );
}
