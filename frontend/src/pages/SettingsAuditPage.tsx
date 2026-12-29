import { useState } from "react";
import { RotateCcw, ShieldCheck, SunMoon } from "lucide-react";
import { useApp } from "../data/demoStore";
import { formatDateId } from "../utils/format";
import type { UiMode } from "../types/domain";
import { Badge, PageHeader } from "../components/ui/Primitives";

export function SettingsAuditPage() {
  const {
    profile,
    theme,
    toggleTheme,
    uiMode,
    setUiMode,
    updateProfileTax,
    auditLogs,
    remote, resetDemo,
  } = useApp();
  const [taxEnabled, setTaxEnabled] = useState(profile.taxEnabled);
  const [taxPct, setTaxPct] = useState(String(profile.taxPct));

  return (
    <div>
      <PageHeader
        eyebrow="M19 • Konfigurasi & Jejak Audit"
        title="Pengaturan & Audit Log"
        description="Kelola profil usaha, pajak opsional setelah diskon, tema tampilan, dan jejak audit append-only (MANUAL / CSV / OCR / AI)."
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <section className="invoa-card p-5">
            <h2 className="mb-3 text-base font-extrabold">Profil &amp; Pajak Opsional</h2>
            <div className="mb-4 space-y-1 text-xs text-[var(--invoa-muted)]">
              <p>Nama Usaha: <strong className="text-[var(--invoa-text)]">{profile.name}</strong></p>
              <p>Profile ID: <code className="text-skyGlow">{profile.id}</code></p>
              <p>Mata Uang: <strong className="text-[var(--invoa-text)]">IDR (Rupiah integer)</strong></p>
            </div>
            <div className="space-y-3 border-t border-[var(--invoa-border)] pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={taxEnabled}
                  onChange={(e) => setTaxEnabled(e.target.checked)}
                  className="h-4 w-4 accent-cobalt"
                />
                Aktifkan Pajak Opsional Secara Default
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold">Tarif Pajak (%)</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                  className="invoa-input tabular-nums"
                />
              </label>
              <button
                type="button"
                className="invoa-btn invoa-btn-primary w-full"
                onClick={() => updateProfileTax(taxEnabled, Number(taxPct) || 0)}
              >
                Simpan Pengaturan Pajak
              </button>
            </div>
          </section>

          <section className="invoa-card space-y-3 p-5">
            <h2 className="text-base font-extrabold">Tampilan &amp; Alat Uji UI</h2>
            <button type="button" className="invoa-btn invoa-btn-secondary w-full" onClick={toggleTheme}>
              <SunMoon className="h-4 w-4 text-goldSpark" />
              Tema Saat Ini: {theme === "dark" ? "Dark Cosmic Navy" : "Light Mode"}
            </button>
            {!remote && <><div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--invoa-muted)]">
                Simulasi State Wajib (Review UI/UX)
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {(["normal", "loading", "empty", "error"] as UiMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setUiMode(m)}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold capitalize ${
                      uiMode === m ? "bg-cobalt text-white" : "bg-[var(--invoa-surface-alt)]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="invoa-btn invoa-btn-secondary w-full text-amber-500" onClick={resetDemo}>
              <RotateCcw className="h-4 w-4" />
              Reset Data Demo ke Seed Awal
            </button></>}
          </section>
        </div>

        <section className="invoa-card p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-extrabold">
              <ShieldCheck className="h-5 w-5 text-skyGlow" />
              Audit Log (Read-Only)
            </h2>
            <Badge tone="sky">{auditLogs.length} catatan</Badge>
          </div>
          <div className="max-h-[540px] divide-y divide-[var(--invoa-border)] overflow-y-auto text-xs">
            {auditLogs.map((log) => (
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
                    <span className="font-mono text-[11px] font-bold">{log.action}</span>
                  </div>
                  <span className="text-[11px] text-[var(--invoa-muted)]">
                    {formatDateId(log.createdAt)}
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-[var(--invoa-muted)]">{log.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
