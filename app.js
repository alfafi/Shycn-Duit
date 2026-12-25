// =========================================================
// KONFIGURASI & KUNCI LOCALSTORAGE (SHYCN DUIT)
// =========================================================
const KEYS = {
  TRANSACTIONS: "shycnduit_transactions_v1",
  DEBTS: "shycnduit_debts_v1",
  GOALS: "shycnduit_goals_v1",
  SAVINGS: "shycnduit_savings_v1",
  SETTINGS: "shycnduit_settings_v1",
  UI_PREFS: "shycnduit_ui_prefs_v1",
  TIPS_CACHE: "shycnduit_tips_cache_v1",
  GEMINI_MODEL: "shycnduit_gemini_model_v1",
  GROQ_MODEL: "shycnduit_groq_model_v1",
  GROQ_VISION_MODEL: "shycnduit_groq_vision_model_v1"
};

const DEFAULT_EXPENSE_CATEGORIES = [
  "Makan & Minum",
  "Transportasi",
  "Tagihan & Kos",
  "Belanja Harian",
  "Hiburan & Kopi",
  "Kesehatan",
  "Lainnya"
];

const INCOME_CATEGORIES = [
  "Gaji",
  "Bonus & Lembur",
  "Usaha / Freelance",
  "Transfer Masuk",
  "Lainnya"
];

const DEFAULT_ACCOUNTS = [
  { name: "Tunai", type: "Tunai" },
  { name: "BCA", type: "Bank" },
  { name: "BRI", type: "Bank" },
  { name: "Mandiri", type: "Bank" },
  { name: "BNI", type: "Bank" },
  { name: "SeaBank", type: "Bank" },
  { name: "GoPay", type: "E-Wallet" },
  { name: "DANA", type: "E-Wallet" },
  { name: "OVO", type: "E-Wallet" },
  { name: "ShopeePay", type: "E-Wallet" }
];

const EYE_OPEN_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
`;

const EYE_CLOSED_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94"/>
    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 5c7 0 11 7 11 7a21.8 21.8 0 0 1-3.17 4.46"/>
    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  </svg>
`;

let transactions = loadJSON(KEYS.TRANSACTIONS, []);
let debts = loadJSON(KEYS.DEBTS, []);
let goals = loadJSON(KEYS.GOALS, []);
let savings = loadJSON(KEYS.SAVINGS, { balance: 0, logs: [] });

let settings = loadJSON(KEYS.SETTINGS, {
  aiProvider: "groq",
  apiKey: "",
  monthlySalary: 0,
  emergencyAllocation: 0,
  expenseCategories: [...DEFAULT_EXPENSE_CATEGORIES],
  accounts: DEFAULT_ACCOUNTS,
  budgets: {
    "Makan & Minum": 1200000,
    "Transportasi": 500000,
    "Tagihan & Kos": 1000000,
    "Belanja Harian": 600000,
    "Hiburan & Kopi": 400000,
    "Kesehatan": 300000,
    "Lainnya": 300000
  }
});

if (!Array.isArray(settings.expenseCategories) || settings.expenseCategories.length === 0) {
  settings.expenseCategories = [...DEFAULT_EXPENSE_CATEGORIES];
}
settings.expenseCategories = settings.expenseCategories.filter((c) => c !== "Tabungan");
if (settings.expenseCategories.length === 0) {
  settings.expenseCategories = [...DEFAULT_EXPENSE_CATEGORIES];
}

if (!settings.aiProvider) {
  settings.aiProvider = String(settings.apiKey || "").trim().startsWith("AIza") ? "gemini" : "groq";
}

// Bersihkan akun duplikat yang terlanjur terbentuk seperti "Tunai (Tunai) • Bank" atau "BCA (Bank) • Bank"
function sanitizeStoredAccounts(accList) {
  const source = Array.isArray(accList) && accList.length > 0 ? accList : DEFAULT_ACCOUNTS;
  const seen = new Set();
  const cleaned = [];

  for (const item of source) {
    const rawName = String(item?.name || "").trim();
    if (!rawName) continue;
    const baseName = rawName
      .replace(/\s*\((?:Tunai|Bank|E-Wallet)\)\s*$/i, "")
      .replace(/^(?:bank|e-?wallet|dompet|akun|rekening)\s+/i, "")
      .trim();
    if (!baseName) continue;

    const key = baseName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let type = item?.type || "Bank";
    if (key === "tunai" || key === "cash") type = "Tunai";
    else if (["gopay", "dana", "ovo", "shopeepay", "linkaja", "isaku"].includes(key)) type = "E-Wallet";

    cleaned.push({ name: baseName, type });
  }

  return cleaned.length > 0 ? cleaned : [...DEFAULT_ACCOUNTS];
}

settings.accounts = sanitizeStoredAccounts(settings.accounts);
saveJSON(KEYS.SETTINGS, settings);

// Semua form manual di tab Catat selalu tertutup di awal
let uiPrefs = loadJSON(KEYS.UI_PREFS, {
  evalLastWeek: true,
  evalLastMonth: false,
  tipsThisMonth: false,
  manualFormOpen: false,
  debtFormOpen: false,
  savingsFormOpen: false,
  goalFormOpen: false,
  activeTab: "tab-home"
});
uiPrefs.manualFormOpen = false;
uiPrefs.debtFormOpen = false;
uiPrefs.savingsFormOpen = false;
uiPrefs.goalFormOpen = false;

let tipsCache = loadJSON(KEYS.TIPS_CACHE, {
  bundleFingerprint: "",
  today: { text: "", source: "Lokal" },
  week: { text: "", source: "Lokal" },
  month: { text: "", source: "Lokal" }
});

let expenseChartInstance = null;
let aiCooldownUntil = 0;
let activeGeminiModel = localStorage.getItem(KEYS.GEMINI_MODEL) || "";
let modelDiscoveryDone = false;
let activeGroqTextModel = localStorage.getItem(KEYS.GROQ_MODEL) || "";
let activeGroqVisionModel = localStorage.getItem(KEYS.GROQ_VISION_MODEL) || "";

function getExpenseCategories() {
  return settings.expenseCategories.filter((c) => c !== "Tabungan");
}

function getAllKnownCategories() {
  return [
    ...new Set([
      ...getExpenseCategories(),
      ...INCOME_CATEGORIES,
      "Posisi Saldo",
      "Pindah Akun",
      "Cicilan / Tanggungan"
    ])
  ];
}

// =========================================================
// UTILITAS LOCALSTORAGE, API KEY, PENCOCOKAN SUMBER DANA & FORMATTER
// =========================================================
function generateId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeApiKey(rawKey) {
  return String(rawKey || "").trim();
}

function detectProviderFromKey(apiKey, selectedProvider) {
  const clean = normalizeApiKey(apiKey);
  if (clean.startsWith("gsk_")) return "groq";
  if (clean.startsWith("AIza")) return "gemini";
  return selectedProvider || "groq";
}

function isApiKeyValidFormat(apiKey) {
  const clean = normalizeApiKey(apiKey);
  if (!clean) return false;
  return clean.length >= 20 && !/\s/.test(clean);
}

function canUseAiApi() {
  return isApiKeyValidFormat(settings.apiKey) && Date.now() >= aiCooldownUntil;
}

function formatRupiah(num) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(num || 0);
}

function toLocalDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDefaultAccountName() {
  const tunai = settings.accounts.find((a) => a.name.toLowerCase() === "tunai");
  if (tunai) return tunai.name;
  return settings.accounts[0]?.name || "Tunai";
}

// Mencocokkan input ke daftar sumber dana yang SUDAH tersedia saja (tidak membuat akun baru otomatis)
function resolveExistingAccountName(rawName) {
  const defaultAcc = getDefaultAccountName();
  const cleaned = String(rawName || "")
    .trim()
    .replace(/\s*\((?:Tunai|Bank|E-Wallet)\)\s*$/i, "")
    .replace(/^(?:bank|e-?wallet|dompet|akun|rekening)\s+/i, "")
    .trim();

  if (!cleaned) return defaultAcc;

  const exact = settings.accounts.find((a) => a.name.toLowerCase() === cleaned.toLowerCase());
  if (exact) return exact.name;

  const partial = settings.accounts.find(
    (a) => cleaned.toLowerCase().includes(a.name.toLowerCase()) || a.name.toLowerCase().includes(cleaned.toLowerCase())
  );
  if (partial) return partial.name;

  return defaultAcc;
}

function getAccountType(accountName) {
  const resolved = resolveExistingAccountName(accountName);
  const found = settings.accounts.find((a) => a.name.toLowerCase() === resolved.toLowerCase());
  if (found) return found.type;
  const low = resolved.toLowerCase();
  if (["gopay", "dana", "ovo", "shopeepay", "linkaja", "isaku"].includes(low)) return "E-Wallet";
  if (low === "tunai" || low === "cash") return "Tunai";
  return "Bank";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================
// KOREKSI TYPO (LEVENSHTEIN)
// =========================================================
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function fixCommonTypos(text) {
  const aliasMap = {
    dishoppey: "shopeepay",
    shoppey: "shopeepay",
    shopeepayy: "shopeepay",
    sopay: "shopeepay",
    spay: "shopeepay",
    gopayy: "gopay",
    danah: "dana",
    ovoo: "ovo",
    bcas: "bca",
    seabankk: "seabank",
    mandirii: "mandiri",
    brii: "bri",
    tunaii: "tunai",
    saldoo: "saldo",
    sldo: "saldo",
    utangg: "utang",
    hutangg: "hutang",
    cicilann: "cicilan",
    paylaterr: "paylater",
    targett: "target",
    nabungg: "nabung",
    tabungann: "tabungan"
  };

  return text
    .split(/\s+/)
    .map((word) => {
      const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!clean) return word;
      if (aliasMap[clean]) return aliasMap[clean];

      const candidates = [
        "saldo",
        "utang",
        "cicilan",
        "paylater",
        "target",
        "tabungan",
        ...settings.accounts.map((a) => a.name.toLowerCase())
      ];

      if (clean.length >= 4) {
        let best = null;
        let bestDist = Infinity;
        for (const cand of candidates) {
          if (Math.abs(cand.length - clean.length) > 2) continue;
          const dist = levenshtein(clean, cand);
          const maxAllowed = cand.length >= 7 ? 2 : 1;
          if (dist <= maxAllowed && dist < bestDist) {
            best = cand;
            bestDist = dist;
          }
        }
        if (best) return best;
      }
      return word;
    })
    .join(" ");
}

// =========================================================
// RENTANG WAKTU & PERIODE BERBASIS INPUT "GAJI"
// =========================================================
function isSalaryTransaction(tx) {
  if (!tx) return false;
  const note = String(tx.note || "").toLowerCase();
  const cat = String(tx.category || "").toLowerCase();
  return tx.type === "income" && (/\bgaji\b/.test(note) || cat === "gaji");
}

function getActiveSalaryPeriod() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const defaultStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  const salaryTxList = transactions
    .filter(isSalaryTransaction)
    .sort((a, b) => b.date.localeCompare(a.date));

  if (salaryTxList.length === 0) {
    return {
      startDate: defaultStart,
      endDate: endOfMonth,
      label: `Bulan berjalan (${toLocalDateStr(defaultStart)})`,
      latestSalaryTx: null
    };
  }

  const latest = salaryTxList[0];
  const [y, m, d] = String(latest.date).split("-").map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1);

  return {
    startDate,
    endDate: endOfMonth,
    label: `Sejak input gaji ${latest.date} (${formatRupiah(latest.amount)})`,
    latestSalaryTx: latest
  };
}

function getDateRanges() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const dayOfWeek = today.getDay();
  const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const startOfThisWeek = new Date(today);
  startOfThisWeek.setDate(today.getDate() - diffToMonday);
  const endOfThisWeek = new Date(startOfThisWeek);
  endOfThisWeek.setDate(startOfThisWeek.getDate() + 6);

  const startOfLastWeek = new Date(startOfThisWeek);
  startOfLastWeek.setDate(startOfThisWeek.getDate() - 7);
  const endOfLastWeek = new Date(startOfThisWeek);
  endOfLastWeek.setDate(startOfThisWeek.getDate() - 1);

  const salaryPeriod = getActiveSalaryPeriod();

  const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);

  return {
    today,
    yesterday,
    startOfThisWeek,
    endOfThisWeek,
    startOfLastWeek,
    endOfLastWeek,
    startOfActivePeriod: salaryPeriod.startDate,
    endOfActivePeriod: salaryPeriod.endDate,
    activePeriodLabel: salaryPeriod.label,
    latestSalaryTx: salaryPeriod.latestSalaryTx,
    startOfLastMonth,
    endOfLastMonth
  };
}

function filterTxByRange(startDate, endDate) {
  const startStr = toLocalDateStr(startDate);
  const endStr = toLocalDateStr(endDate);
  return transactions.filter((tx) => tx.date >= startStr && tx.date <= endStr);
}

// =========================================================
// INISIALISASI & NAVIGASI (6 MENU)
// =========================================================
document.addEventListener("DOMContentLoaded", () => {
  initFormOptions();
  switchTab(uiPrefs.activeTab || "tab-home", false);
  applyUiVisibility();
  applyAllCollapsibleForms();
  updateAiBadge();
  bindEvents();
  refreshAll(false);
});

function switchTab(tabId, save = true) {
  const target = document.getElementById(tabId);
  if (!target) return;

  document.querySelectorAll(".tab-view").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".dock-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-tab") === tabId);
  });

  target.classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (tabId === "tab-savings") {
    renderSavings();
    renderGoals();
  } else if (tabId === "tab-debts") {
    renderDebts();
  } else if (tabId === "tab-analytics") {
    renderGoals();
    renderBudgetAndChart();
  } else if (tabId === "tab-history") {
    renderTransactionTable();
  }

  if (save) {
    uiPrefs.activeTab = tabId;
    saveJSON(KEYS.UI_PREFS, uiPrefs);
  }
}

function initFormOptions() {
  const todayStr = toLocalDateStr(new Date());
  document.getElementById("txDate").value = todayStr;
  document.getElementById("receiptDate").value = todayStr;
  document.getElementById("monthlySalaryInput").value = settings.monthlySalary || "";
  const emergEl = document.getElementById("emergencyFundInput");
  if (emergEl) emergEl.value = settings.emergencyAllocation || "";

  updateCategorySelect("expense");
  populateReceiptCategories();
  populateAccountSelects();
  populateFilterCategories();
}

function populateReceiptCategories() {
  const receiptCatEl = document.getElementById("receiptCategory");
  if (!receiptCatEl) return;
  const prev = receiptCatEl.value;
  const expCats = getExpenseCategories();
  receiptCatEl.innerHTML = expCats.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
  if (prev && expCats.includes(prev)) receiptCatEl.value = prev;
}

function populateFilterCategories() {
  const filterCat = document.getElementById("filterCategory");
  if (!filterCat) return;
  const prev = filterCat.value || "all";
  const allCats = getAllKnownCategories();
  filterCat.innerHTML =
    `<option value="all">Semua Kategori</option>` +
    allCats.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
  if (prev === "all" || allCats.includes(prev)) filterCat.value = prev;
}

function populateAccountSelects() {
  const accSelect = document.getElementById("txAccount");
  const toAccSelect = document.getElementById("txToAccount");
  const savAccSelect = document.getElementById("savingsAccount");
  const recAccSelect = document.getElementById("receiptAccount");

  const prevAcc = accSelect.value;
  const prevToAcc = toAccSelect.value;
  const prevSavAcc = savAccSelect ? savAccSelect.value : "";
  const prevRecAcc = recAccSelect ? recAccSelect.value : "";

  const html = settings.accounts
    .map((a) => `<option value="${escapeHtml(a.name)}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`)
    .join("");

  accSelect.innerHTML = html;
  toAccSelect.innerHTML = html;
  if (savAccSelect) savAccSelect.innerHTML = html;
  if (recAccSelect) recAccSelect.innerHTML = html;

  if (prevAcc && settings.accounts.some((a) => a.name === prevAcc)) accSelect.value = prevAcc;
  if (prevToAcc && settings.accounts.some((a) => a.name === prevToAcc)) {
    toAccSelect.value = prevToAcc;
  } else if (settings.accounts.length > 1) {
    toAccSelect.selectedIndex = 1;
  }
  if (savAccSelect && prevSavAcc && settings.accounts.some((a) => a.name === prevSavAcc)) {
    savAccSelect.value = prevSavAcc;
  }
  if (recAccSelect && prevRecAcc && settings.accounts.some((a) => a.name === prevRecAcc)) {
    recAccSelect.value = prevRecAcc;
  }
}

function updateCategorySelect(type) {
  const catSelect = document.getElementById("txCategory");
  const labelCat = document.getElementById("labelCategory");
  const labelToAccount = document.getElementById("labelToAccount");

  if (type === "transfer") {
    labelCat.classList.add("hidden");
    labelToAccount.classList.remove("hidden");
    return;
  }

  labelCat.classList.remove("hidden");
  labelToAccount.classList.add("hidden");

  if (type === "set_balance") {
    catSelect.innerHTML = `<option value="Posisi Saldo">Posisi Saldo</option>`;
    return;
  }

  const list = type === "income" ? INCOME_CATEGORIES : getExpenseCategories();
  catSelect.innerHTML = list.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
}

function bindEvents() {
  document.querySelectorAll(".dock-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchTab(btn.getAttribute("data-tab"), true);
    });
  });

  document.querySelectorAll("[data-collapse]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prefKey = btn.getAttribute("data-collapse");
      uiPrefs[prefKey] = !uiPrefs[prefKey];
      applyAllCollapsibleForms();
    });
  });

  document.getElementById("txType").addEventListener("change", (e) => {
    updateCategorySelect(e.target.value);
  });

  // Scan Struk / Nota
  document.getElementById("btnScanReceipt")?.addEventListener("click", handleScanReceipt);
  document.getElementById("btnSaveReceiptTx")?.addEventListener("click", saveScannedReceiptTx);

  // 1. Submit Form Transaksi / Saldo / Pindah Akun
  document.getElementById("manualForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = document.getElementById("txType").value;
    const amount = Number(document.getElementById("txAmount").value);
    const account = resolveExistingAccountName(document.getElementById("txAccount").value);
    const toAccount = resolveExistingAccountName(document.getElementById("txToAccount").value);
    const category =
      type === "transfer"
        ? "Pindah Akun"
        : type === "set_balance"
          ? "Posisi Saldo"
          : document.getElementById("txCategory").value;
    const date = document.getElementById("txDate").value;
    const note = document.getElementById("txNote").value.trim();

    if (type === "transfer" && account === toAccount) {
      alert("Akun asal dan akun tujuan tidak boleh sama.");
      return;
    }

    addTransaction({ type, amount, category, account, toAccount, date, note });
    e.target.reset();
    document.getElementById("txDate").value = toLocalDateStr(new Date());
    updateCategorySelect("expense");
    uiPrefs.manualFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-home", true);
  });

  // 2. Submit Form Tanggungan / Cicilan / PayLater
  document.getElementById("debtMode").addEventListener("change", (e) => {
    document.getElementById("installmentFields").classList.toggle("hidden", e.target.value !== "installment");
  });

  document.getElementById("debtForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const mode = document.getElementById("debtMode").value;
    const totalAmount = Number(document.getElementById("debtAmount").value);
    const party = document.getElementById("debtParty").value.trim();
    const dueDate = document.getElementById("debtDueDate").value;
    if (!totalAmount || !party) return;

    const tenor = mode === "installment" ? Math.max(1, Number(document.getElementById("debtTenorMonths").value) || 6) : 1;
    const customMonthly = Number(document.getElementById("debtMonthlyAmount").value) || 0;
    const monthlyInstallment = mode === "installment" ? (customMonthly > 0 ? customMonthly : Math.ceil(totalAmount / tenor)) : totalAmount;

    addDebtItem({
      mode,
      totalAmount,
      remainingAmount: totalAmount,
      monthlyInstallment,
      tenorMonths: tenor,
      paidMonths: 0,
      party,
      dueDate
    });

    e.target.reset();
    document.getElementById("debtTenorMonths").value = "6";
    document.getElementById("installmentFields").classList.remove("hidden");
    uiPrefs.debtFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-debts", true);
  });

  // 3. Submit Form Tabungan
  document.getElementById("savingsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const action = document.getElementById("savingsAction").value;
    const amount = Number(document.getElementById("savingsAmount").value);
    const account = resolveExistingAccountName(document.getElementById("savingsAccount").value);
    const note =
      document.getElementById("savingsNote").value.trim() ||
      (action === "deposit" ? `Nabung (${account})` : `Tarik tabungan ke ${account}`);
    if (!amount || amount <= 0) return;

    applySavingsChange(action, amount, note, account);
    e.target.reset();
    uiPrefs.savingsFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-savings", true);
  });

  // 4. Submit Form Target / Impian
  document.getElementById("goalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = document.getElementById("goalTitle").value.trim();
    const targetAmount = Number(document.getElementById("goalTargetAmount").value);
    const savedAmount = Number(document.getElementById("goalSavedAmount").value) || 0;
    const months = Math.max(1, Number(document.getElementById("goalMonths").value) || 12);
    if (!title || !targetAmount) return;

    addGoalItem({ title, targetAmount, savedAmount, months });
    e.target.reset();
    document.getElementById("goalSavedAmount").value = "0";
    document.getElementById("goalMonths").value = "12";
    uiPrefs.goalFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-savings", true);
  });

  // Limit Pengeluaran Otomatis
  document.getElementById("btnAutoLimit").addEventListener("click", applyAutoBudgetLimits);
  document.getElementById("monthlySalaryInput").addEventListener("change", (e) => {
    settings.monthlySalary = Number(e.target.value) || 0;
    saveJSON(KEYS.SETTINGS, settings);
  });
  document.getElementById("emergencyFundInput")?.addEventListener("change", (e) => {
    settings.emergencyAllocation = Number(e.target.value) || 0;
    saveJSON(KEYS.SETTINGS, settings);
  });

  // Quick Input (hanya mencocokkan sumber dana yang sudah ada)
  document.getElementById("quickForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inputEl = document.getElementById("quickInput");
    const feedbackEl = document.getElementById("quickFeedback");
    const btn = document.getElementById("btnQuickSubmit");
    const rawText = inputEl.value.trim();
    if (!rawText) return;

    const cleanedText = fixCommonTypos(rawText);
    btn.disabled = true;
    btn.textContent = "Memproses...";
    feedbackEl.textContent =
      cleanedText !== rawText.toLowerCase()
        ? `Koreksi typo: "${cleanedText}"...`
        : "Menganalisis input...";

    try {
      let result = null;
      if (canUseAiApi()) {
        result = await parseQuickInputWithAi(rawText, cleanedText);
      } else {
        result = parseQuickInputLocal(cleanedText, rawText);
      }

      if (result.kind === "goal") {
        addGoalItem({
          title: result.title || rawText,
          targetAmount: result.targetAmount || 10000000,
          savedAmount: 0,
          months: result.months || 12
        });
        feedbackEl.textContent = `Target "${result.title || rawText}" ditambahkan (${result.months || 12} bulan).`;
      } else if (result.kind === "savings") {
        const acc = resolveExistingAccountName(result.account || detectAccountFromText(cleanedText.toLowerCase()));
        applySavingsChange(result.action || "deposit", result.amount, rawText, acc);
        feedbackEl.textContent =
          result.action === "withdraw"
            ? `Tarik tabungan ${formatRupiah(result.amount)} masuk ke ${acc}.`
            : `Tabungan ${formatRupiah(result.amount)} dicatat ke Tabungan (${acc}).`;
      } else if (result.kind === "debt") {
        addDebtItem({
          mode: result.mode || "installment",
          totalAmount: result.amount,
          remainingAmount: result.amount,
          monthlyInstallment: result.monthlyInstallment || Math.ceil(result.amount / (result.tenorMonths || 6)),
          tenorMonths: result.tenorMonths || 6,
          paidMonths: 0,
          party: result.party || rawText,
          dueDate: ""
        });
        feedbackEl.textContent = `Direkap ke Tanggungan: ${result.party || rawText} (${formatRupiah(result.amount)})`;
      } else {
        const items = Array.isArray(result.items) ? result.items : [result];
        items.forEach((item) => addTransaction(item, false));
        saveJSON(KEYS.TRANSACTIONS, transactions);
        refreshAll(false);

        const summary = items
          .map((i) => {
            const acc = resolveExistingAccountName(i.account);
            if (i.type === "set_balance") return `Saldo ${acc} diatur ke ${formatRupiah(i.amount)}`;
            return `${i.note} (${i.type === "income" ? "+" : "-"}${formatRupiah(i.amount)} • ${acc} • ${i.category})`;
          })
          .join(", ");
        feedbackEl.textContent = `Tersimpan: ${summary}`;
      }

      inputEl.value = "";
    } catch {
      const fallback = parseQuickInputLocal(cleanedText, rawText);
      if (fallback.kind === "savings") {
        applySavingsChange(fallback.action || "deposit", fallback.amount, rawText, detectAccountFromText(cleanedText.toLowerCase()));
        feedbackEl.textContent = `Tabungan ${formatRupiah(fallback.amount)} dicatat.`;
      } else if (fallback.kind === "goal") {
        addGoalItem({
          title: fallback.title,
          targetAmount: fallback.targetAmount,
          savedAmount: 0,
          months: fallback.months
        });
        feedbackEl.textContent = `Target "${fallback.title}" ditambahkan.`;
      } else if (fallback.kind === "debt") {
        addDebtItem({
          mode: fallback.mode,
          totalAmount: fallback.amount,
          remainingAmount: fallback.amount,
          monthlyInstallment: fallback.monthlyInstallment,
          tenorMonths: fallback.tenorMonths,
          paidMonths: 0,
          party: fallback.party,
          dueDate: ""
        });
        feedbackEl.textContent = `Tanggungan "${fallback.party}" ditambahkan.`;
      } else {
        const items = fallback.items || [fallback];
        items.forEach((item) => addTransaction(item, false));
        saveJSON(KEYS.TRANSACTIONS, transactions);
        refreshAll(false);
        feedbackEl.textContent = `Tersimpan: ${items[0].note}`;
      }
      inputEl.value = "";
    } finally {
      btn.disabled = false;
      btn.textContent = "Catat";
    }
  });

  // Tombol Mata + Nama Bagian
  document.querySelectorAll("[data-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-toggle");
      uiPrefs[key] = !uiPrefs[key];
      saveJSON(KEYS.UI_PREFS, uiPrefs);
      applyUiVisibility();
      if (key === "tipsThisMonth" && uiPrefs.tipsThisMonth) {
        updateSmartTips(false);
      }
    });
  });

  document.getElementById("btnRefreshEval")?.addEventListener("click", () => {
    renderEvaluations();
  });

  document.getElementById("btnForceRefreshTips").addEventListener("click", () => {
    refreshAll(true);
  });

  ["filterSearch", "filterType", "filterCategory", "filterMonth"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderTransactionTable);
  });

  document.getElementById("btnSettings").addEventListener("click", openSettingsModal);
  document.getElementById("btnCloseSettings").addEventListener("click", () => {
    document.getElementById("settingsModal").classList.add("hidden");
  });
  document.getElementById("btnAddCategory")?.addEventListener("click", addCustomExpenseCategory);
  document.getElementById("btnAddAccount").addEventListener("click", addCustomAccount);
  document.getElementById("btnSaveSettings").addEventListener("click", saveSettingsFromModal);

  document.getElementById("btnExportJson").addEventListener("click", exportJsonBackup);
  document.getElementById("inputImportJson").addEventListener("change", importJsonBackup);
  document.getElementById("btnExportCsv").addEventListener("click", exportCsvReport);
}

function applyAllCollapsibleForms() {
  const map = [
    { key: "manualFormOpen", wrapperId: "manualFormWrapper", btnId: "btnToggleManualForm" },
    { key: "debtFormOpen", wrapperId: "debtFormWrapper", btnId: "btnToggleDebtForm" },
    { key: "savingsFormOpen", wrapperId: "savingsFormWrapper", btnId: "btnToggleSavingsForm" },
    { key: "goalFormOpen", wrapperId: "goalFormWrapper", btnId: "btnToggleGoalForm" }
  ];

  map.forEach(({ key, wrapperId, btnId }) => {
    const isOpen = Boolean(uiPrefs[key]);
    document.getElementById(wrapperId)?.classList.toggle("hidden", !isOpen);
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.setAttribute("aria-expanded", String(isOpen));
      btn.textContent = isOpen ? "Tutup Form" : "Buka Form";
    }
  });
}

function setEyeButtonState(btnId, isVisible, labelTitle) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.classList.toggle("is-hidden", !isVisible);
  btn.querySelector(".eye-icon").innerHTML = isVisible ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
  btn.querySelector(".eye-label").textContent = labelTitle;
}

function applyUiVisibility() {
  document.getElementById("boxEvalLastWeek").classList.toggle("hidden", !uiPrefs.evalLastWeek);
  setEyeButtonState("btnToggleEvalWeek", uiPrefs.evalLastWeek, "Minggu Kemarin");

  document.getElementById("boxEvalLastMonth").classList.toggle("hidden", !uiPrefs.evalLastMonth);
  setEyeButtonState("btnToggleEvalMonth", uiPrefs.evalLastMonth, "Bulan Kemarin");

  document.getElementById("boxTipsThisMonth").classList.toggle("hidden", !uiPrefs.tipsThisMonth);
  setEyeButtonState("btnToggleTipsMonth", uiPrefs.tipsThisMonth, "Tips Periode Ini");
}

// =========================================================
// SCAN STRUK / NOTA (GROQ VISION / GEMINI VISION + OCR LOKAL)
// =========================================================
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.split(",")[1] || "";
      resolve({ base64, dataUrl: result, mimeType: file.type || "image/jpeg" });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function parseReceiptWithAi(file) {
  const { base64, dataUrl, mimeType } = await fileToBase64(file);
  const cats = getExpenseCategories();
  const prompt = `Baca struk/nota ini. Kategori yang tersedia: ${JSON.stringify(cats)}.
Kembalikan JSON murni tanpa markdown:
{"amount":number,"category":"string","date":"YYYY-MM-DD","note":"string"}
Jika tanggal tidak jelas, pakai "${toLocalDateStr(new Date())}".`;

  const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  let raw = "";

  if (provider === "groq") {
    raw = await callGroqChat(
      [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: dataUrl } }
          ]
        }
      ],
      true,
      true
    );
  } else {
    raw = await callGeminiWithParts(
      [
        { text: prompt },
        { inlineData: { mimeType, data: base64 } }
      ],
      true
    );
  }

  return JSON.parse(cleanJsonString(raw));
}

async function parseReceiptLocalOcr(file) {
  if (typeof Tesseract === "undefined") {
    throw new Error("Library OCR lokal belum dimuat");
  }

  const { data } = await Tesseract.recognize(file, "ind+eng");
  const text = data?.text || "";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let totalFromLabel = 0;
  for (const line of lines) {
    if (/(total|jumlah|bayar|tagihan|grand\s*total)/i.test(line)) {
      const m = line.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,8})/);
      if (m) {
        const val = parseInt(m[1].replace(/[.,]/g, ""), 10);
        if (val >= 500 && val <= 100000000) {
          totalFromLabel = Math.max(totalFromLabel, val);
        }
      }
    }
  }

  let maxVal = 0;
  const matches = [...text.matchAll(/\b(\d{1,3}(?:[.,]\d{3})+|\d{4,8})\b/g)];
  for (const m of matches) {
    const cleaned = parseInt(m[1].replace(/[.,]/g, ""), 10);
    if (cleaned >= 1000 && cleaned <= 50000000 && cleaned > maxVal) {
      maxVal = cleaned;
    }
  }

  const firstLine = lines[0] || "Belanja Struk";
  let category = "Belanja Harian";
  try {
    const parsed = parseQuickInputLocal(fixCommonTypos(text), firstLine);
    const firstItem = parsed.items?.[0];
    if (firstItem?.category && firstItem.category !== "Tabungan") {
      category = firstItem.category;
    }
  } catch {
    // Tetap gunakan kategori default Belanja Harian
  }

  return {
    amount: totalFromLabel || maxVal || 0,
    category,
    date: toLocalDateStr(new Date()),
    note: firstLine.slice(0, 60)
  };
}

async function handleScanReceipt() {
  const fileInput = document.getElementById("receiptFileInput");
  const feedbackEl = document.getElementById("receiptFeedback");
  const previewBox = document.getElementById("receiptPreviewBox");
  const btn = document.getElementById("btnScanReceipt");

  const file = fileInput?.files?.[0];
  if (!file) {
    feedbackEl.textContent = "Pilih atau ambil foto struk terlebih dahulu.";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Membaca...";
  feedbackEl.textContent = "Sedang memindai struk...";

  try {
    let parsed = null;
    let modeUsed = "OCR Lokal";

    if (canUseAiApi()) {
      try {
        parsed = await parseReceiptWithAi(file);
        const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
        modeUsed = provider === "groq" ? "AI Groq" : "AI Gemini";
      } catch {
        feedbackEl.textContent = "Beralih ke OCR lokal untuk membaca struk...";
        parsed = await parseReceiptLocalOcr(file);
      }
    } else {
      parsed = await parseReceiptLocalOcr(file);
    }

    document.getElementById("receiptAmount").value = Number(parsed.amount) || 0;
    const catSelect = document.getElementById("receiptCategory");
    if (parsed.category && [...catSelect.options].some((o) => o.value === parsed.category)) {
      catSelect.value = parsed.category;
    }
    document.getElementById("receiptDate").value = parsed.date || toLocalDateStr(new Date());
    document.getElementById("receiptNote").value = parsed.note || "Belanja Struk";

    previewBox.classList.remove("hidden");
    feedbackEl.textContent = `Struk terbaca (${modeUsed}). Periksa hasil di bawah lalu klik Simpan.`;
  } catch (err) {
    feedbackEl.textContent = `Gagal membaca struk: ${err.message || "Coba foto yang lebih jelas."}`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Baca Struk";
  }
}

function saveScannedReceiptTx() {
  const amount = Number(document.getElementById("receiptAmount").value);
  const category = document.getElementById("receiptCategory").value || "Belanja Harian";
  const account = resolveExistingAccountName(document.getElementById("receiptAccount").value);
  const date = document.getElementById("receiptDate").value || toLocalDateStr(new Date());
  const note = document.getElementById("receiptNote").value.trim() || "Belanja Struk";

  if (!amount || amount <= 0) {
    alert("Nominal dari struk harus lebih dari 0.");
    return;
  }

  addTransaction({
    type: "expense",
    amount,
    category,
    account,
    date,
    note
  });

  document.getElementById("receiptFileInput").value = "";
  document.getElementById("receiptPreviewBox").classList.add("hidden");
  document.getElementById("receiptFeedback").textContent = `Transaksi struk "${note}" (${formatRupiah(amount)}) berhasil disimpan.`;
  switchTab("tab-home", true);
}

// =========================================================
// SALDO AKUN, TRANSAKSI & TABUNGAN
// =========================================================
function computeAccountBalances() {
  const balances = {};
  settings.accounts.forEach((a) => {
    balances[a.name] = 0;
  });

  const chronological = [...transactions].reverse();
  chronological.forEach((tx) => {
    const src = resolveExistingAccountName(tx.account || tx.wallet);
    const dst = tx.toAccount || tx.toWallet ? resolveExistingAccountName(tx.toAccount || tx.toWallet) : "";
    if (!(src in balances)) balances[src] = 0;

    if (tx.type === "set_balance") {
      balances[src] = Number(tx.amount) || 0;
    } else if (tx.type === "income") {
      balances[src] += tx.amount;
    } else if (tx.type === "expense") {
      balances[src] -= tx.amount;
    } else if (tx.type === "transfer") {
      if (dst && !(dst in balances)) balances[dst] = 0;
      balances[src] -= tx.amount;
      if (dst) balances[dst] += tx.amount;
    }
  });

  return balances;
}

function applySavingsChange(action, amount, note, account) {
  const val = Number(amount) || 0;
  if (val <= 0) return;

  const accResolved = resolveExistingAccountName(account);
  const entryId = generateId();
  const dateStr = toLocalDateStr(new Date());

  if (action === "withdraw") {
    savings.balance = Math.max(0, (savings.balance || 0) - val);
    addTransaction({
      type: "income",
      amount: val,
      category: "Tabungan",
      account: accResolved,
      date: dateStr,
      note: note || `Tarik tabungan ke ${accResolved}`,
      savingsId: entryId,
      savingsAction: "withdraw"
    });
  } else {
    savings.balance = (savings.balance || 0) + val;
    addTransaction({
      type: "expense",
      amount: val,
      category: "Tabungan",
      account: accResolved,
      date: dateStr,
      note: note || `Nabung (${accResolved})`,
      savingsId: entryId,
      savingsAction: "deposit"
    });
  }

  savings.logs = Array.isArray(savings.logs) ? savings.logs : [];
  savings.logs.unshift({
    id: entryId,
    action,
    amount: val,
    note,
    date: dateStr
  });
  savings.logs = savings.logs.slice(0, 30);

  saveJSON(KEYS.SAVINGS, savings);
  renderSavings();
  renderGoals();
}

function renderSavings() {
  const tabEl = document.getElementById("totalSavingsTab");
  if (tabEl) tabEl.textContent = formatRupiah(savings.balance || 0);

  const listEl = document.getElementById("savingsHistoryList");
  if (!listEl) return;

  const logs = Array.isArray(savings.logs) ? savings.logs : [];
  if (logs.length === 0) {
    listEl.innerHTML = `<p class="muted tiny-text">Belum ada riwayat tabungan. Akumulasi saat ini: <strong>${formatRupiah(savings.balance || 0)}</strong>.</p>`;
    return;
  }

  listEl.innerHTML = logs
    .map((l) => {
      const sign = l.action === "withdraw" ? "-" : "+";
      return `<div class="mini-log-item"><span>${escapeHtml(l.note)} (${escapeHtml(l.date)})</span><strong>${sign}${formatRupiah(l.amount)}</strong></div>`;
    })
    .join("");
}

// Catat transaksi HANYA memakai akun yang sudah terdaftar di settings.accounts (tidak menambah akun baru)
function addTransaction(data, shouldRefresh = true) {
  const accName = resolveExistingAccountName(data.account || data.wallet);
  const toAccName = data.toAccount || data.toWallet ? resolveExistingAccountName(data.toAccount || data.toWallet) : "";

  const tx = {
    id: generateId(),
    type: data.type || "expense",
    amount: Number(data.amount) || 0,
    category: data.category || "Lainnya",
    account: accName,
    toAccount: toAccName,
    date: data.date || toLocalDateStr(new Date()),
    note: data.note || "Transaksi",
    savingsId: data.savingsId || "",
    savingsAction: data.savingsAction || ""
  };

  transactions.unshift(tx);
  transactions.sort((a, b) => b.date.localeCompare(a.date));

  if (shouldRefresh) {
    saveJSON(KEYS.TRANSACTIONS, transactions);
    refreshAll(false);
  }
}

function revertSavingsForDeletedTx(tx) {
  if (!tx) return;
  const amt = Number(tx.amount) || 0;
  if (amt <= 0) return;

  const isSavingsTx = Boolean(tx.savingsId) || tx.category === "Tabungan";
  if (!isSavingsTx) return;

  const action = tx.savingsAction || (tx.type === "income" ? "withdraw" : "deposit");
  savings.balance = Number(savings.balance) || 0;
  savings.logs = Array.isArray(savings.logs) ? savings.logs : [];

  if (action === "deposit") {
    savings.balance = Math.max(0, savings.balance - amt);
  } else if (action === "withdraw") {
    savings.balance = savings.balance + amt;
  }

  if (tx.savingsId) {
    savings.logs = savings.logs.filter((l) => l.id !== tx.savingsId);
  } else {
    const idx = savings.logs.findIndex(
      (l) => l.action === action && Number(l.amount) === amt && l.date === tx.date
    );
    if (idx !== -1) {
      savings.logs.splice(idx, 1);
    }
  }

  saveJSON(KEYS.SAVINGS, savings);
}

function deleteTransaction(id) {
  const target = transactions.find((t) => t.id === id);
  if (!target) return;

  revertSavingsForDeletedTx(target);
  transactions = transactions.filter((t) => t.id !== id);
  saveJSON(KEYS.TRANSACTIONS, transactions);
  refreshAll(false);
}

// =========================================================
// TANGGUNGAN (UTANG, CICILAN & PAYLATER)
// =========================================================
function addDebtItem(item) {
  debts.unshift({
    id: generateId(),
    mode: item.mode || "installment",
    totalAmount: Number(item.totalAmount) || 0,
    remainingAmount: Number(item.remainingAmount) ?? Number(item.totalAmount) ?? 0,
    monthlyInstallment: Number(item.monthlyInstallment) || 0,
    tenorMonths: Number(item.tenorMonths) || 1,
    paidMonths: Number(item.paidMonths) || 0,
    party: item.party || "Tanggungan",
    dueDate: item.dueDate || "",
    status: "unpaid",
    createdAt: toLocalDateStr(new Date())
  });
  saveJSON(KEYS.DEBTS, debts);
  renderDebts();
  renderSummaryCards();
}

function payInstallment(id) {
  const target = debts.find((d) => d.id === id);
  if (!target || target.status === "paid") return;

  const stepAmount = Math.min(target.remainingAmount, target.monthlyInstallment || target.remainingAmount);
  target.remainingAmount = Math.max(0, target.remainingAmount - stepAmount);
  target.paidMonths = (target.paidMonths || 0) + 1;
  if (target.remainingAmount <= 0) {
    target.status = "paid";
    target.paidAt = toLocalDateStr(new Date());
  }

  saveJSON(KEYS.DEBTS, debts);
  addTransaction({
    type: target.mode === "receivable" ? "income" : "expense",
    amount: stepAmount,
    category: target.mode === "receivable" ? "Transfer Masuk" : "Cicilan / Tanggungan",
    account: getDefaultAccountName(),
    date: toLocalDateStr(new Date()),
    note: `Cicilan ke-${target.paidMonths}: ${target.party}`
  });

  renderDebts();
}

function settleDebt(id) {
  const target = debts.find((d) => d.id === id);
  if (!target || target.status === "paid") return;

  const payNow = target.remainingAmount;
  target.remainingAmount = 0;
  target.status = "paid";
  target.paidAt = toLocalDateStr(new Date());
  saveJSON(KEYS.DEBTS, debts);

  addTransaction({
    type: target.mode === "receivable" ? "income" : "expense",
    amount: payNow,
    category: target.mode === "receivable" ? "Transfer Masuk" : "Cicilan / Tanggungan",
    account: getDefaultAccountName(),
    date: toLocalDateStr(new Date()),
    note: `Pelunasan: ${target.party}`
  });

  renderDebts();
}

function deleteDebt(id) {
  debts = debts.filter((d) => d.id !== id);
  saveJSON(KEYS.DEBTS, debts);
  renderDebts();
  renderSummaryCards();
}

function getActiveMonthlyInstallmentsTotal() {
  return debts
    .filter((d) => d.status !== "paid" && d.mode !== "receivable")
    .reduce((sum, d) => {
      if (d.mode === "installment") {
        return sum + Math.min(d.remainingAmount, d.monthlyInstallment || d.remainingAmount);
      }
      return sum + d.remainingAmount;
    }, 0);
}

function renderDebts() {
  const unpaidPayable = debts
    .filter((d) => d.status !== "paid" && d.mode !== "receivable")
    .reduce((s, d) => s + d.remainingAmount, 0);

  const pill = document.getElementById("debtSummaryPill");
  if (pill) pill.textContent = `Tanggungan Belum Lunas: ${formatRupiah(unpaidPayable)}`;

  const html =
    debts.length === 0
      ? `<p class="muted tiny-text">Belum ada utang, cicilan, atau paylater yang direkap.</p>`
      : debts
          .map((d) => {
            const isPaid = d.status === "paid";
            const modeLabel =
              d.mode === "receivable"
                ? "Piutang"
                : d.mode === "installment"
                  ? `Cicilan/PayLater (${d.paidMonths || 0}/${d.tenorMonths} bln • ${formatRupiah(d.monthlyInstallment)}/bln)`
                  : "Utang Sekali Bayar";
            const dueText = d.dueDate ? ` • Jatuh tempo: ${d.dueDate}` : "";
            const statusText = isPaid ? `Lunas (${d.paidAt || ""})` : `Sisa: ${formatRupiah(d.remainingAmount)}`;

            return `
              <div class="debt-item ${isPaid ? "paid" : ""}">
                <div>
                  <div class="debt-title">${escapeHtml(d.party)} — Total ${formatRupiah(d.totalAmount)}</div>
                  <div class="debt-meta">${modeLabel} • ${statusText}${dueText}</div>
                </div>
                <div class="debt-actions">
                  ${
                    !isPaid && d.mode === "installment"
                      ? `<button type="button" class="btn-settle" onclick="payInstallment('${d.id}')">Bayar Cicilan (${formatRupiah(Math.min(d.remainingAmount, d.monthlyInstallment))})</button>`
                      : ""
                  }
                  ${
                    !isPaid
                      ? `<button type="button" class="btn-chip accent" onclick="settleDebt('${d.id}')">Lunasi Sisa</button>`
                      : ""
                  }
                  <button type="button" class="btn-delete" onclick="deleteDebt('${d.id}')">Hapus</button>
                </div>
              </div>
            `;
          })
          .join("");

  const elDebts = document.getElementById("debtListTabDebts");
  if (elDebts) elDebts.innerHTML = html;
}

// =========================================================
// TARGET / IMPIAN & ESTIMASI TERWUJUDNYA
// =========================================================
function addGoalItem(item) {
  goals.unshift({
    id: generateId(),
    title: item.title,
    targetAmount: Number(item.targetAmount) || 0,
    savedAmount: Number(item.savedAmount) || 0,
    months: Math.max(1, Number(item.months) || 12),
    createdAt: toLocalDateStr(new Date())
  });
  saveJSON(KEYS.GOALS, goals);
  renderGoals();
}

function addTopUpToGoal(id, topUpAmount = 100000) {
  const g = goals.find((item) => item.id === id);
  if (!g) return;
  g.savedAmount = (g.savedAmount || 0) + topUpAmount;
  saveJSON(KEYS.GOALS, goals);
  renderGoals();
}

function deleteGoal(id) {
  goals = goals.filter((g) => g.id !== id);
  saveJSON(KEYS.GOALS, goals);
  renderGoals();
}

function getEstimatedMonthlyCapacity() {
  const r = getDateRanges();
  const periodTx = filterTxByRange(r.startOfActivePeriod, r.endOfActivePeriod);
  const periodIncome = periodTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const periodExpense = periodTx
    .filter((t) => t.type === "expense" && t.category !== "Tabungan")
    .reduce((s, t) => s + t.amount, 0);
  const salaryRef = r.latestSalaryTx ? Number(r.latestSalaryTx.amount) : 0;
  const incomeRef = Number(settings.monthlySalary) > 0 ? Number(settings.monthlySalary) : salaryRef || periodIncome;
  const installments = getActiveMonthlyInstallmentsTotal();

  const netSurplus = Math.max(0, incomeRef - periodExpense - installments);
  return Math.max(100000, Math.round((netSurplus * 0.4) / 10000) * 10000);
}

function buildGoalEstimateMessage(goal) {
  const remaining = Math.max(0, (goal.targetAmount || 0) - (goal.savedAmount || 0));
  if (remaining <= 0) {
    return `Estimasi terwujudnya: Target "${goal.title}" sudah tercapai (100%).`;
  }

  const targetMonths = Math.max(1, goal.months || 12);
  const requiredPerMonth = Math.ceil(remaining / targetMonths);
  const capacityPerMonth = getEstimatedMonthlyCapacity();

  if (capacityPerMonth >= requiredPerMonth) {
    return `Estimasi terwujudnya: Dengan alokasi sekitar ${formatRupiah(requiredPerMonth)}/bulan (estimasi kapasitas alokasi ~${formatRupiah(capacityPerMonth)}/bulan), target "${goal.title}" diperkirakan terwujud dalam ${targetMonths} bulan.`;
  }

  const realisticMonths = Math.ceil(remaining / Math.max(1, capacityPerMonth));
  return `Estimasi terwujudnya: Butuh ${formatRupiah(requiredPerMonth)}/bulan untuk ${targetMonths} bulan. Dengan kapasitas saat ini (~${formatRupiah(capacityPerMonth)}/bulan), estimasi terwujudnya sekitar ${realisticMonths} bulan.`;
}

function renderGoals() {
  const badge = document.getElementById("goalCountBadge");
  if (badge) badge.textContent = `${goals.length} Target`;

  const html =
    goals.length === 0
      ? `<p class="muted tiny-text">Belum ada target. Ketik misal "target membeli motor dalam satu tahun" di Catat Cepat atau buka Form Target di menu Catat.</p>`
      : goals
          .map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round(((g.savedAmount || 0) / g.targetAmount) * 100)) : 0;
            const estMsg = buildGoalEstimateMessage(g);
            return `
              <div class="goal-card">
                <div class="goal-top">
                  <div>
                    <div class="goal-title">${escapeHtml(g.title)}</div>
                    <div class="goal-meta">Terkumpul ${formatRupiah(g.savedAmount || 0)} dari ${formatRupiah(g.targetAmount)} (${pct}%) • Target ${g.months} bulan</div>
                  </div>
                  <div class="debt-actions">
                    <button type="button" class="btn-settle" onclick="addTopUpToGoal('${g.id}', 100000)">+ Rp100rb</button>
                    <button type="button" class="btn-delete" onclick="deleteGoal('${g.id}')">Hapus</button>
                  </div>
                </div>
                <div class="progress-track" style="width:100%;">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
                <div class="goal-estimate-msg">${escapeHtml(estMsg)}</div>
              </div>
            `;
          })
          .join("");

  const elSav = document.getElementById("goalListTabSavings");
  const elAna = document.getElementById("goalListTabAnalytics");
  if (elSav) elSav.innerHTML = html;
  if (elAna) elAna.innerHTML = html;
}

// =========================================================
// LIMIT PENGELUARAN OTOMATIS:
// BERDASARKAN GAJI - TABUNGAN PERIODE INI - DANA DARURAT - CICILAN (BUKAN SISA SALDO)
// =========================================================
function getSalaryBasedLimitPool() {
  const r = getDateRanges();
  const periodTx = filterTxByRange(r.startOfActivePeriod, r.endOfActivePeriod);
  const periodIncome = periodTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);

  // Acuan murni dari gaji (bukan sisa saldo)
  const salaryInput = Number(document.getElementById("monthlySalaryInput")?.value) || settings.monthlySalary || 0;
  const salaryFromTx = r.latestSalaryTx ? Number(r.latestSalaryTx.amount) : 0;
  const salaryBase = salaryInput > 0 ? salaryInput : salaryFromTx > 0 ? salaryFromTx : periodIncome;

  // Total tabungan bersih pada periode aktif
  const periodSavingsDeposit = periodTx
    .filter((t) => t.type === "expense" && t.category === "Tabungan")
    .reduce((s, t) => s + t.amount, 0);
  const periodSavingsWithdraw = periodTx
    .filter((t) => t.type === "income" && t.category === "Tabungan")
    .reduce((s, t) => s + t.amount, 0);
  const netPeriodSavings = Math.max(0, periodSavingsDeposit - periodSavingsWithdraw);

  // Potongan dana darurat (dari input pengguna atau default 10% gaji)
  const emergInput = Number(document.getElementById("emergencyFundInput")?.value);
  const emergencyFund =
    !Number.isNaN(emergInput) && emergInput > 0
      ? emergInput
      : settings.emergencyAllocation > 0
        ? settings.emergencyAllocation
        : Math.round((salaryBase * 0.1) / 10000) * 10000;

  // Cicilan / tanggungan aktif
  const activeDebts = getActiveMonthlyInstallmentsTotal();

  // Batas dana yang boleh dibelanjakan
  const spendablePool = Math.max(0, salaryBase - netPeriodSavings - emergencyFund - activeDebts);

  return {
    salaryBase,
    netPeriodSavings,
    emergencyFund,
    activeDebts,
    spendablePool
  };
}

function computeLocalBudgets(spendablePool, cats) {
  const n = Math.max(1, cats.length);
  const defaultWeights = {
    "Makan & Minum": 0.38,
    "Tagihan & Kos": 0.25,
    "Transportasi": 0.14,
    "Belanja Harian": 0.12,
    "Hiburan & Kopi": 0.06,
    "Kesehatan": 0.03,
    "Lainnya": 0.02
  };

  let weightSum = 0;
  const rawWeights = cats.map((c) => {
    const w = defaultWeights[c] ?? 1 / n;
    weightSum += w;
    return w;
  });

  const nextBudgets = { ...settings.budgets };
  cats.forEach((cat, idx) => {
    const normW = weightSum > 0 ? rawWeights[idx] / weightSum : 1 / n;
    nextBudgets[cat] = Math.round((spendablePool * normW) / 10000) * 10000;
  });
  return nextBudgets;
}

async function applyAutoBudgetLimits() {
  settings.monthlySalary = Number(document.getElementById("monthlySalaryInput").value) || 0;
  settings.emergencyAllocation = Number(document.getElementById("emergencyFundInput")?.value) || 0;
  saveJSON(KEYS.SETTINGS, settings);

  const cats = getExpenseCategories();
  const poolInfo = getSalaryBasedLimitPool();
  const breakdownEl = document.getElementById("autoLimitBreakdownText");

  if (!poolInfo.salaryBase || poolInfo.salaryBase <= 0) {
    breakdownEl.textContent = "Catat pemasukan gaji atau isi nominal gaji acuan terlebih dahulu.";
    return;
  }

  let nextBudgets = computeLocalBudgets(poolInfo.spendablePool, cats);
  let modeLabel = "Lokal";

  if (canUseAiApi()) {
    try {
      const r = getDateRanges();
      const periodTx = filterTxByRange(r.startOfActivePeriod, r.endOfActivePeriod);
      const periodStats = summarizePeriod(periodTx);

      const prompt = `Bagi batas dana belanja maksimal Rp${poolInfo.spendablePool} (gaji sudah dipotong tabungan, dana darurat, dan tanggungan) ke kategori berikut: ${JSON.stringify(cats)}.
Pengeluaran berjalan per kategori: ${JSON.stringify(periodStats.byCat)}.
Total seluruh kategori jangan melebihi Rp${poolInfo.spendablePool}. Kembalikan JSON object murni dengan key nama kategori dan value angka kelipatan 10000.`;

      const rawAi = await callAiText(prompt, true);
      const aiObj = JSON.parse(cleanJsonString(rawAi));
      cats.forEach((cat) => {
        if (typeof aiObj[cat] === "number" && aiObj[cat] >= 0) {
          nextBudgets[cat] = Math.round(aiObj[cat] / 10000) * 10000;
        }
      });
      const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
      modeLabel = provider === "groq" ? "AI Groq" : "AI Gemini";
    } catch {
      modeLabel = "Lokal";
    }
  }

  settings.budgets = nextBudgets;
  saveJSON(KEYS.SETTINGS, settings);

  const totalLimit = cats.reduce((s, c) => s + (nextBudgets[c] || 0), 0);
  breakdownEl.textContent = `[${modeLabel}] Batas dana belanja bersih periode ini sebesar ${formatRupiah(totalLimit)} siap dipakai.`;

  renderBudgetAndChart();
  updateSmartTips(true);
}

// =========================================================
// RINGKASAN, EVALUASI & TIPS YANG SALING NYAMBUNG (1-2 KALIMAT)
// =========================================================
function refreshAll(forceRefreshTips = false) {
  renderSummaryCards();
  renderSavings();
  renderEvaluations();
  renderBudgetAndChart();
  renderDebts();
  renderGoals();
  renderTransactionTable();
  updateSmartTips(forceRefreshTips);
}

function renderSummaryCards() {
  const balances = computeAccountBalances();
  const totalBalance = Object.values(balances).reduce((a, b) => a + b, 0);
  document.getElementById("totalBalance").textContent = formatRupiah(totalBalance);

  const activeAccounts = Object.entries(balances).filter(([name, bal]) => {
    const hasTx = transactions.some(
      (t) => resolveExistingAccountName(t.account || t.wallet) === name || resolveExistingAccountName(t.toAccount || t.toWallet) === name
    );
    return bal !== 0 || hasTx || name.toLowerCase() === "tunai";
  });

  const container = document.getElementById("accountBreakdown");
  container.innerHTML = activeAccounts
    .map(([name, bal]) => {
      const accType = getAccountType(name);
      return `
        <span class="account-pill">
          <span class="account-tag">${escapeHtml(accType)}</span>
          <span>${escapeHtml(name)}: <strong>${formatRupiah(bal)}</strong></span>
        </span>
      `;
    })
    .join("");

  const ranges = getDateRanges();
  const periodTx = filterTxByRange(ranges.startOfActivePeriod, ranges.endOfActivePeriod);
  const income = periodTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  // Tabungan dikecualikan dari rekap pengeluaran di Beranda
  const expense = periodTx
    .filter((t) => t.type === "expense" && t.category !== "Tabungan")
    .reduce((s, t) => s + t.amount, 0);
  const unpaidDebt = debts
    .filter((d) => d.status !== "paid" && d.mode !== "receivable")
    .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);

  document.getElementById("monthIncome").textContent = formatRupiah(income);
  document.getElementById("monthExpense").textContent = formatRupiah(expense);
  const homeDebtEl = document.getElementById("homeUnpaidDebt");
  if (homeDebtEl) homeDebtEl.textContent = formatRupiah(unpaidDebt);
}

function summarizePeriod(txList) {
  const expenses = txList.filter((t) => t.type === "expense" && t.category !== "Tabungan");
  const incomes = txList.filter((t) => t.type === "income");
  const totalExp = expenses.reduce((s, t) => s + t.amount, 0);
  const totalInc = incomes.reduce((s, t) => s + t.amount, 0);

  const byCat = {};
  const countByCat = {};
  expenses.forEach((t) => {
    byCat[t.category] = (byCat[t.category] || 0) + t.amount;
    countByCat[t.category] = (countByCat[t.category] || 0) + 1;
  });

  const sortedCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const topCat = sortedCats[0] || null;

  return { totalExp, totalInc, countExp: expenses.length, topCat, byCat, countByCat };
}

function limitToMaxTwoSentences(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const parts = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  return parts.slice(0, 2).join(" ").trim();
}

// Evaluasi saling nyambung antara Hari Kemarin -> Minggu Kemarin -> Bulan Kemarin
function renderEvaluations() {
  const r = getDateRanges();
  const periodInfoEl = document.getElementById("periodInfoText");
  if (periodInfoEl) {
    periodInfoEl.textContent = `Periode aktif: ${r.activePeriodLabel}`;
  }

  const yStats = summarizePeriod(filterTxByRange(r.yesterday, r.yesterday));
  const wStats = summarizePeriod(filterTxByRange(r.startOfLastWeek, r.endOfLastWeek));
  const mStats = summarizePeriod(filterTxByRange(r.startOfLastMonth, r.endOfLastMonth));

  document.getElementById("dateEvalYesterday").textContent = toLocalDateStr(r.yesterday);
  document.getElementById("dateEvalLastWeek").textContent =
    `${toLocalDateStr(r.startOfLastWeek)} s.d. ${toLocalDateStr(r.endOfLastWeek)}`;
  document.getElementById("dateEvalLastMonth").textContent =
    `${toLocalDateStr(r.startOfLastMonth)} s.d. ${toLocalDateStr(r.endOfLastMonth)}`;

  // 1. Hari Kemarin
  let textY = "";
  if (yStats.countExp === 0) {
    textY = "Kemarin nggak ada pengeluaran sama sekali, tumben dompet lu selamat.";
  } else {
    const topY = yStats.topCat ? ` paling gede di ${yStats.topCat[0]} (${formatRupiah(yStats.topCat[1])})` : "";
    textY = `Kemarin habis ${formatRupiah(yStats.totalExp)} (${yStats.countExp}x transaksi),${topY}.`;
  }

  // 2. Minggu Kemarin (nyambung ke hari kemarin)
  let textW = "";
  if (wStats.countExp === 0) {
    textW = yStats.countExp > 0
      ? "Minggu kemarin padahal bersih tanpa jajan, jangan sampai kebocoran kemarin keulang minggu ini."
      : "Minggu kemarin juga adem tanpa pengeluaran, pertahanin biar nggak boncos.";
  } else {
    const topW = wStats.topCat ? `${wStats.topCat[0]} (${formatRupiah(wStats.topCat[1])})` : "-";
    const linkY = yStats.topCat && wStats.topCat && yStats.topCat[0] === wStats.topCat[0]
      ? ` Kebiasaan boros di ${topW} masih lanjut sampai kemarin.`
      : ` Pos paling nyedot duit minggu kemarin ada di ${topW}.`;
    textW = limitToMaxTwoSentences(`Total minggu kemarin tembus ${formatRupiah(wStats.totalExp)}.${linkY}`);
  }

  // 3. Bulan Kemarin (nyambung ke tren mingguan)
  let textM = "";
  if (mStats.countExp === 0) {
    textM = "Bulan kemarin belum ada catatan jajan, sekarang waktunya kontrol arus kas dari awal.";
  } else {
    const topM = mStats.topCat ? `${mStats.topCat[0]} (${formatRupiah(mStats.topCat[1])})` : "-";
    const compareW = wStats.totalExp > 0
      ? ` Ritme minggu kemarin (${formatRupiah(wStats.totalExp)}) kudu direm biar nggak ngulang boncos bulan lalu.`
      : "";
    textM = limitToMaxTwoSentences(`Bulan kemarin total keluar ${formatRupiah(mStats.totalExp)}, juara borosnya di ${topM}.${compareW}`);
  }

  document.getElementById("textEvalYesterday").textContent = textY;
  document.getElementById("textEvalLastWeek").textContent = textW;
  document.getElementById("textEvalLastMonth").textContent = textM;
}

function computeBundleFingerprint(todayStr, weekStr, periodKey, todayStats, weekStats, periodStats, alertSig) {
  return [
    todayStr,
    weekStr,
    periodKey,
    alertSig,
    `d:${todayStats.countExp}:${todayStats.totalExp}`,
    `w:${weekStats.countExp}:${weekStats.totalExp}`,
    `p:${periodStats.countExp}:${periodStats.totalExp}`
  ].join("|");
}

// Tips Hari Ini, Minggu Ini & Periode Ini saling terhubung satu konteks
async function updateSmartTips(forceRefresh = false) {
  const r = getDateRanges();
  const todayStr = toLocalDateStr(r.today);
  const weekStr = toLocalDateStr(r.startOfThisWeek);
  const periodKey = `${toLocalDateStr(r.startOfActivePeriod)}_${toLocalDateStr(r.endOfActivePeriod)}`;

  const todayStats = summarizePeriod(filterTxByRange(r.today, r.today));
  const weekStats = summarizePeriod(filterTxByRange(r.startOfThisWeek, r.endOfThisWeek));
  const periodStats = summarizePeriod(filterTxByRange(r.startOfActivePeriod, r.endOfActivePeriod));

  const budgetAlerts = [];
  Object.entries(periodStats.byCat).forEach(([cat, spent]) => {
    const limit = settings.budgets[cat] || 0;
    if (limit > 0) {
      const ratio = spent / limit;
      if (ratio >= 1) budgetAlerts.push(`${cat}:OVER`);
      else if (ratio >= 0.8) budgetAlerts.push(`${cat}:WARN`);
    }
  });
  const alertSig = budgetAlerts.sort().join(",") || "OK";

  const bundleFp = computeBundleFingerprint(todayStr, weekStr, periodKey, todayStats, weekStats, periodStats, alertSig);
  const textTodayEl = document.getElementById("textTipsToday");
  const textWeekEl = document.getElementById("textTipsThisWeek");
  const textMonthEl = document.getElementById("textTipsThisMonth");
  const metaTodayEl = document.getElementById("metaTipsToday");
  const metaWeekEl = document.getElementById("metaTipsThisWeek");
  const metaMonthEl = document.getElementById("metaTipsThisMonth");

  const hasValidCache =
    !forceRefresh &&
    tipsCache.bundleFingerprint === bundleFp &&
    tipsCache.today?.text &&
    tipsCache.week?.text &&
    tipsCache.month?.text;

  if (hasValidCache) {
    textTodayEl.textContent = limitToMaxTwoSentences(tipsCache.today.text);
    textWeekEl.textContent = limitToMaxTwoSentences(tipsCache.week.text);
    textMonthEl.textContent = limitToMaxTwoSentences(tipsCache.month.text);
    metaTodayEl.textContent = `${tipsCache.today.source} • Stabil`;
    metaWeekEl.textContent = `${tipsCache.week.source} • Stabil`;
    metaMonthEl.textContent = `${tipsCache.month.source} • Stabil`;
    return;
  }

  let coherentTips = null;
  let sourceLabel = "Lokal";

  if (canUseAiApi()) {
    try {
      coherentTips = await generateCoherentTipsWithAi(todayStats, weekStats, periodStats);
      const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
      sourceLabel = provider === "groq" ? "AI Groq" : "AI Gemini";
    } catch {
      coherentTips = null;
    }
  }

  if (!coherentTips) {
    coherentTips = generateCoherentTipsLocal(todayStats, weekStats, periodStats);
    sourceLabel = "Lokal";
  }

  tipsCache = {
    bundleFingerprint: bundleFp,
    today: { text: coherentTips.today, source: sourceLabel },
    week: { text: coherentTips.week, source: sourceLabel },
    month: { text: coherentTips.month, source: sourceLabel }
  };

  textTodayEl.textContent = coherentTips.today;
  textWeekEl.textContent = coherentTips.week;
  textMonthEl.textContent = coherentTips.month;
  metaTodayEl.textContent = `${sourceLabel} • Diperbarui`;
  metaWeekEl.textContent = `${sourceLabel} • Diperbarui`;
  metaMonthEl.textContent = `${sourceLabel} • Diperbarui`;

  saveJSON(KEYS.TIPS_CACHE, tipsCache);
}

function generateCoherentTipsLocal(todayStats, weekStats, periodStats) {
  // Tentukan fokus utama kategori yang paling aktif/kritis agar ketiga tips saling nyambung
  let focusCat = null;
  let overLimit = false;
  let nearLimit = false;

  for (const [cat, spent] of Object.entries(periodStats.byCat)) {
    const limit = settings.budgets[cat] || 0;
    if (limit > 0 && spent >= limit) {
      focusCat = cat;
      overLimit = true;
      break;
    }
    if (limit > 0 && spent >= limit * 0.8) {
      focusCat = cat;
      nearLimit = true;
    }
  }

  if (!focusCat) {
    focusCat = todayStats.topCat?.[0] || weekStats.topCat?.[0] || periodStats.topCat?.[0] || null;
  }

  if (!focusCat) {
    return {
      today: "Hari ini belum ada duit keluar, tahan terus biar nggak jajan impulsif.",
      week: "Karena hari ini masih bersih, minggu ini tinggal jaga ritme biar nggak jebol mendadak.",
      month: "Periode ini masih aman terkendali, sisain ruang buat kebutuhan wajib."
    };
  }

  const todayCount = todayStats.countByCat[focusCat] || 0;
  const todaySpent = todayStats.byCat[focusCat] || 0;
  const weekSpent = weekStats.byCat[focusCat] || 0;
  const periodSpent = periodStats.byCat[focusCat] || 0;
  const limitVal = settings.budgets[focusCat] || 0;

  let todayTip = "";
  let weekTip = "";
  let monthTip = "";

  if (overLimit) {
    todayTip = todayCount > 0
      ? `Hari ini lu masih gesek "${focusCat}" (${formatRupiah(todaySpent)}) padahal jatahnya udah jebol, stop dulu njing.`
      : `Bagus hari ini nggak nambah dosa di "${focusCat}", soalnya limit periode ini udah lewat batas.`;
    weekTip = `Gara-gara "${focusCat}" udah tembus ${formatRupiah(weekSpent)} minggu ini, sisa minggu ini wajib puasa jajan di pos itu.`;
    monthTip = `Total "${focusCat}" periode ini udah ${formatRupiah(periodSpent)} dari limit ${formatRupiah(limitVal)}, gaji lu nggak cukup kalau diterusin.`;
  } else if (nearLimit) {
    todayTip = todayCount > 0
      ? `Hari ini udah keluar ${formatRupiah(todaySpent)} (${todayCount}x) buat "${focusCat}", besok kudu ngerem.`
      : `Hari ini aman dari "${focusCat}", pertahanin karena kuotanya tinggal dikit.`;
    weekTip = `Minggu ini "${focusCat}" udah makan ${formatRupiah(weekSpent)}, kalau besok masih jajan lagi bakal langsung overbudget.`;
    monthTip = `Pos "${focusCat}" udah kepakai ${formatRupiah(periodSpent)} dari ${formatRupiah(limitVal)}, atur napas sampai gajian berikutnya.`;
  } else {
    todayTip = todayCount > 0
      ? `Hari ini udah ${todayCount}x keluar duit di "${focusCat}" (${formatRupiah(todaySpent)}), besok dikurangin biar nggak kebablasan.`
      : `Hari ini belum jajan "${focusCat}", lumayan buat nahan pengeluaran minggu ini.`;
    weekTip = `Akumulasi "${focusCat}" minggu ini udah ${formatRupiah(weekSpent)}, jangan mentang-mentang masih ada sisa limit terus dihajar tiap hari.`;
    monthTip = `Selama periode ini "${focusCat}" baru kepakai ${formatRupiah(periodSpent)}, jaga konsistensi biar gaji nggak numpang lewat.`;
  }

  return { today: todayTip, week: weekTip, month: monthTip };
}

// =========================================================
// PARSER LOKAL & MULTI-PROVIDER AI (GROQ + GEMINI)
// =========================================================
function cleanJsonString(raw) {
  const str = String(raw || "").trim();
  const fenced = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : str;
}

function extractNominal(lower) {
  const matchJt = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/);
  const matchRb = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/);
  const matchNum = lower.match(/\b(\d{4,9})\b/);

  if (matchJt) return Math.round(parseFloat(matchJt[1].replace(",", ".")) * 1000000);
  if (matchRb) return Math.round(parseFloat(matchRb[1].replace(",", ".")) * 1000);
  if (matchNum) return parseInt(matchNum[1], 10);
  return 0;
}

function extractMonthsDuration(lower) {
  const tahunMatch = lower.match(/(\d+)\s*tahun/);
  if (tahunMatch) return Math.max(1, parseInt(tahunMatch[1], 10) * 12);
  if (/satu\s*tahun|setahun/.test(lower)) return 12;
  const bulanMatch = lower.match(/(\d+)\s*(?:bulan|bln)/);
  if (bulanMatch) return Math.max(1, parseInt(bulanMatch[1], 10));
  return 12;
}

function detectAccountFromText(lowerText) {
  const cleanedText = lowerText.replace(/\b(bank|e-?wallet|dompet|akun|rekening)\s+/gi, "");
  for (const acc of settings.accounts) {
    const escaped = acc.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`).test(cleanedText)) return acc.name;
  }
  return getDefaultAccountName();
}

function parseQuickInputLocal(cleanedText, rawText) {
  const lower = cleanedText.toLowerCase();
  const months = extractMonthsDuration(lower);
  const account = resolveExistingAccountName(detectAccountFromText(lower));

  if (/\b(target|impian|ingin beli|mau beli|pengen beli)\b/.test(lower)) {
    let amount = extractNominal(lower);
    if (!amount) {
      if (/rumah/.test(lower)) amount = 250000000;
      else if (/mobil/.test(lower)) amount = 120000000;
      else if (/motor/.test(lower)) amount = 18000000;
      else if (/laptop|hp|ponsel/.test(lower)) amount = 8000000;
      else amount = 10000000;
    }
    const cleanTitle = rawText.replace(/^target\s+/i, "").trim() || rawText;
    return { kind: "goal", title: cleanTitle, targetAmount: amount, months };
  }

  const amount = extractNominal(lower);
  if (!amount || amount <= 0) {
    throw new Error("Nominal tidak terbaca");
  }

  if (/\b(nabung|tabungan|simpan ke tabungan|tarik tabungan)\b/.test(lower)) {
    const action = /\b(tarik|ambil)\b/.test(lower) ? "withdraw" : "deposit";
    return { kind: "savings", action, amount, account };
  }

  if (/\b(cicilan|paylater|spaylater|utang|hutang|tanggungan|bon)\b/.test(lower)) {
    const tenorMatch = lower.match(/(\d+)\s*(?:bulan|bln|x)/);
    const tenorMonths = tenorMatch ? Math.max(1, parseInt(tenorMatch[1], 10)) : 6;
    const mode = /\b(cicilan|paylater|spaylater)\b/.test(lower) ? "installment" : "lump_sum";
    return {
      kind: "debt",
      mode,
      amount,
      tenorMonths,
      monthlyInstallment: Math.ceil(amount / tenorMonths),
      party: rawText
    };
  }

  if (/\b(saldo|uang berada|uang ada|sisa uang|posisi uang)\b/.test(lower)) {
    return {
      kind: "transaction",
      items: [
        {
          type: "set_balance",
          amount,
          category: "Posisi Saldo",
          account,
          date: toLocalDateStr(new Date()),
          note: rawText
        }
      ]
    };
  }

  const incomeKeywords = ["gaji", "gajian", "bonus", "terima", "dapat", "pemasukan", "transfer masuk", "thr"];
  const type = incomeKeywords.some((kw) => lower.includes(kw)) ? "income" : "expense";

  const expCats = getExpenseCategories();
  let category = expCats.includes("Lainnya") ? "Lainnya" : expCats[0] || "Lainnya";

  if (type === "income") {
    if (lower.includes("gaji")) category = "Gaji";
    else if (lower.includes("bonus") || lower.includes("lembur")) category = "Bonus & Lembur";
    else if (lower.includes("freelance") || lower.includes("jual")) category = "Usaha / Freelance";
    else category = "Transfer Masuk";
  } else {
    if (/(kopi|cafe|kafe|ngopi|nonton|bioskop|game|jajan)/.test(lower) && expCats.includes("Hiburan & Kopi")) {
      category = "Hiburan & Kopi";
    } else if (/(rawon|makan|nasi|mie|ayam|bakso|soto|sarapan|minum|es teh|warteg)/.test(lower) && expCats.includes("Makan & Minum")) {
      category = "Makan & Minum";
    } else if (/(bensin|pertalite|pertamax|parkir|gojek|grab|bus|kereta|tol|ojol)/.test(lower) && expCats.includes("Transportasi")) {
      category = "Transportasi";
    } else if (/(kos|listrik|token|air|wifi|kuota|pulsa|internet)/.test(lower) && expCats.includes("Tagihan & Kos")) {
      category = "Tagihan & Kos";
    } else if (/(sabun|galon|beras|indomaret|alfamart|belanja)/.test(lower) && expCats.includes("Belanja Harian")) {
      category = "Belanja Harian";
    } else if (/(obat|dokter|apotek|vitamin|klinik)/.test(lower) && expCats.includes("Kesehatan")) {
      category = "Kesehatan";
    }
  }

  return {
    kind: "transaction",
    items: [
      {
        type,
        amount,
        category,
        account,
        date: toLocalDateStr(new Date()),
        note: rawText
      }
    ]
  };
}

// --- GROQ API (DETEKSI MODEL OTOMATIS + 30 RPM GRATIS) ---
async function resolveGroqModel(apiKey, isVision = false) {
  const cached = isVision ? activeGroqVisionModel : activeGroqTextModel;
  if (cached) return cached;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (res.ok) {
      const data = await res.json();
      const ids = (data.data || [])
        .map((m) => String(m.id || ""))
        .filter((id) => id && !id.includes("whisper") && !id.includes("guard") && !id.includes("tts"));

      if (isVision) {
        const visionCand =
          ids.find((id) => id.includes("scout") || id.includes("vision") || id.includes("maverick")) ||
          ids[0] ||
          "meta-llama/llama-4-scout-17b-16e-instruct";
        activeGroqVisionModel = visionCand;
        localStorage.setItem(KEYS.GROQ_VISION_MODEL, activeGroqVisionModel);
        return activeGroqVisionModel;
      }

      const textCand =
        ids.find((id) => id.includes("llama-3.3-70b")) ||
        ids.find((id) => id.includes("llama-3.1-8b")) ||
        ids.find((id) => id.includes("gemma") || id.includes("qwen") || id.includes("llama")) ||
        ids[0] ||
        "llama-3.1-8b-instant";
      activeGroqTextModel = textCand;
      localStorage.setItem(KEYS.GROQ_MODEL, activeGroqTextModel);
      return activeGroqTextModel;
    }
  } catch {
    // Abaikan error jaringan saat memuat daftar model
  }

  return isVision ? "meta-llama/llama-4-scout-17b-16e-instruct" : "llama-3.1-8b-instant";
}

async function callGroqChat(messages, expectJson = false, isVision = false) {
  if (!canUseAiApi()) {
    throw new Error("AI cooldown / unavailable");
  }

  const apiKey = normalizeApiKey(settings.apiKey);
  let model = await resolveGroqModel(apiKey, isVision);

  const buildBody = (targetModel) => {
    const payload = {
      model: targetModel,
      messages,
      temperature: 0.3
    };
    if (expectJson) {
      payload.response_format = { type: "json_object" };
    }
    return JSON.stringify(payload);
  };

  let res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: buildBody(model)
  });

  if (res.status === 404) {
    if (isVision) {
      activeGroqVisionModel = "";
      localStorage.removeItem(KEYS.GROQ_VISION_MODEL);
    } else {
      activeGroqTextModel = "";
      localStorage.removeItem(KEYS.GROQ_MODEL);
    }
    model = await resolveGroqModel(apiKey, isVision);
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: buildBody(model)
    });
  }

  if (res.status === 404) {
    aiCooldownUntil = Date.now() + 300000;
    updateAiBadge("Model 404 • Lokal");
    throw new Error("Groq model not found (404)");
  }

  if (res.status === 429) {
    aiCooldownUntil = Date.now() + 60000;
    updateAiBadge("Jeda Limit • Lokal");
    throw new Error("Groq rate limit 429");
  }

  if (res.status === 401 || res.status === 403) {
    aiCooldownUntil = Date.now() + 180000;
    updateAiBadge("Kunci Salah • Lokal");
    throw new Error(`Groq auth error (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(`Groq error (${res.status})`);
  }

  updateAiBadge("AI Groq Aktif");
  const json = await res.json();
  return json.choices?.[0]?.message?.content || "";
}

// --- GOOGLE GEMINI API ---
async function resolveWorkingGeminiModel(apiKey) {
  const preferred = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-flash-latest",
    "gemini-2.0-flash"
  ];

  if (activeGeminiModel && !activeGeminiModel.includes("1.5")) {
    return activeGeminiModel;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (res.ok) {
      const data = await res.json();
      const available = (data.models || [])
        .filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes("generateContent")
        )
        .map((m) => String(m.name || "").replace(/^models\//, ""));

      for (const cand of preferred) {
        if (available.includes(cand)) {
          activeGeminiModel = cand;
          localStorage.setItem(KEYS.GEMINI_MODEL, activeGeminiModel);
          return activeGeminiModel;
        }
      }

      const anyFlash = available.find(
        (name) =>
          name.includes("flash") &&
          !name.includes("tts") &&
          !name.includes("image") &&
          !name.includes("thinking")
      );
      if (anyFlash) {
        activeGeminiModel = anyFlash;
        localStorage.setItem(KEYS.GEMINI_MODEL, activeGeminiModel);
        return activeGeminiModel;
      }
    }
  } catch {
    // Abaikan error jaringan saat cek daftar model
  }

  modelDiscoveryDone = true;
  return "gemini-2.5-flash";
}

async function postGeminiGenerate(apiKey, modelName, payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

async function callGeminiWithParts(parts, expectJson = false) {
  if (!canUseAiApi()) {
    throw new Error("AI cooldown / unavailable");
  }

  const apiKey = normalizeApiKey(settings.apiKey);
  let modelName = await resolveWorkingGeminiModel(apiKey);
  const body = { contents: [{ parts }] };
  if (expectJson) body.generationConfig = { responseMimeType: "application/json" };

  let res = await postGeminiGenerate(apiKey, modelName, body);

  if (res.status === 404 && !modelDiscoveryDone) {
    activeGeminiModel = "";
    localStorage.removeItem(KEYS.GEMINI_MODEL);
    modelName = await resolveWorkingGeminiModel(apiKey);
    res = await postGeminiGenerate(apiKey, modelName, body);
  }

  if (res.status === 404) {
    aiCooldownUntil = Date.now() + 300000;
    updateAiBadge("Model 404 • Lokal");
    throw new Error("Model Gemini tidak ditemukan (404)");
  }

  if (res.status === 429) {
    aiCooldownUntil = Date.now() + 60000;
    updateAiBadge("Jeda Limit • Lokal");
    throw new Error("Rate limit 429");
  }

  if (res.status === 400 || res.status === 403) {
    aiCooldownUntil = Date.now() + 180000;
    updateAiBadge("Kunci/Akses • Lokal");
    throw new Error(`Gemini auth error (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(`Gemini error (${res.status})`);
  }

  updateAiBadge("AI Gemini Aktif");
  const json = await res.json();
  return json.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

// --- DISPATCHER AI TEKS (GROQ ATAU GEMINI) ---
async function callAiText(promptText, expectJson = false) {
  const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  if (provider === "groq") {
    return callGroqChat([{ role: "user", content: promptText }], expectJson, false);
  }
  return callGeminiWithParts([{ text: promptText }], expectJson);
}

async function parseQuickInputWithAi(rawText, cleanedText) {
  const expCats = getExpenseCategories();
  const accNames = settings.accounts.map((a) => a.name);
  const prompt = `Parser keuangan bahasa Indonesia.
Teks: "${rawText}" (koreksi: "${cleanedText}")
Kategori pengeluaran: ${JSON.stringify(expCats)}
Kategori pemasukan: ${JSON.stringify(INCOME_CATEGORIES)}
Daftar akun yang TERSEDIA (wajib pilih salah satu dari daftar ini persis tanpa menambah kata Bank/E-Wallet): ${JSON.stringify(accNames)}

Balas JSON murni tanpa markdown:
- Target: {"kind":"goal","title":"string","targetAmount":number,"months":number}
- Tabungan: {"kind":"savings","action":"deposit"|"withdraw","amount":number,"account":"string"}
- Cicilan/Utang: {"kind":"debt","mode":"installment"|"lump_sum","amount":number,"tenorMonths":number,"monthlyInstallment":number,"party":"string"}
- Saldo: {"kind":"transaction","items":[{"type":"set_balance","amount":number,"category":"Posisi Saldo","account":"string","note":"string"}]}
- Transaksi: {"kind":"transaction","items":[{"type":"expense"|"income","amount":number,"category":"string","account":"string","note":"string"}]}`;

  const text = await callAiText(prompt, true);
  const parsed = JSON.parse(cleanJsonString(text));
  if (["goal", "savings", "debt"].includes(parsed.kind)) return parsed;

  const items = Array.isArray(parsed.items) ? parsed.items : [];
  return {
    kind: "transaction",
    items: items.map((it) => ({
      type: ["expense", "income", "set_balance"].includes(it.type) ? it.type : "expense",
      amount: Number(it.amount) || 0,
      category: it.type === "set_balance" ? "Posisi Saldo" : it.category || expCats[0] || "Lainnya",
      account: resolveExistingAccountName(it.account),
      date: toLocalDateStr(new Date()),
      note: it.note || rawText
    }))
  };
}

// Menghasilkan 3 tips sekaligus dalam 1 panggilan API agar saling nyambung dan hemat kuota
async function generateCoherentTipsWithAi(todayStats, weekStats, periodStats) {
  const prompt = `Buat 3 tips keuangan yang SALING NYAMBUNG dan konsisten satu sama lain (jangan bertabrakan!) dalam bahasa Indonesia non-formal/gaul/sarkas blak-blakan (boleh pakai kata kasar santai seperti njing/anjir/boncos).
Masing-masing maksimal 1-2 kalimat singkat.
Contoh keterkaitan: kalau hari ini sudah ngopi/jajan beberapa kali, tips hari ini ingetin besok hemat, tips minggu ini nyambungin dampak jajan minggu ini ke sisa hari, dan tips periode ini nyambungin ke batas limit gaji.

Data Hari Ini: pengeluaran Rp${todayStats.totalExp} (${todayStats.countExp}x), per kategori: ${JSON.stringify(todayStats.byCat)}, frekuensi: ${JSON.stringify(todayStats.countByCat)}.
Data Minggu Ini: pengeluaran Rp${weekStats.totalExp} (${weekStats.countExp}x), per kategori: ${JSON.stringify(weekStats.byCat)}.
Data Periode Ini: pengeluaran Rp${periodStats.totalExp}, per kategori: ${JSON.stringify(periodStats.byCat)}, limit kategori: ${JSON.stringify(settings.budgets)}.

Kembalikan JSON murni tanpa markdown:
{"today":"string","week":"string","month":"string"}`;

  const raw = await callAiText(prompt, true);
  const parsed = JSON.parse(cleanJsonString(raw));
  return {
    today: limitToMaxTwoSentences(parsed.today || ""),
    week: limitToMaxTwoSentences(parsed.week || ""),
    month: limitToMaxTwoSentences(parsed.month || "")
  };
}

// =========================================================
// ANGGARAN, GRAFIK (TANPA TABUNGAN) & TABEL RIWAYAT
// =========================================================
function renderBudgetAndChart() {
  const r = getDateRanges();
  const periodTx = filterTxByRange(r.startOfActivePeriod, r.endOfActivePeriod);
  const stats = summarizePeriod(periodTx);
  const expCats = getExpenseCategories();

  const budgetListEl = document.getElementById("budgetList");
  budgetListEl.innerHTML = expCats
    .map((cat) => {
      const spent = stats.byCat[cat] || 0;
      const limit = settings.budgets[cat] || 0;
      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
      const barClass = limit > 0 && spent > limit ? "over" : pct >= 80 ? "warn" : "";

      return `
        <div class="budget-item">
          <div class="budget-meta">
            <strong>${escapeHtml(cat)}</strong>
            <span>${formatRupiah(spent)} / ${formatRupiah(limit)}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${barClass}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  // Diagram donat hanya menampilkan kategori pengeluaran (tanpa Tabungan)
  const chartEntries = Object.entries(stats.byCat).filter(([cat, val]) => cat !== "Tabungan" && val > 0);
  const labels = chartEntries.map(([cat]) => cat);
  const values = chartEntries.map(([, val]) => val);
  const ctx = document.getElementById("expenseChart");

  if (expenseChartInstance) {
    expenseChartInstance.destroy();
  }

  const palette = ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#64748b"];

  if (typeof Chart !== "undefined") {
    expenseChartInstance = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: labels.length ? labels : ["Belum ada pengeluaran"],
        datasets: [
          {
            data: values.length ? values : [1],
            backgroundColor: labels.length ? labels.map((_, i) => palette[i % palette.length]) : ["#e2e8f0"]
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } }
      }
    });
  }
}

function renderTransactionTable() {
  const search = document.getElementById("filterSearch").value.toLowerCase();
  const fType = document.getElementById("filterType").value;
  const fCat = document.getElementById("filterCategory").value;
  const fMonth = document.getElementById("filterMonth").value;

  const filtered = transactions.filter((tx) => {
    const acc = resolveExistingAccountName(tx.account || tx.wallet);
    const toAcc = tx.toAccount || tx.toWallet ? resolveExistingAccountName(tx.toAccount || tx.toWallet) : "";
    if (
      search &&
      !tx.note.toLowerCase().includes(search) &&
      !tx.category.toLowerCase().includes(search) &&
      !acc.toLowerCase().includes(search) &&
      !toAcc.toLowerCase().includes(search)
    ) {
      return false;
    }
    if (fType !== "all" && tx.type !== fType) return false;
    if (fCat !== "all" && tx.category !== fCat) return false;
    if (fMonth && !tx.date.startsWith(fMonth)) return false;
    return true;
  });

  const tbody = document.getElementById("txTableBody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="center muted">Belum ada data yang sesuai filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((tx) => {
      const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "-" : tx.type === "set_balance" ? "=" : "";
      const cls =
        tx.type === "income"
          ? "amount-income"
          : tx.type === "expense"
            ? "amount-expense"
            : tx.type === "set_balance"
              ? "amount-balance"
              : "amount-transfer";
      const src = resolveExistingAccountName(tx.account || tx.wallet);
      const dst = tx.toAccount || tx.toWallet ? resolveExistingAccountName(tx.toAccount || tx.toWallet) : "";
      const accLabel = tx.type === "transfer" ? `${src} → ${dst}` : `${src} (${getAccountType(src)})`;

      return `
        <tr>
          <td>${tx.date}</td>
          <td>${escapeHtml(tx.note)}</td>
          <td>${escapeHtml(tx.category)}</td>
          <td>${escapeHtml(accLabel)}</td>
          <td class="right ${cls}">${sign}${formatRupiah(tx.amount)}</td>
          <td class="center">
            <button class="btn-delete" onclick="deleteTransaction('${tx.id}')">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

// =========================================================
// MODAL PENGATURAN, KATEGORI KUSTOM, SUMBER DANA (TAMBAH & HAPUS), BACKUP
// =========================================================
function updateAiBadge(customText) {
  const badge = document.getElementById("aiStatusBadge");
  if (!badge) return;
  if (customText) {
    badge.textContent = customText;
    return;
  }
  if (!isApiKeyValidFormat(settings.apiKey)) {
    badge.textContent = "Mode Lokal";
    return;
  }
  if (Date.now() < aiCooldownUntil) {
    badge.textContent = "Jeda Limit • Lokal";
    return;
  }
  const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  badge.textContent = provider === "groq" ? "AI Groq Aktif" : "AI Gemini Aktif";
}

function renderCustomCategoriesList() {
  const listEl = document.getElementById("customCategoriesList");
  if (!listEl) return;
  const cats = getExpenseCategories();
  listEl.innerHTML = cats
    .map(
      (cat) => `
        <span class="btn-chip">
          ${escapeHtml(cat)}
          ${cats.length > 1 ? `<button type="button" style="border:none;background:none;color:inherit;font-weight:700;cursor:pointer;margin-left:4px;" onclick="removeExpenseCategory('${encodeURIComponent(cat)}')">×</button>` : ""}
        </span>
      `
    )
    .join("");
}

function addCustomExpenseCategory() {
  const input = document.getElementById("newCategoryName");
  const raw = String(input?.value || "").trim();
  if (!raw || raw.toLowerCase() === "tabungan") return;

  const exists = getExpenseCategories().some((c) => c.toLowerCase() === raw.toLowerCase());
  if (!exists) {
    settings.expenseCategories.push(raw);
    if (!(raw in settings.budgets)) {
      settings.budgets[raw] = 300000;
    }
    saveJSON(KEYS.SETTINGS, settings);
    renderCustomCategoriesList();
    renderBudgetSettingsInputs();
    updateCategorySelect(document.getElementById("txType").value);
    populateReceiptCategories();
    populateFilterCategories();
    renderBudgetAndChart();
  }
  input.value = "";
}

function removeExpenseCategory(encodedCat) {
  const cat = decodeURIComponent(encodedCat);
  const cats = getExpenseCategories();
  if (cats.length <= 1) return;
  settings.expenseCategories = cats.filter((c) => c !== cat);
  saveJSON(KEYS.SETTINGS, settings);
  renderCustomCategoriesList();
  renderBudgetSettingsInputs();
  updateCategorySelect(document.getElementById("txType").value);
  populateReceiptCategories();
  populateFilterCategories();
  renderBudgetAndChart();
}

function renderBudgetSettingsInputs() {
  const container = document.getElementById("budgetSettingsContainer");
  if (!container) return;
  container.innerHTML = getExpenseCategories()
    .map(
      (cat) => `
        <label>
          ${escapeHtml(cat)}
          <input type="number" min="0" step="10000" data-budget-cat="${escapeHtml(cat)}" value="${settings.budgets[cat] || 0}" />
        </label>
      `
    )
    .join("");
}

function renderCustomAccountsList() {
  const listEl = document.getElementById("customAccountsList");
  if (!listEl) return;
  listEl.innerHTML = settings.accounts
    .map(
      (a) => `
        <span class="btn-chip">
          ${escapeHtml(a.name)} • ${escapeHtml(a.type)}
          ${settings.accounts.length > 1 ? `<button type="button" style="border:none;background:none;color:inherit;font-weight:700;cursor:pointer;margin-left:4px;" onclick="removeCustomAccount('${encodeURIComponent(a.name)}')">×</button>` : ""}
        </span>
      `
    )
    .join("");
}

function addCustomAccount() {
  const nameInput = document.getElementById("newAccountName");
  const typeSelect = document.getElementById("newAccountType");
  const rawName = String(nameInput.value || "")
    .trim()
    .replace(/\s*\((?:Tunai|Bank|E-Wallet)\)\s*$/i, "")
    .replace(/^(?:bank|e-?wallet|dompet|akun|rekening)\s+/i, "")
    .trim();
  const type = typeSelect.value;

  if (!rawName) return;
  const exists = settings.accounts.some((a) => a.name.toLowerCase() === rawName.toLowerCase());
  if (!exists) {
    settings.accounts.push({ name: rawName, type });
    saveJSON(KEYS.SETTINGS, settings);
    populateAccountSelects();
    renderCustomAccountsList();
    renderSummaryCards();
  }
  nameInput.value = "";
}

function removeCustomAccount(encodedName) {
  const targetName = decodeURIComponent(encodedName);
  if (settings.accounts.length <= 1) {
    alert("Minimal harus ada 1 sumber dana yang aktif.");
    return;
  }
  settings.accounts = settings.accounts.filter((a) => a.name.toLowerCase() !== targetName.toLowerCase());
  saveJSON(KEYS.SETTINGS, settings);
  populateAccountSelects();
  renderCustomAccountsList();
  renderSummaryCards();
  renderTransactionTable();
}

function openSettingsModal() {
  const providerEl = document.getElementById("selectAiProvider");
  if (providerEl) {
    providerEl.value = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  }
  document.getElementById("inputApiKey").value = normalizeApiKey(settings.apiKey);
  renderCustomCategoriesList();
  renderCustomAccountsList();
  renderBudgetSettingsInputs();
  document.getElementById("settingsModal").classList.remove("hidden");
}

function saveSettingsFromModal() {
  const inputVal = normalizeApiKey(document.getElementById("inputApiKey").value);
  const selectedProvider = document.getElementById("selectAiProvider")?.value || "groq";

  if (inputVal && !isApiKeyValidFormat(inputVal)) {
    alert("Format API Key terlihat tidak valid atau mengandung spasi. Aplikasi tetap memakai Mode Lokal.");
  }

  settings.apiKey = inputVal;
  settings.aiProvider = detectProviderFromKey(inputVal, selectedProvider);
  aiCooldownUntil = 0;
  modelDiscoveryDone = false;
  activeGroqTextModel = "";
  activeGroqVisionModel = "";
  localStorage.removeItem(KEYS.GROQ_MODEL);
  localStorage.removeItem(KEYS.GROQ_VISION_MODEL);

  document.querySelectorAll("[data-budget-cat]").forEach((input) => {
    const cat = input.getAttribute("data-budget-cat");
    settings.budgets[cat] = Number(input.value) || 0;
  });

  saveJSON(KEYS.SETTINGS, settings);
  updateAiBadge();
  updateCategorySelect(document.getElementById("txType").value);
  populateReceiptCategories();
  populateFilterCategories();
  populateAccountSelects();
  document.getElementById("settingsModal").classList.add("hidden");
  refreshAll(false);
}

function exportJsonBackup() {
  const payload = {
    app: "Shycn Duit",
    exportedAt: new Date().toISOString(),
    transactions,
    debts,
    goals,
    savings,
    settings,
    uiPrefs
  };
  downloadFile(
    JSON.stringify(payload, null, 2),
    `backup-shycnduit-${toLocalDateStr(new Date())}.json`,
    "application/json"
  );
}

function importJsonBackup(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (Array.isArray(parsed.transactions)) {
        transactions = parsed.transactions;
        saveJSON(KEYS.TRANSACTIONS, transactions);
      }
      if (Array.isArray(parsed.debts)) {
        debts = parsed.debts;
        saveJSON(KEYS.DEBTS, debts);
      }
      if (Array.isArray(parsed.goals)) {
        goals = parsed.goals;
        saveJSON(KEYS.GOALS, goals);
      }
      if (parsed.savings) {
        savings = parsed.savings;
        saveJSON(KEYS.SAVINGS, savings);
      }
      if (parsed.settings) {
        settings = { ...settings, ...parsed.settings };
        settings.apiKey = normalizeApiKey(settings.apiKey);
        settings.aiProvider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
        if (!Array.isArray(settings.expenseCategories) || settings.expenseCategories.length === 0) {
          settings.expenseCategories = [...DEFAULT_EXPENSE_CATEGORIES];
        }
        settings.expenseCategories = settings.expenseCategories.filter((c) => c !== "Tabungan");
        settings.accounts = sanitizeStoredAccounts(settings.accounts);
        saveJSON(KEYS.SETTINGS, settings);
      }
      if (parsed.uiPrefs) {
        uiPrefs = {
          ...uiPrefs,
          ...parsed.uiPrefs,
          manualFormOpen: false,
          debtFormOpen: false,
          savingsFormOpen: false,
          goalFormOpen: false
        };
        saveJSON(KEYS.UI_PREFS, uiPrefs);
      }
      aiCooldownUntil = 0;
      modelDiscoveryDone = false;
      activeGroqTextModel = "";
      activeGroqVisionModel = "";
      localStorage.removeItem(KEYS.GROQ_MODEL);
      localStorage.removeItem(KEYS.GROQ_VISION_MODEL);
      updateCategorySelect(document.getElementById("txType").value);
      populateReceiptCategories();
      populateFilterCategories();
      populateAccountSelects();
      applyUiVisibility();
      applyAllCollapsibleForms();
      updateAiBadge();
      refreshAll(false);
      alert("Backup Shycn Duit berhasil dipulihkan.");
    } catch {
      alert("File backup JSON tidak valid.");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
}

function exportCsvReport() {
  const headers = ["Tanggal", "Jenis", "Kategori", "Akun", "Tipe Akun", "Akun Tujuan", "Nominal", "Catatan"];
  const rows = transactions.map((t) => {
    const acc = resolveExistingAccountName(t.account || t.wallet);
    return [
      t.date,
      t.type,
      `"${t.category.replace(/"/g, '""')}"`,
      `"${acc.replace(/"/g, '""')}"`,
      getAccountType(acc),
      `"${(t.toAccount || t.toWallet ? resolveExistingAccountName(t.toAccount || t.toWallet) : "").replace(/"/g, '""')}"`,
      t.amount,
      `"${t.note.replace(/"/g, '""')}"`
    ];
  });
  const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  downloadFile(csvContent, `laporan-shycnduit-${toLocalDateStr(new Date())}.csv`, "text/csv;charset=utf-8;");
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
