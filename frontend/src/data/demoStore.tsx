import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type {
  AuditLog,
  AuditSource,
  BusinessProfile,
  Campaign,
  CashAccount,
  CashMovement,
  ExpenseRecord,
  Ingredient,
  Invoice,
  InvoiceLine,
  MenuItem,
  Partner,
  PriceHistoryItem,
  Receipt,
  StockMovement,
  ToastItem,
  UiMode,
} from "../types/domain";
import { todayIso, uid } from "../utils/format";

export interface RegisteredAccount {
  id: string;
  fullName: string;
  businessName: string;
  email: string;
  password: string;
  createdAt: string;
}

interface WorkspaceData {
  profile: BusinessProfile;
  partners: Partner[];
  cashAccounts: CashAccount[];
  cashMovements: CashMovement[];
  ingredients: Ingredient[];
  priceHistory: PriceHistoryItem[];
  stockMovements: StockMovement[];
  menus: MenuItem[];
  campaigns: Campaign[];
  invoices: Invoice[];
  receipts: Receipt[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLog[];
}

const ACCOUNTS_KEY = "invoa_accounts_v1";
const SESSION_KEY = "invoa_session_email_v1";

function workspaceKey(email: string) {
  return `invoa_workspace_v1_${email.trim().toLowerCase()}`;
}

function readAccounts(): RegisteredAccount[] {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: RegisteredAccount[]) {
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
}

function createEmptyWorkspace(
  businessName = "Ruang Usaha",
  ownerName = "Pemilik",
  profileId = "profile_default",
): WorkspaceData {
  const now = new Date().toISOString();
  return {
    profile: {
      id: profileId,
      name: businessName,
      ownerName,
      currency: "IDR",
      taxEnabled: false,
      taxPct: 11,
    },
    partners: [],
    cashAccounts: [
      { id: "cash_kas_utama", name: "Kas Utama", type: "cash", balanceRp: 0, active: true },
      { id: "cash_rekening_bank", name: "Rekening Bank", type: "bank", balanceRp: 0, active: true },
    ],
    cashMovements: [],
    ingredients: [],
    priceHistory: [],
    stockMovements: [],
    menus: [],
    campaigns: [],
    invoices: [],
    receipts: [],
    expenses: [],
    auditLogs: [
      {
        id: uid("aud"),
        actor: ownerName,
        source: "MANUAL",
        action: "CREATE_WORKSPACE",
        detail: `Ruang kerja usaha "${businessName}" berhasil dibuat.`,
        createdAt: now,
      },
    ],
  };
}

function readWorkspace(account: RegisteredAccount): WorkspaceData {
  try {
    const raw = window.localStorage.getItem(workspaceKey(account.email));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      if (parsed && parsed.profile && Array.isArray(parsed.cashAccounts)) {
        return {
          ...createEmptyWorkspace(account.businessName, account.fullName, account.id),
          ...parsed,
          profile: {
            ...createEmptyWorkspace(account.businessName, account.fullName, account.id).profile,
            ...parsed.profile,
            name: account.businessName,
            ownerName: account.fullName,
          },
        };
      }
    }
  } catch {
    // fallback to clean workspace
  }
  return createEmptyWorkspace(account.businessName, account.fullName, account.id);
}

function writeWorkspace(email: string, data: WorkspaceData) {
  try {
    window.localStorage.setItem(workspaceKey(email), JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

function getInitialAuth() {
  try {
    const activeEmail = window.localStorage.getItem(SESSION_KEY);
    if (activeEmail) {
      const found = readAccounts().find(
        (a) => a.email.toLowerCase() === activeEmail.trim().toLowerCase(),
      );
      if (found) {
        return { account: found, workspace: readWorkspace(found) };
      }
    }
  } catch {
    // ignore
  }
  return { account: null as RegisteredAccount | null, workspace: createEmptyWorkspace() };
}

export interface CreateInvoiceInput {
  customerId: string;
  dueDate: string;
  lines: InvoiceLine[];
  applyTax: boolean;
  issueNow: boolean;
  cashSaleAccountId?: string;
}

export interface RecordExpenseInput {
  kind: "operational" | "purchase";
  title: string;
  amountRp: number;
  accountId: string;
  date: string;
  supplierId?: string;
  ingredientId?: string;
  qtyBase?: number;
  receiptNumber?: string;
  source?: AuditSource;
}

interface AppContextValue {
  authenticated: boolean;
  activeEmail: string | null;
  theme: "dark" | "light";
  uiMode: UiMode;
  voaOpen: boolean;
  setVoaOpen: (open: boolean) => void;
  setUiMode: (mode: UiMode) => void;
  toggleTheme: () => void;
  signIn: (email: string, password: string, remember?: boolean) => { ok: boolean; error?: string };
  registerAccount: (input: {
    fullName: string;
    businessName: string;
    email: string;
    password: string;
  }) => { ok: boolean; error?: string };
  resetAccountPassword: (email: string, newPassword: string) => { ok: boolean; error?: string };
  enterDemoMode: () => void;
  signOut: () => void;

  profile: BusinessProfile;
  partners: Partner[];
  cashAccounts: CashAccount[];
  cashMovements: CashMovement[];
  ingredients: Ingredient[];
  priceHistory: PriceHistoryItem[];
  stockMovements: StockMovement[];
  menus: MenuItem[];
  campaigns: Campaign[];
  invoices: Invoice[];
  receipts: Receipt[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLog[];
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  notify: (kind: ToastItem["kind"], title: string, detail?: string) => void;

  updateProfileTax: (taxEnabled: boolean, taxPct: number) => void;
  updateProfileDetails: (
    patch: Partial<
      Pick<
        BusinessProfile,
        | "name"
        | "ownerName"
        | "ownerPhone"
        | "businessPhone"
        | "address"
        | "city"
        | "taxId"
        | "invoicePrefix"
        | "bankName"
        | "bankAccountNo"
        | "bankAccountHolder"
      >
    >,
  ) => void;
  changePassword: (currentPassword: string, newPassword: string) => { ok: boolean; error?: string };
  addPartner: (input: Omit<Partner, "id" | "active" | "usedInTransaction">) => Partner;
  updatePartner: (id: string, patch: Partial<Omit<Partner, "id" | "usedInTransaction">>) => void;
  togglePartnerActive: (id: string) => void;

  createInvoice: (input: CreateInvoiceInput) => { ok: boolean; message: string; invoice?: Invoice };
  issueInvoice: (invoiceId: string) => { ok: boolean; message: string };
  payInvoice: (invoiceId: string, accountId: string) => { ok: boolean; message: string; receipt?: Receipt };
  cancelInvoice: (invoiceId: string) => { ok: boolean; message: string };

  recordExpense: (input: RecordExpenseInput) => { ok: boolean; message: string };
  approveNewBasePrice: (ingredientId: string, newPricePerBaseRp: number) => void;
  addMenu: (input: {
    name: string;
    batchPortions: number;
    sellingPriceRp: number;
    packagingCostRp: number;
  }) => MenuItem;
  addIngredient: (input: {
    name: string;
    category: Ingredient["category"];
    baseUnit: Ingredient["baseUnit"];
    stockBase: number;
    minimumBase: number;
    baseUnitPriceRp: number;
  }) => void;
  toggleIngredientActive: (id: string) => void;

  addCampaign: (input: { name: string; menuId: string; discountRp: number; startDate: string; endDate: string }) => void;
  toggleCampaignActive: (id: string) => void;

  importHistoricalInvoices: (rows: Array<{ number: string; customerName: string; date: string; item: string; qty: number; unitPriceRp: number; totalRp: number; status: string }>) => number;
  resetDemo: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [activeEmail, setActiveEmail] = useState<string | null>(() => getInitialAuth().account?.email ?? null);
  const [initialBoot] = useState(() => getInitialAuth());
  const [authenticated, setAuthenticated] = useState<boolean>(Boolean(initialBoot.account));
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [uiMode, setUiMode] = useState<UiMode>("normal");
  const [voaOpen, setVoaOpen] = useState(false);

  const [profile, setProfile] = useState(initialBoot.workspace.profile);
  const [partners, setPartners] = useState(initialBoot.workspace.partners);
  const [cashAccounts, setCashAccounts] = useState(initialBoot.workspace.cashAccounts);
  const [cashMovements, setCashMovements] = useState(initialBoot.workspace.cashMovements);
  const [ingredients, setIngredients] = useState(initialBoot.workspace.ingredients);
  const [priceHistory, setPriceHistory] = useState(initialBoot.workspace.priceHistory);
  const [stockMovements, setStockMovements] = useState(initialBoot.workspace.stockMovements);
  const [menus, setMenus] = useState(initialBoot.workspace.menus);
  const [campaigns, setCampaigns] = useState(initialBoot.workspace.campaigns);
  const [invoices, setInvoices] = useState(initialBoot.workspace.invoices);
  const [receipts, setReceipts] = useState(initialBoot.workspace.receipts);
  const [expenses, setExpenses] = useState(initialBoot.workspace.expenses);
  const [auditLogs, setAuditLogs] = useState(initialBoot.workspace.auditLogs);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const applyWorkspace = useCallback((ws: WorkspaceData) => {
    setProfile(ws.profile);
    setPartners(ws.partners);
    setCashAccounts(ws.cashAccounts);
    setCashMovements(ws.cashMovements);
    setIngredients(ws.ingredients);
    setPriceHistory(ws.priceHistory);
    setStockMovements(ws.stockMovements);
    setMenus(ws.menus);
    setCampaigns(ws.campaigns);
    setInvoices(ws.invoices);
    setReceipts(ws.receipts);
    setExpenses(ws.expenses);
    setAuditLogs(ws.auditLogs);
  }, []);

  useEffect(() => {
    if (!authenticated || !activeEmail) return;
    writeWorkspace(activeEmail, {
      profile,
      partners,
      cashAccounts,
      cashMovements,
      ingredients,
      priceHistory,
      stockMovements,
      menus,
      campaigns,
      invoices,
      receipts,
      expenses,
      auditLogs,
    });
  }, [
    activeEmail,
    auditLogs,
    authenticated,
    campaigns,
    cashAccounts,
    cashMovements,
    expenses,
    ingredients,
    invoices,
    menus,
    partners,
    priceHistory,
    profile,
    receipts,
    stockMovements,
  ]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [theme]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((kind: ToastItem["kind"], title: string, detail?: string) => {
    const id = uid("toast");
    setToasts((prev) => [{ id, kind, title, detail }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const appendAudit = useCallback(
    (source: AuditSource, action: string, detail: string) => {
      setAuditLogs((prev) => [
        {
          id: uid("aud"),
          actor: profile.ownerName || "Pemilik",
          source,
          action,
          detail,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    [profile.ownerName],
  );

  const registerAccount = useCallback(
    (input: { fullName: string; businessName: string; email: string; password: string }) => {
      const cleanEmail = input.email.trim().toLowerCase();
      const accounts = readAccounts();
      if (accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
        return {
          ok: false,
          error: "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.",
        };
      }
      const account: RegisteredAccount = {
        id: uid("usr"),
        fullName: input.fullName.trim(),
        businessName: input.businessName.trim(),
        email: cleanEmail,
        password: input.password,
        createdAt: new Date().toISOString(),
      };
      writeAccounts([...accounts, account]);
      const ws = createEmptyWorkspace(account.businessName, account.fullName, account.id);
      writeWorkspace(cleanEmail, ws);
      return { ok: true };
    },
    [],
  );

  const resetAccountPassword = useCallback((email: string, newPassword: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const accounts = readAccounts();
    const idx = accounts.findIndex((a) => a.email.toLowerCase() === cleanEmail);
    if (idx === -1) {
      return { ok: true }; // anti-enumeration
    }
    const next = [...accounts];
    next[idx] = { ...next[idx], password: newPassword };
    writeAccounts(next);
    return { ok: true };
  }, []);

  const signIn = useCallback(
    (email: string, password: string, remember = true) => {
      const cleanEmail = email.trim().toLowerCase();
      const account = readAccounts().find((a) => a.email.toLowerCase() === cleanEmail);
      if (!account) {
        return {
          ok: false,
          error: "Email belum terdaftar. Silakan buat akun di halaman Daftar terlebih dahulu.",
        };
      }
      if (account.password !== password) {
        return {
          ok: false,
          error: "Kata sandi tidak sesuai. Coba periksa kembali atau gunakan Lupa kata sandi.",
        };
      }
      const ws = readWorkspace(account);
      setActiveEmail(account.email);
      applyWorkspace(ws);
      setAuthenticated(true);
      setUiMode("normal");
      if (remember) {
        window.localStorage.setItem(SESSION_KEY, account.email);
      } else {
        window.localStorage.removeItem(SESSION_KEY);
      }
      notify("success", "Berhasil masuk", `Selamat datang, ${account.businessName}`);
      return { ok: true };
    },
    [applyWorkspace, notify],
  );

  const enterDemoMode = useCallback(() => {
    // Disabled intentionally: user authenticates with their own registered account.
    setAuthenticated(false);
  }, []);

  const signOut = useCallback(() => {
    window.localStorage.removeItem(SESSION_KEY);
    setAuthenticated(false);
    setActiveEmail(null);
    setVoaOpen(false);
    applyWorkspace(createEmptyWorkspace());
  }, [applyWorkspace]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const updateProfileTax = useCallback((taxEnabled: boolean, taxPct: number) => {
    const clamped = Math.max(0, Math.min(25, Number.isFinite(taxPct) ? taxPct : 0));
    setProfile((prev) => ({ ...prev, taxEnabled, taxPct: clamped }));
    appendAudit("MANUAL", "Ubah Pajak", `Pajak opsional: ${taxEnabled ? `Aktif (${clamped}%)` : "Nonaktif"}.`);
    notify("success", "Pengaturan pajak disimpan");
  }, [appendAudit, notify]);

  const updateProfileDetails = useCallback(
    (
      patch: Partial<
        Pick<
          BusinessProfile,
          | "name"
          | "ownerName"
          | "ownerPhone"
          | "businessPhone"
          | "address"
          | "city"
          | "taxId"
          | "invoicePrefix"
          | "bankName"
          | "bankAccountNo"
          | "bankAccountHolder"
        >
      >,
    ) => {
      setProfile((prev) => ({ ...prev, ...patch }));
      if (activeEmail && (patch.name || patch.ownerName)) {
        const accounts = readAccounts().map((a) =>
          a.email.toLowerCase() === activeEmail.toLowerCase()
            ? {
                ...a,
                businessName: patch.name?.trim() || a.businessName,
                fullName: patch.ownerName?.trim() || a.fullName,
              }
            : a,
        );
        writeAccounts(accounts);
      }
      appendAudit(
        "MANUAL",
        "Perbarui Profil",
        patch.ownerName && !patch.name
          ? `Memperbarui profil pribadi (${patch.ownerName}).`
          : `Memperbarui informasi usaha "${patch.name ?? profile.name}".`,
      );
      notify("success", "Perubahan tersimpan", "Data profil telah diperbarui.");
    },
    [activeEmail, appendAudit, notify, profile.name],
  );

  const changePassword = useCallback(
    (currentPassword: string, newPassword: string) => {
      if (!activeEmail) {
        return { ok: false, error: "Sesi akun tidak ditemukan." };
      }
      const accounts = readAccounts();
      const idx = accounts.findIndex((a) => a.email.toLowerCase() === activeEmail.toLowerCase());
      if (idx === -1) {
        return { ok: false, error: "Akun tidak ditemukan." };
      }
      if (accounts[idx].password !== currentPassword) {
        return { ok: false, error: "Kata sandi saat ini tidak sesuai." };
      }
      if (currentPassword === newPassword) {
        return { ok: false, error: "Kata sandi baru harus berbeda dari kata sandi saat ini." };
      }
      const next = [...accounts];
      next[idx] = { ...next[idx], password: newPassword };
      writeAccounts(next);
      appendAudit("MANUAL", "Ganti Kata Sandi", "Kata sandi akun berhasil diperbarui.");
      notify("success", "Kata sandi diperbarui", "Gunakan kata sandi baru saat masuk berikutnya.");
      return { ok: true };
    },
    [activeEmail, appendAudit, notify],
  );

  const addPartner = useCallback(
    (input: Omit<Partner, "id" | "active" | "usedInTransaction">): Partner => {
      const created: Partner = {
        ...input,
        id: uid("partner"),
        code: input.code?.trim() || `MTR-${String(partners.length + 1).padStart(3, "0")}`,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim() || undefined,
        note: input.note?.trim() || undefined,
        active: true,
        usedInTransaction: false,
      };
      setPartners((prev) => [created, ...prev]);
      appendAudit("MANUAL", "CREATE_PARTNER", `Menambahkan mitra "${created.name}" (${created.code}).`);
      notify("success", "Mitra tersimpan", `${created.name} siap dipilih di seluruh transaksi.`);
      return created;
    },
    [appendAudit, notify, partners.length],
  );

  const updatePartner = useCallback(
    (id: string, patch: Partial<Omit<Partner, "id" | "usedInTransaction">>) => {
      setPartners((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      appendAudit("MANUAL", "UPDATE_PARTNER", `Memperbarui data mitra ${patch.name ?? id}.`);
      notify("success", "Data mitra diperbarui");
    },
    [appendAudit, notify],
  );

  const togglePartnerActive = useCallback(
    (id: string) => {
      const target = partners.find((p) => p.id === id);
      const nextActive = target ? !target.active : false;
      setPartners((prev) => prev.map((p) => (p.id === id ? { ...p, active: !p.active } : p)));
      appendAudit(
        "MANUAL",
        "Status Mitra",
        `${profile.ownerName} ${nextActive ? "mengaktifkan" : "menonaktifkan"} mitra "${target?.name ?? "Mitra"}".`,
      );
      notify("info", "Status mitra diperbarui");
    },
    [appendAudit, notify, partners, profile.ownerName],
  );

  const deductStockForLines = useCallback(
    (invoiceId: string, invoiceNumber: string, lines: InvoiceLine[]): { ok: boolean; message?: string } => {
      const needed = new Map<string, number>();
      for (const line of lines) {
        const menu = menus.find((m) => m.id === line.menuId);
        if (!menu) continue;
        const ratio = line.qty / Math.max(1, menu.batchPortions);
        for (const r of menu.recipe) {
          needed.set(r.ingredientId, (needed.get(r.ingredientId) ?? 0) + Math.round(r.qtyBase * ratio));
        }
      }
      for (const [ingId, qty] of needed.entries()) {
        const ing = ingredients.find((i) => i.id === ingId);
        if (ing && ing.stockBase < qty) {
          return {
            ok: false,
            message: `INSUFFICIENT_STOCK: Stok ${ing.name} tidak cukup (butuh ${qty} ${ing.baseUnit}, tersedia ${ing.stockBase} ${ing.baseUnit}).`,
          };
        }
      }
      if (needed.size > 0) {
        setIngredients((prev) =>
          prev.map((i) => (needed.has(i.id) ? { ...i, stockBase: i.stockBase - (needed.get(i.id) ?? 0) } : i)),
        );
        const now = new Date().toISOString();
        setStockMovements((prev) => [
          ...Array.from(needed.entries()).map(([ingId, qty]) => ({
            id: uid("sm"),
            ingredientId: ingId,
            deltaBase: -qty,
            sourceType: "invoice_issue" as const,
            refId: invoiceId,
            note: `Alokasi bahan untuk ${invoiceNumber} (ADR-0001)`,
            createdAt: now,
          })),
          ...prev,
        ]);
      }
      return { ok: true };
    },
    [ingredients, menus],
  );

  const createInvoice = useCallback(
    (input: CreateInvoiceInput) => {
      const customer = partners.find((p) => p.id === input.customerId);
      if (!customer) return { ok: false, message: "Pilih pelanggan terlebih dahulu." };
      if (input.lines.length === 0) return { ok: false, message: "Tambahkan minimal 1 item menu." };

      const subtotalRp = input.lines.reduce((sum, l) => sum + l.qty * l.unitPriceRp, 0);
      // 1 effective discount per item (BR-12): campaign or manual, never stacked
      const discountTotalRp = input.lines.reduce((sum, l) => {
        const unitDisc =
          l.discountSource === "campaign"
            ? l.campaignDiscountRp
            : l.discountSource === "manual"
              ? l.manualDiscountRp
              : 0;
        return sum + Math.min(l.unitPriceRp, unitDisc) * l.qty;
      }, 0);
      const afterDiscount = Math.max(0, subtotalRp - discountTotalRp);
      const taxPct = input.applyTax ? profile.taxPct : 0;
      const taxRp = Math.round((afterDiscount * taxPct) / 100);
      const totalRp = afterDiscount + taxRp;

      const invId = uid("inv");
      const seq = String(invoices.length + 1).padStart(3, "0");
      const number = `INV-202612-${seq}`;
      const now = new Date().toISOString();

      if (input.cashSaleAccountId) {
        const stockCheck = deductStockForLines(invId, number, input.lines);
        if (!stockCheck.ok) {
          notify("error", "Transaksi tunai gagal", stockCheck.message);
          return { ok: false, message: stockCheck.message ?? "Stok tidak cukup." };
        }
        const acct = cashAccounts.find((a) => a.id === input.cashSaleAccountId);
        if (!acct) return { ok: false, message: "Akun kas tidak valid." };
        const receipt: Receipt = {
          id: uid("kwt"),
          number: `KWT-202612-${seq}`,
          invoiceId: invId,
          invoiceNumber: number,
          customerName: customer.name,
          accountId: acct.id,
          accountName: acct.name,
          amountRp: totalRp,
          paidAt: now,
        };
        const invoice: Invoice = {
          id: invId,
          number,
          customerId: customer.id,
          customerName: customer.name,
          date: todayIso(),
          dueDate: input.dueDate || todayIso(),
          lines: input.lines,
          subtotalRp,
          discountTotalRp,
          taxPct,
          taxRp,
          totalRp,
          status: "paid",
          isHistorical: false,
          receiptId: receipt.id,
          cashAccountId: acct.id,
          createdAt: now,
        };
        setInvoices((prev) => [invoice, ...prev]);
        setReceipts((prev) => [receipt, ...prev]);
        setCashAccounts((prev) =>
          prev.map((a) => (a.id === acct.id ? { ...a, balanceRp: a.balanceRp + totalRp } : a)),
        );
        setCashMovements((prev) => [
          {
            id: uid("cm"),
            accountId: acct.id,
            direction: "in",
            amountRp: totalRp,
            label: `Transaksi tunai ${number} (${customer.name})`,
            source: "MANUAL",
            refId: invId,
            createdAt: now,
          },
          ...prev,
        ]);
        setPartners((prev) => prev.map((p) => (p.id === customer.id ? { ...p, usedInTransaction: true } : p)));
        appendAudit("MANUAL", "CASH_SALE", `${number} lunas langsung + ${receipt.number} (+Rp${totalRp.toLocaleString("id-ID")}).`);
        notify("success", "Transaksi tunai selesai", `${number} Lunas & kwitansi ${receipt.number} siap diunduh.`);
        return { ok: true, message: "Transaksi tunai berhasil.", invoice };
      }

      if (input.issueNow) {
        const stockCheck = deductStockForLines(invId, number, input.lines);
        if (!stockCheck.ok) {
          notify("error", "Penerbitan invoice ditolak", stockCheck.message);
          return { ok: false, message: stockCheck.message ?? "Stok tidak cukup." };
        }
      }

      const invoice: Invoice = {
        id: invId,
        number,
        customerId: customer.id,
        customerName: customer.name,
        date: todayIso(),
        dueDate: input.dueDate || todayIso(),
        lines: input.lines,
        subtotalRp,
        discountTotalRp,
        taxPct,
        taxRp,
        totalRp,
        status: input.issueNow ? "unpaid" : "draft",
        isHistorical: false,
        createdAt: now,
      };
      setInvoices((prev) => [invoice, ...prev]);
      setPartners((prev) => prev.map((p) => (p.id === customer.id ? { ...p, usedInTransaction: true } : p)));
      appendAudit(
        "MANUAL",
        input.issueNow ? "ISSUE_INVOICE" : "CREATE_INVOICE_DRAFT",
        `${number} (${customer.name}) senilai Rp${totalRp.toLocaleString("id-ID")}. Kas tidak berubah sampai pembayaran diterima.`,
      );
      notify(
        "success",
        input.issueNow ? "Invoice diterbitkan (Belum Dibayar)" : "Draft invoice disimpan",
        `${number} — saldo kas tetap hingga pembayaran dikonfirmasi.`,
      );
      return { ok: true, message: "Invoice tersimpan.", invoice };
    },
    [appendAudit, cashAccounts, deductStockForLines, invoices.length, notify, partners, profile.taxPct],
  );

  const issueInvoice = useCallback(
    (invoiceId: string) => {
      const inv = invoices.find((i) => i.id === invoiceId);
      if (!inv || inv.status !== "draft") return { ok: false, message: "Hanya draft yang dapat diterbitkan." };
      const stockCheck = deductStockForLines(inv.id, inv.number, inv.lines);
      if (!stockCheck.ok) {
        notify("error", "Gagal menerbitkan invoice", stockCheck.message);
        return { ok: false, message: stockCheck.message ?? "Stok tidak cukup." };
      }
      setInvoices((prev) => prev.map((i) => (i.id === invoiceId ? { ...i, status: "unpaid" } : i)));
      appendAudit("MANUAL", "ISSUE_INVOICE", `${inv.number} diterbitkan (Belum Dibayar). Kas tetap.`);
      notify("success", `${inv.number} diterbitkan`, "Status berubah ke Belum Dibayar. Saldo kas belum bertambah.");
      return { ok: true, message: "Invoice diterbitkan." };
    },
    [appendAudit, deductStockForLines, invoices, notify],
  );

  const payInvoice = useCallback(
    (invoiceId: string, accountId: string) => {
      const inv = invoices.find((i) => i.id === invoiceId);
      if (!inv) return { ok: false, message: "Invoice tidak ditemukan." };
      if (inv.status === "paid") {
        notify("info", "Permintaan diabaikan (Idempotent)", `${inv.number} sudah Lunas.`);
        return { ok: true, message: "Sudah lunas." };
      }
      if (inv.status !== "unpaid") return { ok: false, message: "Invoice harus berstatus Belum Dibayar." };
      const acct = cashAccounts.find((a) => a.id === accountId);
      if (!acct) return { ok: false, message: "Pilih akun kas penerima." };

      const now = new Date().toISOString();
      const receipt: Receipt = {
        id: uid("kwt"),
        number: `KWT-${inv.number.replace("INV-", "")}`,
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        customerName: inv.customerName,
        accountId: acct.id,
        accountName: acct.name,
        amountRp: inv.totalRp,
        paidAt: now,
      };
      setInvoices((prev) =>
        prev.map((i) => (i.id === invoiceId ? { ...i, status: "paid", receiptId: receipt.id, cashAccountId: acct.id } : i)),
      );
      setReceipts((prev) => [receipt, ...prev]);
      setCashAccounts((prev) =>
        prev.map((a) => (a.id === acct.id ? { ...a, balanceRp: a.balanceRp + inv.totalRp } : a)),
      );
      setCashMovements((prev) => [
        {
          id: uid("cm"),
          accountId: acct.id,
          direction: "in",
          amountRp: inv.totalRp,
          label: `Pembayaran penuh ${inv.number} (${inv.customerName})`,
          source: "MANUAL",
          refId: inv.id,
          createdAt: now,
        },
        ...prev,
      ]);
      appendAudit("MANUAL", "PAY_INVOICE", `${inv.number} → LUNAS + ${receipt.number}. Kas ${acct.name} +Rp${inv.totalRp.toLocaleString("id-ID")}.`);
      notify("success", "Pembayaran dikonfirmasi", `${inv.number} Lunas & kwitansi ${receipt.number} diterbitkan.`);
      return { ok: true, message: "Pembayaran berhasil.", receipt };
    },
    [appendAudit, cashAccounts, invoices, notify],
  );

  const cancelInvoice = useCallback(
    (invoiceId: string) => {
      const inv = invoices.find((i) => i.id === invoiceId);
      if (!inv) return { ok: false, message: "Invoice tidak ditemukan." };
      if (inv.status === "paid" || inv.status === "cancelled") {
        return { ok: false, message: "Invoice lunas/batal tidak dapat dibatalkan ulang." };
      }
      if (inv.status === "unpaid" && !inv.isHistorical) {
        const restore = new Map<string, number>();
        for (const line of inv.lines) {
          const menu = menus.find((m) => m.id === line.menuId);
          if (!menu) continue;
          const ratio = line.qty / Math.max(1, menu.batchPortions);
          for (const r of menu.recipe) {
            restore.set(r.ingredientId, (restore.get(r.ingredientId) ?? 0) + Math.round(r.qtyBase * ratio));
          }
        }
        if (restore.size > 0) {
          setIngredients((prev) =>
            prev.map((i) => (restore.has(i.id) ? { ...i, stockBase: i.stockBase + (restore.get(i.id) ?? 0) } : i)),
          );
          const now = new Date().toISOString();
          setStockMovements((prev) => [
            ...Array.from(restore.entries()).map(([ingId, qty]) => ({
              id: uid("sm"),
              ingredientId: ingId,
              deltaBase: qty,
              sourceType: "invoice_cancel_restore" as const,
              refId: inv.id,
              note: `Pemulihan stok pembatalan ${inv.number} (ADR-0001)`,
              createdAt: now,
            })),
            ...prev,
          ]);
        }
      }
      setInvoices((prev) => prev.map((i) => (i.id === invoiceId ? { ...i, status: "cancelled" } : i)));
      appendAudit("MANUAL", "CANCEL_INVOICE", `${inv.number} dibatalkan (kas tetap).`);
      notify("info", `${inv.number} dibatalkan`, inv.isHistorical ? "Invoice historis — stok tidak berubah." : "Stok yang teralokasi telah dipulihkan.");
      return { ok: true, message: "Invoice dibatalkan." };
    },
    [appendAudit, invoices, menus, notify],
  );

  const recordExpense = useCallback(
    (input: RecordExpenseInput) => {
      if (input.amountRp <= 0) return { ok: false, message: "Nominal harus lebih dari 0." };
      const acct = cashAccounts.find((a) => a.id === input.accountId);
      if (!acct) return { ok: false, message: "Pilih akun kas sumber." };
      if (acct.balanceRp < input.amountRp) {
        const msg = `INSUFFICIENT_CASH: Saldo ${acct.name} hanya Rp${acct.balanceRp.toLocaleString("id-ID")} (butuh Rp${input.amountRp.toLocaleString("id-ID")}).`;
        notify("error", "Saldo kas tidak cukup", msg);
        return { ok: false, message: msg };
      }

      const expId = uid("exp");
      const now = new Date().toISOString();
      const source = input.source ?? "MANUAL";
      const record: ExpenseRecord = {
        id: expId,
        kind: input.kind,
        title: input.title.trim(),
        date: input.date || todayIso(),
        amountRp: input.amountRp,
        accountId: acct.id,
        supplierId: input.supplierId,
        ingredientId: input.ingredientId,
        qtyBase: input.qtyBase,
        receiptNumber: input.receiptNumber,
        source,
        isHistorical: false,
      };
      setExpenses((prev) => [record, ...prev]);
      setCashAccounts((prev) =>
        prev.map((a) => (a.id === acct.id ? { ...a, balanceRp: a.balanceRp - input.amountRp } : a)),
      );
      setCashMovements((prev) => [
        {
          id: uid("cm"),
          accountId: acct.id,
          direction: "out",
          amountRp: input.amountRp,
          label: input.title.trim(),
          source,
          refId: expId,
          createdAt: now,
        },
        ...prev,
      ]);

      if (input.kind === "purchase" && input.ingredientId && input.qtyBase && input.qtyBase > 0) {
        const newPricePerBase = Number((input.amountRp / input.qtyBase).toFixed(4));
        const supplier = partners.find((p) => p.id === input.supplierId);
        // BR-08: update latestPurchasePriceRp WITHOUT mutating active baseUnitPriceRp!
        setIngredients((prev) =>
          prev.map((i) =>
            i.id === input.ingredientId
              ? {
                  ...i,
                  stockBase: i.stockBase + input.qtyBase!,
                  latestPurchasePriceRp: newPricePerBase,
                }
              : i,
          ),
        );
        setStockMovements((prev) => [
          {
            id: uid("sm"),
            ingredientId: input.ingredientId!,
            deltaBase: input.qtyBase!,
            sourceType: "purchase",
            refId: expId,
            note: `${input.title.trim()} (${source})`,
            createdAt: now,
          },
          ...prev,
        ]);
        setPriceHistory((prev) => [
          {
            id: uid("ph"),
            ingredientId: input.ingredientId!,
            pricePerBaseRp: newPricePerBase,
            supplierName: supplier?.name ?? "Pemasok Umum",
            source,
            date: input.date || todayIso(),
          },
          ...prev,
        ]);
        appendAudit(
          source,
          "APPROVE_PURCHASE",
          `${input.title}: kas ${acct.name} -Rp${input.amountRp.toLocaleString("id-ID")}, stok +${input.qtyBase} unit dasar, harga beli baru Rp${newPricePerBase}/unit (HPP aktif tetap).`,
        );
        notify(
          "success",
          "Pembelian tersimpan",
          "Kas & stok diperbarui. Harga dasar HPP aktif tetap sampai Anda menyetujuinya di menu Menu & HPP.",
        );
      } else {
        appendAudit(source, "RECORD_EXPENSE", `${input.title}: kas ${acct.name} -Rp${input.amountRp.toLocaleString("id-ID")}.`);
        notify("success", "Pengeluaran dicatat", `${input.title} (-Rp${input.amountRp.toLocaleString("id-ID")})`);
      }
      return { ok: true, message: "Pengeluaran tersimpan." };
    },
    [appendAudit, cashAccounts, notify, partners],
  );

  const approveNewBasePrice = useCallback(
    (ingredientId: string, newPricePerBaseRp: number) => {
      const ing = ingredients.find((i) => i.id === ingredientId);
      if (!ing) return;
      setIngredients((prev) =>
        prev.map((i) => (i.id === ingredientId ? { ...i, baseUnitPriceRp: newPricePerBaseRp } : i)),
      );
      appendAudit(
        "MANUAL",
        "APPROVE_HPP_BASE",
        `Menyetujui harga dasar HPP baru untuk ${ing.name}: Rp${ing.baseUnitPriceRp}/${ing.baseUnit} → Rp${newPricePerBaseRp}/${ing.baseUnit}.`,
      );
      notify("success", "Harga dasar HPP diperbarui", `HPP aktif untuk menu terdampak telah dihitung ulang.`);
    },
    [appendAudit, ingredients, notify],
  );

  const addMenu = useCallback(
    (input: {
      name: string;
      batchPortions: number;
      sellingPriceRp: number;
      packagingCostRp: number;
    }): MenuItem => {
      const created: MenuItem = {
        id: uid("menu"),
        name: input.name.trim(),
        batchPortions: Math.max(1, Math.round(input.batchPortions) || 1),
        sellingPriceRp: Math.max(0, Math.round(input.sellingPriceRp) || 0),
        packagingCostRp: Math.max(0, Math.round(input.packagingCostRp) || 0),
        recipe: [],
        active: true,
      };
      setMenus((prev) => [created, ...prev]);
      appendAudit("MANUAL", "CREATE_MENU", `Menambahkan menu "${created.name}" (${created.batchPortions} porsi/batch).`);
      notify("success", "Menu ditambahkan", `${created.name} siap dihitung HPP-nya.`);
      return created;
    },
    [appendAudit, notify],
  );

  const addIngredient = useCallback(
    (input: {
      name: string;
      category: Ingredient["category"];
      baseUnit: Ingredient["baseUnit"];
      stockBase: number;
      minimumBase: number;
      baseUnitPriceRp: number;
    }) => {
      const ing: Ingredient = {
        id: uid("ing"),
        name: input.name.trim(),
        category: input.category,
        baseUnit: input.baseUnit,
        stockBase: Math.max(0, input.stockBase),
        minimumBase: Math.max(0, input.minimumBase),
        baseUnitPriceRp: input.baseUnitPriceRp,
        latestPurchasePriceRp: input.baseUnitPriceRp,
        active: true,
      };
      setIngredients((prev) => [ing, ...prev]);
      appendAudit("MANUAL", "CREATE_INGREDIENT", `Menambahkan bahan "${ing.name}" (${ing.stockBase} ${ing.baseUnit}).`);
      notify("success", "Bahan ditambahkan", `${ing.name} siap dipakai di resep.`);
    },
    [appendAudit, notify],
  );

  const toggleIngredientActive = useCallback(
    (id: string) => {
      setIngredients((prev) => prev.map((i) => (i.id === id ? { ...i, active: !i.active } : i)));
      appendAudit("MANUAL", "TOGGLE_INGREDIENT", `Mengubah status aktif bahan ${id}.`);
      notify("info", "Status bahan diperbarui");
    },
    [appendAudit, notify],
  );

  const addCampaign = useCallback(
    (input: { name: string; menuId: string; discountRp: number; startDate: string; endDate: string }) => {
      const created: Campaign = {
        id: uid("camp"),
        ...input,
        active: true,
      };
      setCampaigns((prev) => [created, ...prev]);
      appendAudit("MANUAL", "CREATE_CAMPAIGN", `Campaign "${created.name}" diskon Rp${created.discountRp.toLocaleString("id-ID")}/item.`);
      notify("success", "Campaign dibuat", created.name);
    },
    [appendAudit, notify],
  );

  const toggleCampaignActive = useCallback(
    (id: string) => {
      setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
      appendAudit("MANUAL", "TOGGLE_CAMPAIGN", `Mengubah status aktif campaign ${id}.`);
      notify("info", "Status campaign diperbarui");
    },
    [appendAudit, notify],
  );

  const importHistoricalInvoices = useCallback(
    (
      rows: Array<{
        number: string;
        customerName: string;
        date: string;
        item: string;
        qty: number;
        unitPriceRp: number;
        totalRp: number;
        status: string;
      }>,
    ) => {
      const imported: Invoice[] = rows.map((r) => ({
        id: uid("inv_hist"),
        number: r.number,
        customerId: partners.find((p) => p.role === "customer")?.id ?? "customer_import",
        customerName: r.customerName,
        date: r.date || todayIso(),
        dueDate: r.date || todayIso(),
        lines: [
          {
            menuId: menus[0]?.id ?? "menu_import",
            name: r.item,
            qty: r.qty || 1,
            unitPriceRp: r.unitPriceRp || r.totalRp,
            campaignDiscountRp: 0,
            manualDiscountRp: 0,
            discountSource: "none",
          },
        ],
        subtotalRp: r.totalRp,
        discountTotalRp: 0,
        taxPct: 0,
        taxRp: 0,
        totalRp: r.totalRp,
        status: r.status.toLowerCase().includes("lunas") ? "paid" : "unpaid",
        isHistorical: true,
        createdAt: new Date().toISOString(),
      }));
      setInvoices((prev) => [...imported, ...prev]);
      appendAudit(
        "CSV",
        "IMPORT_HISTORICAL_INVOICES",
        `Impor ${imported.length} invoice historis (BR-15: cash_delta_rp = 0, revenue_delta_rp = 0).`,
      );
      notify(
        "success",
        `${imported.length} invoice historis diimpor`,
        "Saldo kas & pemasukan tidak berubah (aturan BR-15).",
      );
      return imported.length;
    },
    [appendAudit, menus, notify, partners],
  );

  const resetDemo = useCallback(() => {
    const fresh = createEmptyWorkspace(profile.name, profile.ownerName, profile.id);
    applyWorkspace(fresh);
    setUiMode("normal");
    notify("info", "Data usaha direset", `Ruang kerja ${profile.name} kembali kosong.`);
  }, [applyWorkspace, notify, profile.id, profile.name, profile.ownerName]);

  return (
    <AppContext.Provider
      value={{
        authenticated,
        activeEmail,
        theme,
        uiMode,
        voaOpen,
        setVoaOpen,
        setUiMode,
        toggleTheme,
        signIn,
        registerAccount,
        resetAccountPassword,
        enterDemoMode,
        signOut,
        profile,
        partners,
        cashAccounts,
        cashMovements,
        ingredients,
        priceHistory,
        stockMovements,
        menus,
        campaigns,
        invoices,
        receipts,
        expenses,
        auditLogs,
        toasts,
        dismissToast,
        notify,
        updateProfileTax,
        updateProfileDetails,
        changePassword,
        addPartner,
        updatePartner,
        togglePartnerActive,
        createInvoice,
        issueInvoice,
        payInvoice,
        cancelInvoice,
        recordExpense,
        approveNewBasePrice,
        addMenu,
        addIngredient,
        toggleIngredientActive,
        addCampaign,
        toggleCampaignActive,
        importHistoricalInvoices,
        resetDemo,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
