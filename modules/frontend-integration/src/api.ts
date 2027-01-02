import { sharedMessages } from "./messages.ts";

type Decode<T> = (body: unknown) => T;
export type ApiConfig = {
  baseUrl: string;
  getToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const messages = {
  ...sharedMessages,
  DUPLICATE_RECEIPT: "Nomor bon sudah digunakan untuk supplier ini. Periksa daftar pembelian.",
  OCR_UNAVAILABLE: "Pembaca bon belum tersedia. Gunakan input manual.",
  NEEDS_CORRECTION: "Periksa kembali data dan akun kas yang dipilih.",
  CAMPAIGN_OVERLAP: "Periode campaign untuk menu ini bertabrakan. Pilih tanggal lain atau nonaktifkan promo sebelumnya.",
  UNAUTHENTICATED: "Sesi berakhir. Silakan masuk kembali.",
  INSUFFICIENT_BALANCE: "Saldo kas tidak cukup.",
  AMBIGUOUS_ENTITY: "Data ambigu. Pilih item yang lebih spesifik.",
  SERVICE_UNAVAILABLE: "Layanan sementara tidak tersedia. Coba lagi nanti.",
  NOT_FOUND: "Data tidak ditemukan. Muat ulang halaman.",
  INVALID_INPUT: "Periksa data yang dikirim.",
  INVALID_RESPONSE: "Respons server tidak sesuai. Periksa status transaksi.",
  TIMEOUT: "Waktu tunggu habis. Periksa status transaksi sebelum mencoba lagi.",
  NETWORK: "Koneksi terputus. Periksa status transaksi sebelum mencoba lagi.",
  INTERNAL_ERROR: "Permintaan gagal diproses.",
};

export class ApiFailure extends Error {
  readonly code: keyof typeof messages;
  readonly requestId?: string;
  constructor(code: keyof typeof messages, requestId?: string) {
    super(messages[code]);
    this.requestId = requestId;
    this.code = code;
  }
}

const aliases = new Map<string, keyof typeof messages>([
  ["AUTH_INVALID", "UNAUTHENTICATED"],
  ["AUTH_EXPIRED", "UNAUTHENTICATED"],
  ["FORBIDDEN", "FORBIDDEN_PROFILE"],
  ["VALIDATION_ERROR", "INVALID_INPUT"],
  ["DATA_UNAVAILABLE", "NOT_FOUND"],
  ["AMBIGUOUS_DATA", "AMBIGUOUS_ENTITY"],
  ["RECIPE_REQUIRED", "INVALID_INPUT"],
  ["UNIT_MISMATCH", "INVALID_INPUT"],
  ["INVALID_PRICE", "INVALID_INPUT"],
  ["IN_USE", "INVALID_INPUT"],
  ["STALE_DATA", "CONFLICT_VERSION"],
  ["PLAN_EXPIRED", "CONFLICT_VERSION"],
  ["INSUFFICIENT_CASH", "INSUFFICIENT_BALANCE"],
  ["AI_UNAVAILABLE", "MODEL_UNAVAILABLE"],
]);

async function failure(response: Response) {
  const body = await response.json().catch(() => null);
  const id = body?.request_id;
  const requestId = typeof id === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(id) ? id : undefined;
  if (response.status === 401) return new ApiFailure("UNAUTHENTICATED", requestId);
  if (response.status === 403) return new ApiFailure("FORBIDDEN_PROFILE", requestId);
  const code = body?.errors?.[0]?.code ?? body?.code;
  if (response.status === 503 && code === "DATA_UNAVAILABLE")
    return new ApiFailure("SERVICE_UNAVAILABLE", requestId);
  const normalized =
    typeof code === "string" && Object.hasOwn(messages, code)
      ? (code as keyof typeof messages)
      : (aliases.get(code) ?? "INTERNAL_ERROR");
  return new ApiFailure(normalized, requestId);
}

export function createApi({ baseUrl, getToken, fetchImpl = fetch, timeoutMs = 30000 }: ApiConfig) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
    throw new ApiFailure("INVALID_INPUT");
  const base = new URL(baseUrl);
  if (
    base.protocol !== "https:" &&
    !(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
  ) {
    throw new ApiFailure("INVALID_INPUT");
  }

  async function request<T>(
    path: string,
    init: RequestInit,
    read: (response: Response) => Promise<T>,
    key?: string,
  ) {
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
      throw new ApiFailure("INVALID_INPUT");
    }
    const url = new URL(path, base);
    if (url.origin !== base.origin) throw new ApiFailure("INVALID_INPUT");
    const token = await getToken();
    if (!token?.trim()) throw new ApiFailure("UNAUTHENTICATED");
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (typeof init.body === "string") headers.set("Content-Type", "application/json");
    if (key !== undefined) {
      if (!/^[\x21-\x7e]{1,128}$/.test(key)) throw new ApiFailure("INVALID_INPUT");
      headers.set("Idempotency-Key", key);
    }
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    let response: Response | undefined;
    try {
      signal.throwIfAborted();
      response = await fetchImpl(url.href, {
        ...init,
        signal,
        headers,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      if (!response.ok) throw await failure(response);
      return await read(response);
    } catch (error) {
      if (init.signal?.aborted) throw init.signal.reason;
      if (deadline.aborted) throw new ApiFailure("TIMEOUT");
      if (error instanceof ApiFailure) throw error;
      throw new ApiFailure(response ? "INVALID_RESPONSE" : "NETWORK");
    }
  }

  function json<T>(path: string, init: RequestInit, decode: Decode<T>, key?: string) {
    return request(
      path,
      init,
      async (response) => decode(response.status === 204 ? null : await response.json()),
      key,
    );
  }

  return {
    read<T>(path: string, decode: Decode<T>, signal?: AbortSignal) {
      return json(path, { method: "GET", signal }, decode);
    },
    post<T>(
      path: string,
      payload: FormData | Record<string, unknown>,
      decode: Decode<T>,
      key?: string,
    ) {
      const body = payload instanceof FormData ? payload : JSON.stringify(payload);
      return json(path, { method: "POST", body }, decode, key);
    },
    patch<T>(path: string, payload: Record<string, unknown>, decode: Decode<T>, key: string) {
      return json(path, { method: "PATCH", body: JSON.stringify(payload) }, decode, key);
    },
    async confirm<T>(path: string, ref: { id: string; version: number }, decode: Decode<T>) {
      if (!ref.id.trim() || !Number.isSafeInteger(ref.version) || ref.version < 1) {
        throw new ApiFailure("INVALID_INPUT");
      }
      const body = JSON.stringify({ expected_version: ref.version });
      return json(path, { method: "POST", body }, decode, `${ref.id}:v${ref.version}`);
    },
    async csv(path: string, signal?: AbortSignal) {
      return request(path, { method: "GET", signal }, async (response) => {
        const blob = await response.blob();
        if (blob.type.split(";")[0] !== "text/csv") throw new ApiFailure("INVALID_RESPONSE");
        return blob;
      });
    },
    async pdf(path: string, signal?: AbortSignal, filename?: (name: string) => void) {
      return request(path, { method: "GET", signal }, async (response) => {
        const blob = await response.blob();
        if (
          blob.type.split(";")[0] !== "application/pdf" ||
          (await blob.slice(0, 5).text()) !== "%PDF-"
        ) {
          throw new ApiFailure("INVALID_RESPONSE");
        }
        const name = response.headers.get("Content-Disposition")?.match(/filename="([A-Za-z0-9_ -]+\.pdf)"/i)?.[1];
        if (name) filename?.(name);
        return blob;
      });
    },
  };
}
