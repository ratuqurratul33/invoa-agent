import { sharedMessages } from "./messages.ts";
import type {
  AgentDraftResponse,
  DraftImpact,
  ToolStep,
  ApiErrorEnvelope,
  ErrorCode,
  PanelState,
} from "../../agent-security/web/src/types.ts";
import type { Change } from "./data.ts";

const actions = {
  prepare_purchase_draft: "purchase",
  prepare_expense_draft: "expense",
  prepare_invoice_draft: "invoice",
  prepare_cash_sale_draft: "cashSale",
} as const satisfies Record<string, Change>;

type Draft = {
  id: string;
  version: number;
  status: string;
  action: keyof typeof actions;
  impact: Partial<DraftImpact> & Pick<DraftImpact, "cash_before_rp" | "cash_after_rp">;
  steps: ToolStep[];
  unit?: string;
  quantity?: number;
  title: string;
  summary: string;
  amount_rp: number;
};
type Patch = { quantity?: number; amount_rp?: number; note?: string };

type Answer = Extract<AgentDraftResponse, { kind: "answer" }>;
type Clarify = Extract<AgentDraftResponse, { kind: "clarify" }>;
type Creation<D> = D | { kind: "draft"; draft: D } | Clarify | Answer;
type Client<D extends Draft> = {
  createDraft(prompt: string): Promise<Creation<D>>;
  reviseDraft(id: string, version: number, patch: Patch): Promise<D>;
  approveDraft(draft: D): Promise<{ message: string; draft: D }>;
  cancelDraft(draft: D): Promise<{ message: string }>;
};
type State<D> =
  | { kind: "idle" }
  | { kind: "loading"; label: string }
  | { kind: "awaiting_approval" | "saving"; draft: D }
  | { kind: "success" | "expired"; message: string; draft: D }
  | { kind: "cancelled"; message: string }
  | Answer
  | Extract<PanelState, { kind: "clarifying" | "error" }>;

function validSteps(steps: ToolStep[]) {
  return (
    Array.isArray(steps) &&
    steps.every(
      (step) =>
        typeof step?.label === "string" &&
        typeof step.tool === "string" &&
        typeof step.source === "string" &&
        (step.status === "done" || step.status === "error"),
    )
  );
}

// The PR #17 client casts remote JSON to DraftPlan. Check what ApprovalPanel renders.
function renderable(draft: Draft) {
  return (
    typeof draft?.id === "string" &&
    /^[\x21-\x7e]{1,128}$/.test(`${draft.id}:v${draft.version}`) &&
    draft.id.length > 0 &&
    Number.isSafeInteger(draft.version) &&
    draft.version > 0 &&
    Object.hasOwn(actions, draft.action) &&
    typeof draft.title === "string" &&
    typeof draft.summary === "string" &&
    Number.isSafeInteger(draft.amount_rp) &&
    draft.amount_rp > 0 &&
    (draft.quantity === undefined || (Number.isFinite(draft.quantity) && draft.quantity > 0)) &&
    (draft.unit === undefined || typeof draft.unit === "string") &&
    Number.isSafeInteger(draft.impact?.cash_before_rp) &&
    Number.isSafeInteger(draft.impact?.cash_after_rp) &&
    (draft.impact.stock_unit === undefined || typeof draft.impact.stock_unit === "string") &&
    (draft.impact.requires_separate_hpp_approval === undefined ||
      typeof draft.impact.requires_separate_hpp_approval === "boolean") &&
    [
      draft.impact.stock_before_base,
      draft.impact.stock_after_base,
      draft.impact.active_food_cost_pct,
      draft.impact.simulated_food_cost_pct,
    ].every((n) => n === undefined || Number.isFinite(n)) &&
    [draft.impact.active_hpp_rp, draft.impact.simulated_hpp_rp].every(
      (n) => n === undefined || Number.isSafeInteger(n),
    ) &&
    validSteps(draft.steps)
  );
}

const descriptions: Record<ErrorCode, string> = {
  ...sharedMessages,
  UNAUTHENTICATED: "Sesi berakhir. Masuk kembali.",
  INVALID_INPUT: "Periksa data dan buat ulang draf.",
  AMBIGUOUS_ENTITY: "Sebutkan nama yang lebih spesifik.",
  NOT_FOUND: "Data tidak ditemukan. Muat ulang daftar.",
  INSUFFICIENT_BALANCE: "Saldo tidak mencukupi. Periksa tempat kas.",
  INTERNAL_ERROR: "Periksa status draf sebelum mencoba lagi.",
};

function panelError(error: unknown, saving: boolean): ApiErrorEnvelope {
  const env = (error as { envelope?: Partial<ApiErrorEnvelope> } | null)?.envelope;
  const code =
    typeof env?.code === "string" && Object.hasOwn(descriptions, env.code)
      ? env.code
      : "INTERNAL_ERROR";
  const recoverable =
    env?.recoverable !== false &&
    ["RATE_LIMITED", "MODEL_UNAVAILABLE", "INTERNAL_ERROR"].includes(code);
  if (saving && (code === "MODEL_UNAVAILABLE" || code === "INTERNAL_ERROR")) {
    return {
      code: "INTERNAL_ERROR",
      message:
        "Hasil persetujuan belum diketahui. Periksa status transaksi sebelum mengulangi persetujuan yang sama.",
      recoverable,
    };
  }
  return { code, message: descriptions[code], recoverable };
}

export function createPanel<D extends Draft>(
  client: Client<D>,
  refresh: (change: Change) => Promise<void>,
) {
  let state: State<D> = { kind: "idle" };
  let prompt = "";
  let disposed = false;
  let retry: (() => Promise<void>) | undefined;
  const listeners = new Set<() => void>();

  function publish(next: State<D>) {
    if (disposed) return;
    state = next;
    listeners.forEach((notify) => notify());
  }

  function current(draft: D) {
    return state.kind === "awaiting_approval" &&
      state.draft.id === draft.id &&
      state.draft.version === draft.version
      ? state.draft
      : undefined;
  }

  function preview(draft: D, previous?: D): State<D> {
    if (
      !renderable(draft) ||
      draft.status !== "awaiting_approval" ||
      (previous &&
        (draft.action !== previous.action ||
          draft.id !== previous.id ||
          draft.version <= previous.version))
    ) {
      throw new Error("Invalid draft response");
    }
    return { kind: "awaiting_approval", draft };
  }

  async function run(task: () => Promise<State<D>>, draft?: D, saving = false): Promise<void> {
    if (disposed || state.kind === "loading" || state.kind === "saving") return;
    retry = undefined;
    publish(
      saving && draft ? { kind: "saving", draft } : { kind: "loading", label: "Memproses draft…" },
    );
    let next: State<D>;
    try {
      next = await task();
    } catch (error) {
      if (disposed) return;
      const failure = panelError(error, saving);
      const { code } = failure;
      if (code === "CONFLICT_VERSION" && draft) {
        retry = () => start(prompt);
        publish({
          kind: "expired",
          draft,
          message: "Periksa ulang data dan perubahan sebelum menyimpan.",
        });
        return;
      }
      if (failure.recoverable) retry = () => run(task, draft, saving);
      publish({ kind: "error", error: failure });
      return;
    }
    if (disposed) return;
    publish(next);
    // A refresh failure must never offer a second write.
    if (next.kind === "success") await refresh(actions[next.draft.action]);
  }

  function creation(result: Creation<D>): State<D> {
    // The published 200 example predates tagged responses.
    if (!("kind" in result)) return preview(result);
    switch (result.kind) {
      case "draft":
        return preview(result.draft);
      case "clarify": {
        const { question, candidates } = result;
        if (
          typeof question !== "string" ||
          !question.trim() ||
          question.length > 240 ||
          !Array.isArray(candidates) ||
          candidates.length > 8 ||
          !candidates.every(
            (c) =>
              typeof c?.id === "string" &&
              c.id.trim() &&
              typeof c.label === "string" &&
              c.label.trim() &&
              (c.meta === undefined || typeof c.meta === "string"),
          )
        )
          break;
        return { kind: "clarifying", question, candidates };
      }
      case "answer": {
        const { answer, sources, steps } = result;
        if (
          typeof answer !== "string" ||
          !answer.trim() ||
          (sources !== undefined &&
            (!Array.isArray(sources) || !sources.every((v) => typeof v === "string"))) ||
          (steps !== undefined && !validSteps(steps))
        )
          break;
        return { kind: "answer", answer, ...(sources && { sources }), ...(steps && { steps }) };
      }
    }
    throw new Error("Invalid agent response");
  }

  async function start(text: string) {
    if (!text.trim() || disposed || ["loading", "saving", "awaiting_approval"].includes(state.kind))
      return;
    prompt = text;
    return run(async () => creation(await client.createDraft(text)));
  }

  return {
    start,
    read: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    async onApprove(selected: D) {
      const draft = current(selected);
      if (!draft) return;
      return run(
        async () => {
          const result = await client.approveDraft(draft);
          if (
            !renderable(result.draft) ||
            result.draft.version < draft.version ||
            typeof result.message !== "string" ||
            result.draft.id !== draft.id ||
            result.draft.action !== draft.action ||
            result.draft.status !== "approved"
          )
            throw new Error("Invalid approval response");
          return { kind: "success", message: result.message, draft: result.draft };
        },
        draft,
        true,
      );
    },
    async onRevise(selected: D, patch: Patch) {
      const draft = current(selected);
      if (!draft) return;
      return run(
        async () => preview(await client.reviseDraft(draft.id, draft.version, patch), draft),
        draft,
      );
    },
    async onCancel(selected: D) {
      const draft = current(selected);
      if (!draft) return;
      return run(async () => {
        const { message } = await client.cancelDraft(draft);
        if (typeof message !== "string") throw new Error("Invalid cancellation response");
        return { kind: "cancelled", message };
      }, draft);
    },
    onRetry: () => retry?.(),
    dispose() {
      retry = undefined;
      prompt = "";
      disposed = true;
      state = { kind: "idle" };
      listeners.forEach((notify) => notify());
      listeners.clear();
    },
  };
}
