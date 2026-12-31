export function checkDeployment(env) {
  const allowed = new Set(["VITE_API_BASE_URL", "VITE_CLERK_PUBLISHABLE_KEY", "VITE_APP_ENV"]);
  if (Object.keys(env).some(name => name.startsWith("VITE_") && !allowed.has(name))) {
    throw Error("Variabel VITE_ di luar daftar publik. Periksa konfigurasi frontend.");
  }
  const { VERCEL_ENV: target, VITE_APP_ENV: mode, VITE_API_BASE_URL: api,
    VITE_CLERK_PUBLISHABLE_KEY: key } = env;
  if (target === "preview" && mode === "demo" && !api && !key) return mode;
  if (!["preview", "production"].includes(target) || target !== mode) {
    throw Error("Periksa VERCEL_ENV dan VITE_APP_ENV. Demo hanya untuk preview eksplisit.");
  }
  const url = URL.parse(api);
  if (!url || url.protocol !== "https:" || (api !== url.origin && api !== url.origin + "/")) {
    throw Error("VITE_API_BASE_URL harus berupa origin HTTPS tanpa kredensial atau path.");
  }
  if (!(target === "production" ? /^pk_live_[A-Za-z0-9_-]+$/ : /^pk_test_[A-Za-z0-9_-]+$/).test(key)) {
    throw Error("Publishable key Clerk belum sesuai dengan target deployment.");
  }
  return mode;
}
