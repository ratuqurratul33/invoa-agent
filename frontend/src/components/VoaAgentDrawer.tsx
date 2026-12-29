import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, Paperclip, Send, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ApprovalPanel } from "../integrations/agent-security/components/ApprovalPanel";
import { checkChatInput, createRateLimiter } from "../integrations/agent-security/lib/guard";
import { redactPii } from "../integrations/agent-security/lib/pii";
import type { ClarificationCandidate, DraftPlan } from "../integrations/agent-security/types";
import { createPanel } from "../integrations/frontend-integration/panel";
import { useApp } from "../data/demoStore";
import { computeMenuHpp, formatRupiah, todayIso } from "../utils/format";

type AttachmentKind = "image" | "csv" | "excel" | "pdf" | "doc";

interface VoaAttachment {
  id: string;
  name: string;
  sizeBytes: number;
  kind: AttachmentKind;
  previewUrl?: string;
}

const ACCEPTED_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".csv", ".pdf", ".doc", ".docx", ".xls", ".xlsx"];
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

function detectAttachmentKind(file: File): AttachmentKind | null {
  const lower = file.name.toLowerCase();
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/.test(lower)) return "image";
  if (lower.endsWith(".csv") || file.type === "text/csv") return "csv";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "excel";
  if (lower.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (lower.endsWith(".docx") || lower.endsWith(".doc")) return "doc";
  return null;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentIcon({ kind }: { kind: AttachmentKind }) {
  if (kind === "csv" || kind === "excel") return <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  if (kind === "image") return <ImageIcon className="h-4 w-4 shrink-0 text-cobalt dark:text-skyGlow" />;
  if (kind === "pdf") return <FileText className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />;
  return <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-skyGlow" />;
}

const KIND_LABEL: Record<AttachmentKind, string> = {
  image: "Gambar",
  csv: "CSV",
  excel: "Excel",
  pdf: "PDF",
  doc: "Word/DOC",
};

/**
 * Persistent VOA Agent drawer with human-in-the-loop approval flow.
 */
export function VoaAgentDrawer() {
  const {
    voaOpen,
    setVoaOpen,
    profile,
    cashAccounts,
    ingredients,
    menus,
    recordExpense,
    notify,
  } = useApp();
  const navigate = useNavigate();

  const firstName = profile.ownerName?.trim().split(/\s+/)[0] || "Kak";
  const greetingText = `Halo ${firstName}! Saya VOA, asisten untuk ${profile.name}. Saya bisa menyiapkan draf pembelian bahan, biaya operasional, atau simulasi HPP. Semua perubahan data tetap menunggu persetujuanmu.`;

  const [prompt, setPrompt] = useState("");
  const [guardMessage, setGuardMessage] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<VoaAttachment[]>([]);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: "user" | "voa"; text: string; attachments?: VoaAttachment[] }>
  >([
    {
      role: "voa",
      text: greetingText,
    },
  ]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, []);

  // Keep initial greeting personalized whenever active user/business changes
  useEffect(() => {
    setChatHistory((prev) =>
      prev.length === 1 && prev[0]?.role === "voa" ? [{ role: "voa", text: greetingText }] : prev,
    );
  }, [greetingText]);

  const draftRef = useRef<DraftPlan | null>(null);
  const storeRef = useRef({ cashAccounts, ingredients, menus, partners: [] as Array<{ id: string }>, recordExpense });
  storeRef.current = { cashAccounts, ingredients, menus, partners: [], recordExpense };

  const limiterRef = useRef(createRateLimiter());
  const panelRef = useRef<ReturnType<typeof createPanel<DraftPlan>> | null>(null);
  const [panelState, setPanelState] = useState<ReturnType<ReturnType<typeof createPanel<DraftPlan>>["read"]>>({
    kind: "idle",
  });

  // Create fresh panel per mount so React 19 StrictMode double-mount never leaves a disposed instance (QA-05 fix)
  useEffect(() => {
    const buildPurchaseDraft = (qtyKg: number, totalRp: number, version = 1): DraftPlan => {
      const s = storeRef.current;
      const cash = s.cashAccounts[0];
      const gula = s.ingredients.find((i) => i.id === "ing_gula") ?? s.ingredients[0];
      const menu = s.menus[0];
      const qtyBase = Math.round(qtyKg * 1000);
      const ingName = gula?.name ?? "Bahan Baku";
      const baseUnit = gula?.baseUnit ?? "g";
      const basePrice = gula?.baseUnitPriceRp ?? 0;
      const stockBefore = gula?.stockBase ?? 0;
      const newUnitPrice = Number((totalRp / Math.max(1, qtyBase)).toFixed(4));
      const activeHpp = menu ? computeMenuHpp(menu, s.ingredients, "active") : null;
      const simHpp =
        menu && gula
          ? computeMenuHpp(menu, s.ingredients, "simulated", {
              overridePrices: { [gula.id]: newUnitPrice },
            })
          : null;

      return {
        id: draftRef.current?.id ?? "draft_01",
        version,
        status: "awaiting_approval",
        action: "prepare_purchase_draft",
        title: `Pembelian ${ingName}`,
        summary: `${qtyKg} kg senilai ${formatRupiah(totalRp)} (${formatRupiah(totalRp / qtyKg)}/kg)`,
        quantity: qtyKg,
        unit: "kg",
        amount_rp: totalRp,
        impact: {
          cash_before_rp: cash?.balanceRp ?? 0,
          cash_after_rp: (cash?.balanceRp ?? 0) - totalRp,
          stock_before_base: stockBefore,
          stock_after_base: stockBefore + qtyBase,
          stock_unit: baseUnit,
          ...(activeHpp && simHpp
            ? {
                active_hpp_rp: activeHpp.hppPerPortionRp,
                simulated_hpp_rp: simHpp.hppPerPortionRp,
                active_food_cost_pct: activeHpp.foodCostPct,
                simulated_food_cost_pct: simHpp.foodCostPct,
              }
            : {}),
          requires_separate_hpp_approval: Boolean(gula) && newUnitPrice !== basePrice,
        },
        steps: [
          {
            tool: "read_ingredients_stock",
            label: `Membaca stok & harga dasar ${ingName}`,
            source: "Database profil aktif",
            status: "done",
          },
          {
            tool: "simulate_hpp_food_cost",
            label: "Menghitung simulasi dampak HPP & food cost",
            source: "Kalkulator HPP",
            status: "done",
          },
        ],
        payload: {
          ingredient_id: gula?.id ?? "new_ingredient",
          supplier_id: "supplier_general",
          quantity: qtyKg,
          unit: "kg",
          total_price_rp: totalRp,
        },
      };
    };

    const mockClient = {
      async createDraft(rawPrompt: string): Promise<DraftPlan> {
        await new Promise((r) => setTimeout(r, 320));
        const lower = rawPrompt.toLowerCase();
        const isExpense =
          lower.includes("listrik") ||
          lower.includes("gas") ||
          lower.includes("biaya") ||
          lower.includes("pengeluaran") ||
          lower.includes("air") ||
          lower.includes("sewa");

        if (isExpense) {
          const s = storeRef.current;
          const cash = s.cashAccounts[0];
          const numMatch = rawPrompt.match(/(\d[\d.]*)/);
          const amount = numMatch ? Number(numMatch[1].replace(/\./g, "")) : 85000;
          const draft: DraftPlan = {
            id: `draft_exp_${Date.now()}`,
            version: 1,
            status: "awaiting_approval",
            action: "prepare_expense_draft",
            title: "Biaya Operasional",
            summary: `${rawPrompt.trim()} (${formatRupiah(amount)})`,
            amount_rp: amount,
            impact: {
              cash_before_rp: cash?.balanceRp ?? 0,
              cash_after_rp: (cash?.balanceRp ?? 0) - amount,
              requires_separate_hpp_approval: false,
            },
            steps: [
              {
                tool: "prepare_expense_draft",
                label: "Menyusun draf pengeluaran operasional",
                source: cash?.name ?? "Kas Utama",
                status: "done",
              },
            ],
            payload: { title: rawPrompt.trim(), amount_rp: amount },
          };
          draftRef.current = draft;
          return draft;
        }

        const draft = buildPurchaseDraft(10, 175000, 1);
        draftRef.current = draft;
        return draft;
      },

      async reviseDraft(draftId: string, version: number, patch: Record<string, unknown>): Promise<DraftPlan> {
        await new Promise((r) => setTimeout(r, 260));
        const prev = draftRef.current;
        if (!prev || prev.id !== draftId) {
          throw { envelope: { code: "CONFLICT_VERSION" } };
        }
        if (prev.action === "prepare_purchase_draft") {
          const qty = typeof patch.quantity === "number" ? patch.quantity : prev.quantity ?? 10;
          const amt = typeof patch.amount_rp === "number" ? patch.amount_rp : prev.amount_rp;
          const next = buildPurchaseDraft(qty, amt, version + 1);
          draftRef.current = next;
          return next;
        }
        const amt = typeof patch.amount_rp === "number" ? patch.amount_rp : prev.amount_rp;
        const cash = storeRef.current.cashAccounts[0];
        const next: DraftPlan = {
          ...prev,
          version: version + 1,
          amount_rp: amt,
          summary: `${prev.title} direvisi menjadi ${formatRupiah(amt)}`,
          impact: { ...prev.impact, cash_after_rp: (cash?.balanceRp ?? 0) - amt },
        };
        draftRef.current = next;
        return next;
      },

      async approveDraft(draft: DraftPlan): Promise<{ message: string; draft: DraftPlan }> {
        await new Promise((r) => setTimeout(r, 320));
        const s = storeRef.current;
        const cash = s.cashAccounts[0];
        if (draft.action === "prepare_purchase_draft") {
          const qtyKg = draft.quantity ?? 10;
          const firstIng = s.ingredients.find((i) => i.id === "ing_gula") ?? s.ingredients[0];
          const res = s.recordExpense({
            kind: firstIng ? "purchase" : "operational",
            title: `${draft.title} (${qtyKg} kg via VOA)`,
            amountRp: draft.amount_rp,
            accountId: cash?.id ?? "cash_kas_utama",
            date: todayIso(),
            ingredientId: firstIng?.id,
            qtyBase: firstIng ? Math.round(qtyKg * 1000) : undefined,
            source: "AI",
          });
          if (!res.ok) throw new Error(res.message);
        } else {
          const res = s.recordExpense({
            kind: "operational",
            title: draft.summary,
            amountRp: draft.amount_rp,
            accountId: cash?.id ?? "cash_kas_utama",
            date: todayIso(),
            source: "AI",
          });
          if (!res.ok) throw new Error(res.message);
        }
        const approved: DraftPlan = { ...draft, status: "approved" };
        draftRef.current = null;
        return {
          message: "Transaksi berhasil disimpan sekali. Kas dan stok telah diperbarui.",
          draft: approved,
        };
      },

      async cancelDraft(): Promise<{ message: string }> {
        await new Promise((r) => setTimeout(r, 180));
        draftRef.current = null;
        return { message: "Rencana dibatalkan. Saldo kas, stok, dan harga dasar HPP tidak berubah." };
      },
    };

    const instance = createPanel(mockClient, async () => {
      // Mock store updates synchronously and reactively across all menus.
    });
    panelRef.current = instance;
    setPanelState(instance.read());
    const unsub = instance.subscribe(() => {
      setPanelState(instance.read());
    });
    return () => {
      unsub();
      instance.dispose();
      panelRef.current = null;
    };
  }, []);

  // Auto-scroll to latest message or ApprovalPanel
  useEffect(() => {
    if (voaOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [voaOpen, chatHistory, panelState]);

  function handlePickFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setGuardMessage("");
    const next: VoaAttachment[] = [];
    for (const file of Array.from(fileList)) {
      const kind = detectAttachmentKind(file);
      if (!kind) {
        setGuardMessage(
          `Format "${file.name}" belum didukung. Gunakan CSV, Gambar, PDF, DOC/DOCX, atau Excel.`,
        );
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setGuardMessage(`Ukuran "${file.name}" melebihi 10 MB.`);
        continue;
      }
      let previewUrl: string | undefined;
      if (kind === "image") {
        previewUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(previewUrl);
      }
      next.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        sizeBytes: file.size,
        kind,
        previewUrl,
      });
    }
    if (next.length > 0) {
      setPendingAttachments((prev) => [...prev, ...next].slice(0, 5));
    }
  }

  function removePendingAttachment(id: string) {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleSend(text: string) {
    setGuardMessage("");
    const hasFiles = pendingAttachments.length > 0;
    const rawText =
      text.trim() ||
      (hasFiles
        ? `Analisis lampiran: ${pendingAttachments
            .map((a) => `${a.name} (${KIND_LABEL[a.kind]})`)
            .join(", ")}`
        : "");

    const sanitized = checkChatInput(rawText);
    if (!sanitized.ok) {
      setGuardMessage(sanitized.reason);
      return;
    }
    const rate = limiterRef.current.check(sanitized.text);
    if (!rate.ok) {
      setGuardMessage(rate.reason);
      return;
    }
    const redacted = redactPii(sanitized.text);
    const attached = [...pendingAttachments];
    setChatHistory((prev) => [...prev, { role: "user", text: redacted, attachments: attached }]);
    setPrompt("");
    setPendingAttachments([]);

    if (attached.length > 0) {
      const summaryLabels = attached.map((a) => `${KIND_LABEL[a.kind]} "${a.name}"`).join(", ");
      const hasSheet = attached.some((a) => a.kind === "csv" || a.kind === "excel");
      const hasImageOrPdf = attached.some((a) => a.kind === "image" || a.kind === "pdf");
      const detectedMsg = hasSheet
        ? `Saya menerima berkas spreadsheet ${summaryLabels}. Sistem siap memetakan kolom untuk draf impor transaksi/bahan. Berikut pratinjau draf aman untuk Anda periksa terlebih dahulu.`
        : hasImageOrPdf
          ? `Saya menerima ${summaryLabels}. Berkas siap dibaca sebagai draf bukti/bon pembelian atau tagihan. Silakan tinjau & setujui pratinjau dampak di bawah sebelum disimpan.`
          : `Saya menerima dokumen ${summaryLabels}. Saya siapkan draf pencatatan berdasarkan isi permintaan untuk Anda konfirmasi terlebih dahulu.`;
      setChatHistory((prev) => [...prev, { role: "voa", text: detectedMsg }]);
    }

    await panelRef.current?.start(redacted);
  }

  function handleSelectCandidate(c: ClarificationCandidate) {
    notify("info", "Kandidat dipilih", c.label);
  }

  if (!voaOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--invoa-border)] bg-[var(--invoa-bg)] shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--invoa-border)] bg-[var(--invoa-surface)] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center overflow-visible rounded-2xl bg-[#EEF2FF] p-1 ring-1 ring-cobalt/20 dark:bg-cobalt/20 dark:ring-skyGlow/30">
              <img
                src="/assets/voa-mascot/voa-head-icon.png"
                alt="VOA AI"
                className="h-9 w-9 object-contain"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--invoa-surface)] bg-emerald-400" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold">VOA AI Agent</h2>
              <p className="text-[11px] text-[var(--invoa-muted)]">
                Asisten AI • Siaga
              </p>
            </div>
          </div>
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[var(--invoa-surface-alt)]"
            onClick={() => setVoaOpen(false)}
            aria-label="Tutup panel VOA"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-2.5">
            {chatHistory.map((m, idx) =>
              m.role === "user" ? (
                <div
                  key={idx}
                  className="ml-10 rounded-xl rounded-br-sm bg-cobalt px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-sm"
                >
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2 space-y-1.5">
                      {m.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-lg bg-white/15 px-2 py-1.5 text-[11px]"
                        >
                          {att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="h-8 w-8 shrink-0 rounded object-cover"
                            />
                          ) : (
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white/20">
                              <FileText className="h-3.5 w-3.5 text-white" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{att.name}</p>
                            <p className="text-[10px] opacity-80">
                              {KIND_LABEL[att.kind]} • {formatFileSize(att.sizeBytes)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <p>{m.text}</p>
                </div>
              ) : (
                <div key={idx} className="mr-4 flex items-start gap-2">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] p-0.5 ring-1 ring-cobalt/15 dark:bg-cobalt/20">
                    <img
                      src="/assets/voa-mascot/voa-head-icon.png"
                      alt="VOA"
                      className="h-6 w-6 object-contain"
                    />
                  </div>
                  <div className="rounded-2xl rounded-tl-sm border border-[var(--invoa-border)] bg-[var(--invoa-surface)] px-3.5 py-2.5 text-xs leading-relaxed shadow-sm">
                    {m.text}
                  </div>
                </div>
              ),
            )}
          </div>

          {/* Real ApprovalPanel */}
          <div className="hitl-scope">
            <ApprovalPanel
              state={panelState}
              onApprove={(d) => panelRef.current?.onApprove(d)}
              onRevise={(d, p) => panelRef.current?.onRevise(d, p)}
              onCancel={(d) => panelRef.current?.onCancel(d)}
              onSelectCandidate={handleSelectCandidate}
              onRetry={() => panelRef.current?.onRetry()}
              onOpenManualForm={() => {
                setVoaOpen(false);
                navigate("/app/expenses");
              }}
            />
          </div>
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(prompt);
          }}
          className="border-t border-[var(--invoa-border)] bg-[var(--invoa-surface)] p-3"
        >
          {guardMessage && (
            <p className="mb-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
              {guardMessage}
            </p>
          )}

          {pendingAttachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)] py-1 pl-1.5 pr-1 text-[11px]"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-6 w-6 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <AttachmentIcon kind={att.kind} />
                  )}
                  <span className="max-w-[140px] truncate font-semibold">{att.name}</span>
                  <span className="text-[10px] text-[var(--invoa-muted)]">
                    {formatFileSize(att.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePendingAttachment(att.id)}
                    aria-label={`Hapus lampiran ${att.name}`}
                    className="rounded p-0.5 text-[var(--invoa-muted)] hover:bg-[var(--invoa-surface)] hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS.join(",")}
            className="hidden"
            onChange={(e) => {
              handlePickFiles(e.target.files);
              e.target.value = "";
            }}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="invoa-btn invoa-btn-secondary shrink-0 px-2.5"
              title="Lampirkan CSV, Gambar, PDF, DOC, atau Excel"
              aria-label="Lampirkan berkas"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tulis pesan atau lampirkan berkas..."
              className="invoa-input min-w-0 flex-1"
            />
            <button
              type="submit"
              className="invoa-btn invoa-btn-primary shrink-0 px-3"
              disabled={
                (!prompt.trim() && pendingAttachments.length === 0) ||
                panelState.kind === "loading" ||
                panelState.kind === "saving"
              }
              aria-label="Kirim ke VOA"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[10px] text-[var(--invoa-muted)]">
            Mendukung: CSV, Gambar, PDF, DOC/DOCX, dan Excel (maks. 10 MB)
          </p>
        </form>
      </div>
    </div>
  );
}
