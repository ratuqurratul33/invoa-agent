import {
  createApi,
  ApiFailure,
  type ApiConfig,
} from "../../../modules/frontend-integration/src/api.ts";
import { formatRupiah } from "../utils/format.ts";
import { z } from "zod";

export function data(body: unknown) {
  return z.object({ success: z.literal(true), data: z.unknown() }).parse(body).data;
}
const entity = (body: unknown) => z.record(z.string(), z.unknown()).parse(data(body));
export const segment = (id: string) => {
  if (!id.trim() || id === "." || id === "..") throw new ApiFailure("INVALID_INPUT");
  return encodeURIComponent(id);
};

export function expenseError(error: unknown, amount: number, balance?: number) {
  if (!(error instanceof ApiFailure) || error.code !== "INSUFFICIENT_BALANCE") return;
  const required = `Saldo tidak cukup. Dibutuhkan ${formatRupiah(amount)}.`;
  if (balance === undefined || balance >= amount) return required + " Periksa saldo terbaru.";
  return (
    required +
    ` Saldo terakhir ${formatRupiah(balance)}, selisih ${formatRupiah(amount - balance)}.`
  );
}

export function connect(config: ApiConfig) {
  const http = createApi(config);
  let active = false;
  const pending = new Map<
    string,
    {
      signature: string;
      key: string;
      payload: Record<string, unknown>;
    }
  >();
  async function write(
    path: string,
    input: Record<string, unknown>,
    method: "post" | "patch" = "post",
    stamp?: string,
    key?: string,
  ) {
    if (active) throw new ApiFailure("DUPLICATE_REQUEST");
    // A pending write only protects its own operation. CSV batches already have stable keys.
    const operation = JSON.stringify([path, method, key]);
    const uncertain = pending.get(operation);
    const signature = JSON.stringify([path, method, input]);
    if (uncertain && uncertain.signature !== signature) throw new ApiFailure("DUPLICATE_REQUEST");
    const request = uncertain ?? {
      signature,
      key: key ?? crypto.randomUUID(),
      payload: stamp ? { ...input, [stamp]: new Date().toISOString() } : input,
    };
    active = true;
    try {
      const result = await http[method]("/api/v1/" + path, request.payload, entity, request.key);
      pending.delete(operation);
      return result;
    } catch (e) {
      if (
        !(e instanceof ApiFailure) ||
        ["NETWORK", "TIMEOUT", "INVALID_RESPONSE", "INTERNAL_ERROR"].includes(e.code)
      )
        pending.set(operation, request);
      // A rejected retry (e.g. identity unavailable) cannot establish whether
      // the original write committed. Keep any existing entry until success.
      throw e;
    } finally {
      active = false;
    }
  }
  return {
    http,
    write,
    async approveBasePrice(menuId: string | undefined, ingredientId: string, version?: number) {
      if (!menuId || !ingredientId.trim() || !version || !Number.isSafeInteger(version) || version < 1)
        throw new ApiFailure("CONFLICT_VERSION");
      return write("menus/" + segment(menuId) + "/hpp-approval", {
        approval_type: "base_price",
        ingredient_id: ingredientId,
        expected_version: version,
      });
    },
    pay: (id: string, account: string, method: string) =>
      write(
        "invoices/" + segment(id) + "/payment",
        { cash_account_id: account, payment_method: method },
        "post",
        "paid_at",
      ),
  };
}
export type Backend = ReturnType<typeof connect>;
