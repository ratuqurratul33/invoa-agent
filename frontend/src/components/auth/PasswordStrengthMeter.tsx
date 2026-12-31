import { Check, ShieldCheck, X } from "lucide-react";

export interface PasswordRule {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
}

export interface PasswordEvaluation {
  rules: PasswordRule[];
  passedCount: number;
  isStrong: boolean;
  level: "empty" | "weak" | "fair" | "good" | "strong";
  label: string;
  barColor: string;
  textColor: string;
  percentage: number;
}

const COMMON_WEAK_TOKENS = ["123456", "password", "qwerty", "admin", "invoa", "abc123"];

export function evaluatePassword(password: string, email?: string): PasswordEvaluation {
  const emailPrefix = email ? email.split("@")[0]?.trim().toLowerCase() : "";
  const lower = password.toLowerCase();

  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  const noSpaces = password.length > 0 && !/\s/.test(password);
  const notPredictable =
    password.length > 0 &&
    !COMMON_WEAK_TOKENS.some((t) => lower.includes(t)) &&
    (!emailPrefix || emailPrefix.length < 3 || !lower.includes(emailPrefix));

  const rules: PasswordRule[] = [
    {
      id: "length",
      label: "Minimal 8 karakter",
      detail: password.length >= 12 ? "Sangat baik (12+ karakter)" : "Disarankan 12+ karakter",
      passed: hasMinLength,
    },
    {
      id: "upper",
      label: "Huruf besar (A–Z)",
      detail: "Minimal 1 huruf kapital",
      passed: hasUpper,
    },
    {
      id: "lower",
      label: "Huruf kecil (a–z)",
      detail: "Minimal 1 huruf kecil",
      passed: hasLower,
    },
    {
      id: "number",
      label: "Angka (0–9)",
      detail: "Minimal 1 digit angka",
      passed: hasNumber,
    },
    {
      id: "special",
      label: "Karakter khusus (!@#$%&*)",
      detail: "Simbol selain huruf & angka",
      passed: hasSpecial,
    },
    {
      id: "safe",
      label: "Tanpa spasi & tidak mudah ditebak",
      detail: "Hindari nama email, '123456', 'password'",
      passed: noSpaces && notPredictable,
    },
  ];

  const passedCount = rules.filter((r) => r.passed).length;

  if (!password) {
    return {
      rules,
      passedCount: 0,
      isStrong: false,
      level: "empty",
      label: "Belum diisi",
      barColor: "bg-white/15",
      textColor: "text-slate-400",
      percentage: 0,
    };
  }

  if (passedCount <= 2) {
    return {
      rules,
      passedCount,
      isStrong: false,
      level: "weak",
      label: "Lemah",
      barColor: "bg-rose-500",
      textColor: "text-rose-300",
      percentage: 25,
    };
  }

  if (passedCount <= 4) {
    return {
      rules,
      passedCount,
      isStrong: false,
      level: "fair",
      label: "Cukup",
      barColor: "bg-amber-400",
      textColor: "text-amber-300",
      percentage: 55,
    };
  }

  if (passedCount === 5) {
    return {
      rules,
      passedCount,
      isStrong: false,
      level: "good",
      label: "Hampir kuat",
      barColor: "bg-skyGlow",
      textColor: "text-skyGlow",
      percentage: 82,
    };
  }

  return {
    rules,
    passedCount,
    isStrong: true,
    level: "strong",
    label: password.length >= 12 ? "Sangat Kuat" : "Kuat",
    barColor: "bg-emerald-400",
    textColor: "text-emerald-300",
    percentage: 100,
  };
}

interface PasswordStrengthMeterProps {
  password: string;
  email?: string;
  variant?: "dark" | "surface";
}

export function PasswordStrengthMeter({
  password,
  email,
  variant = "dark",
}: PasswordStrengthMeterProps) {
  const result = evaluatePassword(password, email);
  const isSurface = variant === "surface";

  const labelTone = isSurface
    ? result.level === "empty"
      ? "text-[var(--invoa-muted)]"
      : result.level === "weak"
        ? "text-rose-600 dark:text-rose-300"
        : result.level === "fair"
          ? "text-amber-600 dark:text-amber-300"
          : result.level === "good"
            ? "text-cobalt dark:text-skyGlow"
            : "text-emerald-600 dark:text-emerald-300"
    : result.textColor;

  return (
    <div
      className={`mt-2.5 rounded-2xl border p-3.5 ${
        isSurface
          ? "border-[var(--invoa-border)] bg-[var(--invoa-surface-alt)]/70"
          : "border-white/10 bg-white/[0.04]"
      }`}
    >
      {/* Header + label */}
      <div className="flex items-center justify-between text-[11px]">
        <span
          className={`inline-flex items-center gap-1.5 font-semibold ${
            isSurface ? "text-[var(--invoa-text)]" : "text-slate-200"
          }`}
        >
          <ShieldCheck className={`h-3.5 w-3.5 ${isSurface ? "text-cobalt dark:text-skyGlow" : "text-skyGlow"}`} />
          Kekuatan Kata Sandi
        </span>
        <span className={`font-bold ${labelTone}`}>
          {result.label} ({result.passedCount}/6)
        </span>
      </div>

      {/* Segmented progress bar */}
      <div className="mt-2 grid grid-cols-6 gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <span
            key={idx}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              idx <= result.passedCount
                ? result.barColor
                : isSurface
                  ? "bg-[var(--invoa-border)]"
                  : "bg-white/10"
            }`}
          />
        ))}
      </div>

      {/* Detailed checklist */}
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {result.rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-[11px] transition-colors duration-200 ${
              rule.passed
                ? isSurface
                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-200"
                  : "bg-emerald-500/10 text-emerald-200"
                : isSurface
                  ? "text-[var(--invoa-muted)]"
                  : "text-slate-300"
            }`}
          >
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                rule.passed
                  ? isSurface
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                    : "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                  : password
                    ? "border-rose-400/60 bg-rose-500/10 text-rose-500 dark:text-rose-300"
                    : isSurface
                      ? "border-[var(--invoa-border)] text-[var(--invoa-muted)]"
                      : "border-white/20 text-slate-500"
              }`}
            >
              {rule.passed ? (
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              ) : (
                <X className="h-2.5 w-2.5 stroke-[2.5]" />
              )}
            </span>
            <span className="leading-tight">
              <strong className="block font-semibold">{rule.label}</strong>
              <span className="text-[10px] opacity-75">{rule.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
