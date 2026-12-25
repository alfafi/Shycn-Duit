// =========================================================
// KONFIGURASI & KUNCI LOCALSTORAGE (SHYCN DUIT)
// =========================================================
const KEYS = {
  TRANSACTIONS: "shycnduit_transactions_v4",
  DEBTS: "shycnduit_debts_v4",
  GOALS: "shycnduit_goals_v4",
  SAVINGS: "shycnduit_savings_v4",
  SUBGROUPS: "shycnduit_subgroups_v4",
  PERIOD_META: "shycnduit_period_meta_v4",
  SETTINGS: "shycnduit_settings_v4",
  UI_PREFS: "shycnduit_ui_prefs_v4",
  TIPS_CACHE: "shycnduit_tips_cache_v4",
  GEMINI_MODEL: "shycnduit_gemini_model_v1",
  GROQ_MODEL: "shycnduit_groq_model_v1",
  GROQ_VISION_MODEL: "shycnduit_groq_vision_model_v1"
};

const MAIN_GROUPS = [
  "Kebutuhan Pokok / Rutin",
  "Keinginan & Gaya Hidup",
  "Kontribusi Rumah"
];

const GROUP_RATIOS = {
  "Kebutuhan Pokok / Rutin": 0.44,
  "Keinginan & Gaya Hidup": 0.25,
  "Kontribusi Rumah": 0.31
};

const ACCOUNT_BAR_COLORS = [
  "#2563eb",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#14b8a6"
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
let savings = loadJSON(KEYS.SAVINGS, { balance: 0, byAccount: {}, logs: [] });
let activeSubgroups = loadJSON(KEYS.SUBGROUPS, {
  "Kebutuhan Pokok / Rutin": [],
  "Keinginan & Gaya Hidup": [],
  "Kontribusi Rumah": []
});
let periodMeta = loadJSON(KEYS.PERIOD_META, {
  currentPeriod: 1,
  periods: [
    {
      index: 1,
      label: "Periode 1",
      startDate: toLocalDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)),
      salaryAmount: 0
    }
  ]
});

function normalizeSavingsSplitPercent(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 50;
  return Math.min(100, Math.max(0, Math.round(num)));
}

let settings = loadJSON(KEYS.SETTINGS, {
  aiProvider: "groq",
  apiKey: "",
  monthlySalary: 0,
  savingsSplitPercent: 50,
  expenseCategories: [...MAIN_GROUPS],
  accounts: DEFAULT_ACCOUNTS,
  budgets: {
    "Kebutuhan Pokok / Rutin": 880000,
    "Keinginan & Gaya Hidup": 500000,
    "Kontribusi Rumah": 620000
  }
});

settings.expenseCategories = [...MAIN_GROUPS];
settings.savingsSplitPercent = normalizeSavingsSplitPercent(settings.savingsSplitPercent);
if (!settings.aiProvider) {
  settings.aiProvider = String(settings.apiKey || "").trim().startsWith("AIza") ? "gemini" : "groq";
}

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

let uiPrefs = loadJSON(KEYS.UI_PREFS, {
  evalLastWeek: true,
  evalLastMonth: false,
  tipsThisMonth: false,
  savingsAccountDetailOpen: false,
  manualFormOpen: false,
  debtFormOpen: false,
  savingsFormOpen: false,
  goalFormOpen: false,
  activeTab: "tab-home"
});
uiPrefs.savingsAccountDetailOpen = false;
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
let dismissedNegativeSig = "";

function getAllKnownCategories() {
  return [
    ...new Set([
      ...MAIN_GROUPS,
      ...INCOME_CATEGORIES,
      "Posisi Saldo",
      "Pindah Akun",
      "Tabungan"
    ])
  ];
}

// =========================================================
// UTILITAS FORMAT RUPIAH INPUT, LOCALSTORAGE & SUMBER DANA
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
  const val = Number(num) || 0;
  const hasDecimals = Math.abs(val % 1) > 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  }).format(val);
}

function parseRupiahInput(rawVal) {
  if (typeof rawVal === "number") return Number.isFinite(rawVal) ? rawVal : 0;
  const cleaned = String(rawVal || "")
    .replace(/rp/gi, "")
    .replace(/\s+/g, "")
    .replace(/\./g, "")
    .replace(/,/g, ".");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function formatLiveRupiahInput(rawVal) {
  const str = String(rawVal || "").replace(/rp/gi, "").replace(/\s+/g, "");
  if (!str) return "";

  const hasComma = str.includes(",");
  const parts = str.split(",");
  const intDigits = (parts[0] || "").replace(/\D/g, "");
  const decDigits = hasComma ? (parts[1] || "").replace(/\D/g, "").slice(0, 2) : "";

  if (!intDigits && !decDigits) return "";

  const formattedInt = intDigits ? Number(intDigits).toLocaleString("id-ID") : "0";
  return hasComma ? `Rp${formattedInt},${decDigits}` : `Rp${formattedInt}`;
}

function setRupiahInputValue(elOrId, numericValue) {
  const el = typeof elOrId === "string" ? document.getElementById(elOrId) : elOrId;
  if (!el) return;
  const num = Number(numericValue) || 0;
  if (!num) {
    el.value = "";
    return;
  }
  const hasDecimals = Math.abs(num % 1) > 0;
  const formatted = num.toLocaleString("id-ID", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  });
  el.value = `Rp${formatted}`;
}

function bindRupiahInputs() {
  document.querySelectorAll("[data-rupiah-input]").forEach((input) => {
    input.addEventListener("input", () => {
      input.value = formatLiveRupiahInput(input.value);
    });
  });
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

function isNonCashAccount(accountName) {
  const resolved = resolveExistingAccountName(accountName);
  return getAccountType(resolved) !== "Tunai" && resolved.toLowerCase() !== "tunai";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================
// KELOMPOK UTAMA & SUBKELOMPOK OTOMATIS (TANPA "LAINNYA")
// =========================================================
function classifyMainGroupFromText(text) {
  const lower = String(text || "").toLowerCase();
  if (/(kontribusi\s*rumah|bayar\s*rumah|keluarga|orang\s*tua|ortu|bapak|ibu|renovasi|keperluan\s*rumah|rumah)/.test(lower)) {
    return "Kontribusi Rumah";
  }
  if (/(kopi|ngopi|cafe|kafe|nonton|bioskop|game|jajan|snack|boba|nongkrong|hiburan|spotify|netflix|hobi|baju|kaos)/.test(lower)) {
    return "Keinginan & Gaya Hidup";
  }
  return "Kebutuhan Pokok / Rutin";
}

function inferSubgroupName(rawText, groupName, explicitSubgroup = "") {
  const manual = String(explicitSubgroup || "").trim();
  if (manual && manual.toLowerCase() !== "lainnya") {
    return capitalizeSubgroup(manual);
  }

  const lower = String(rawText || "").toLowerCase();
  const keywordMap = [
    { re: /\b(kopi|ngopi|espresso|latte|kafe|cafe)\b/, sub: "Kopi" },
    { re: /\b(bensin|pertalite|pertamax|solar|spbu)\b/, sub: "Bensin" },
    { re: /\b(ojol|gojek|grab|parkir|bus|kereta|tol|transport)\b/, sub: "Transportasi" },
    { re: /\b(kos|kontrakan|sewa\s*kamar)\b/, sub: "Kos" },
    { re: /\b(listrik|token\s*pln|pln)\b/, sub: "Listrik" },
    { re: /\b(wifi|internet|indihome|biznet)\b/, sub: "WiFi" },
    { re: /\b(kuota|paket\s*data|pulsa)\b/, sub: "Kuota" },
    { re: /\b(spotify|netflix|youtube\s*premium|langganan)\b/, sub: "Langganan" },
    { re: /\b(kontribusi\s*rumah|keperluan\s*rumah|orang\s*tua|ortu|bapak|ibu)\b/, sub: "Kontribusi Rumah" },
    { re: /\b(rawon|makan|nasi|mie|ayam|bakso|soto|sarapan|warteg|minum)\b/, sub: "Makan" },
    { re: /\b(jajan|cemilan|snack|boba)\b/, sub: "Jajan" }
  ];

  for (const item of keywordMap) {
    if (item.re.test(lower)) return item.sub;
  }

  const existing = activeSubgroups[groupName] || [];
  for (const ex of existing) {
    if (lower.includes(ex.toLowerCase())) return ex;
  }

  const accSet = new Set(settings.accounts.map((a) => a.name.toLowerCase()));
  const stopWords = new Set([
    "bayar", "beli", "buat", "untuk", "di", "ke", "dari", "dan", "yang", "pakai",
    "dengan", "lainnya", "lain", "rp", "rb", "ribu", "k", "jt", "juta", "hari", "ini"
  ]);

  const words = lower
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !stopWords.has(w) && !accSet.has(w));

  if (words.length > 0) return capitalizeSubgroup(words[0]);

  const fallbackByGroup = {
    "Kebutuhan Pokok / Rutin": "Makan",
    "Keinginan & Gaya Hidup": "Jajan",
    "Kontribusi Rumah": "Kontribusi Rumah"
  };
  return fallbackByGroup[groupName] || "Umum";
}

function capitalizeSubgroup(str) {
  const s = String(str || "").trim();
  if (!s) return "Umum";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function registerSubgroup(groupName, subName) {
  if (!MAIN_GROUPS.includes(groupName)) return;
  const cleanSub = capitalizeSubgroup(subName);
  if (!cleanSub || cleanSub.toLowerCase() === "lainnya") return;

  activeSubgroups[groupName] = Array.isArray(activeSubgroups[groupName]) ? activeSubgroups[groupName] : [];
  if (!activeSubgroups[groupName].some((s) => s.toLowerCase() === cleanSub.toLowerCase())) {
    activeSubgroups[groupName].push(cleanSub);
    saveJSON(KEYS.SUBGROUPS, activeSubgroups);
  }
}

function resetAllSubgroupsForNewPeriod() {
  activeSubgroups = {
    "Kebutuhan Pokok / Rutin": [],
    "Keinginan & Gaya Hidup": [],
    "Kontribusi Rumah": []
  };
  saveJSON(KEYS.SUBGROUPS, activeSubgroups);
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
    tabungann: "tabungan",
    gajii: "gaji"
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
        "gaji",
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
// PERIODE BERBASIS GAJI (TRANSAKSI SEBELUM GAJI = PERIODE LAMA)
// =========================================================
function getCurrentPeriodIndex() {
  return Number(periodMeta?.currentPeriod) || 1;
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

  const startOfLastWeek = new Date(startOfThisWeek);
  startOfLastWeek.setDate(startOfThisWeek.getDate() - 7);
  const endOfLastWeek = new Date(startOfThisWeek);
  endOfLastWeek.setDate(startOfThisWeek.getDate() - 1);

  const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);

  const activePeriodIdx = getCurrentPeriodIndex();
  const currentPeriodObj = (periodMeta.periods || []).find((p) => p.index === activePeriodIdx) || {
    index: activePeriodIdx,
    label: `Periode ${activePeriodIdx}`,
    startDate: toLocalDateStr(new Date(today.getFullYear(), today.getMonth(), 1)),
    salaryAmount: settings.monthlySalary || 0
  };

  return {
    today,
    yesterday,
    startOfThisWeek,
    startOfLastWeek,
    endOfLastWeek,
    startOfLastMonth,
    endOfLastMonth,
    activePeriodIdx,
    currentPeriodObj
  };
}

function getActivePeriodTransactions() {
  const activeIdx = getCurrentPeriodIndex();
  return transactions.filter((tx) => (Number(tx.periodIndex) || 1) === activeIdx);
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
  bindRupiahInputs();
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
    populatePeriodFilter();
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

  populateGroupSelects();
  updateCategorySelect("expense");
  populatePeriodFilter();
  populateFilterCategories();
  populateAccountSelects();
}

function populateGroupSelects() {
  const groupHtml = MAIN_GROUPS.map((g) => {
    const pct = Math.round((GROUP_RATIOS[g] || 0) * 100);
    return `<option value="${escapeHtml(g)}">${escapeHtml(g)} (${pct}%)</option>`;
  }).join("");

  const txGroup = document.getElementById("txGroup");
  const recGroup = document.getElementById("receiptGroup");
  const debtGroup = document.getElementById("debtGroup");
  if (txGroup) txGroup.innerHTML = groupHtml;
  if (recGroup) recGroup.innerHTML = groupHtml;
  if (debtGroup) debtGroup.innerHTML = groupHtml;
}

function populatePeriodFilter() {
  const sel = document.getElementById("filterPeriod");
  if (!sel) return;
  const prev = sel.value || "all";
  const list = Array.isArray(periodMeta?.periods) && periodMeta.periods.length > 0
    ? periodMeta.periods
    : [{ index: 1, label: "Periode 1", startDate: "" }];

  sel.innerHTML =
    `<option value="all">Semua Periode</option>` +
    list
      .slice()
      .reverse()
      .map((p) => `<option value="${p.index}">${escapeHtml(p.label || `Periode ${p.index}`)}${p.startDate ? ` (${p.startDate})` : ""}</option>`)
      .join("");

  if (prev === "all" || list.some((p) => String(p.index) === String(prev))) {
    sel.value = prev;
  }
}

function populateFilterCategories() {
  const filterCat = document.getElementById("filterCategory");
  if (!filterCat) return;
  const prev = filterCat.value || "all";
  const allCats = getAllKnownCategories();
  filterCat.innerHTML =
    `<option value="all">Semua Kelompok</option>` +
    allCats.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
  if (prev === "all" || allCats.includes(prev)) filterCat.value = prev;
}

function populateAccountSelects() {
  const accSelect = document.getElementById("txAccount");
  const toAccSelect = document.getElementById("txToAccount");
  const savAccSelect = document.getElementById("savingsAccount");
  const recAccSelect = document.getElementById("receiptAccount");
  const negAccSelect = document.getElementById("negTargetAccount");

  const prevAcc = accSelect.value;
  const prevToAcc = toAccSelect.value;
  const prevSavAcc = savAccSelect ? savAccSelect.value : "";
  const prevRecAcc = recAccSelect ? recAccSelect.value : "";
  const prevNegAcc = negAccSelect ? negAccSelect.value : "";

  const html = settings.accounts
    .map((a) => `<option value="${escapeHtml(a.name)}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`)
    .join("");

  accSelect.innerHTML = html;
  toAccSelect.innerHTML = html;
  if (savAccSelect) savAccSelect.innerHTML = html;
  if (recAccSelect) recAccSelect.innerHTML = html;
  if (negAccSelect) negAccSelect.innerHTML = html;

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
  if (negAccSelect && prevNegAcc && settings.accounts.some((a) => a.name === prevNegAcc)) {
    negAccSelect.value = prevNegAcc;
  }
}

function updateCategorySelect(type) {
  const catSelect = document.getElementById("txCategory");
  const labelCat = document.getElementById("labelCategory");
  const labelToAccount = document.getElementById("labelToAccount");
  const expenseGroupRow = document.getElementById("expenseGroupRow");

  if (type === "transfer") {
    labelCat.classList.add("hidden");
    expenseGroupRow.classList.add("hidden");
    labelToAccount.classList.remove("hidden");
    return;
  }

  if (type === "expense") {
    labelCat.classList.add("hidden");
    labelToAccount.classList.add("hidden");
    expenseGroupRow.classList.remove("hidden");
    return;
  }

  labelToAccount.classList.add("hidden");
  expenseGroupRow.classList.add("hidden");
  labelCat.classList.remove("hidden");

  if (type === "set_balance") {
    catSelect.innerHTML = `<option value="Posisi Saldo">Posisi Saldo</option>`;
    return;
  }

  catSelect.innerHTML = INCOME_CATEGORIES.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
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

  document.getElementById("btnToggleSavingsAccounts")?.addEventListener("click", () => {
    uiPrefs.savingsAccountDetailOpen = !uiPrefs.savingsAccountDetailOpen;
    saveJSON(KEYS.UI_PREFS, uiPrefs);
    applyUiVisibility();
    renderSavings();
  });

  document.getElementById("btnOpenNegativeModal")?.addEventListener("click", openNegativeBalanceModal);
  document.getElementById("btnDismissNegativeBanner")?.addEventListener("click", () => {
    const negs = getNegativeAccounts();
    dismissedNegativeSig = negs.map((n) => `${n.name}:${n.balance}`).join("|");
    document.getElementById("negativeBalanceBanner")?.classList.add("hidden");
  });
  document.getElementById("btnCloseNegativeModal")?.addEventListener("click", () => {
    document.getElementById("negativeBalanceModal")?.classList.add("hidden");
  });
  document.getElementById("btnConfirmNegWithdraw")?.addEventListener("click", () => {
    const acc = resolveExistingAccountName(document.getElementById("negTargetAccount").value);
    const amt = parseRupiahInput(document.getElementById("negWithdrawAmount").value);
    if (!amt || amt <= 0) return;
    applySavingsChange("withdraw", amt, `Tarik tabungan (${acc})`, acc);
    document.getElementById("negativeBalanceModal")?.classList.add("hidden");
  });

  document.getElementById("btnScanReceipt")?.addEventListener("click", handleScanReceipt);
  document.getElementById("btnSaveReceiptTx")?.addEventListener("click", saveScannedReceiptTx);

  document.getElementById("manualForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = document.getElementById("txType").value;
    const amount = parseRupiahInput(document.getElementById("txAmount").value);
    if (!amount || amount <= 0) return;

    const account = resolveExistingAccountName(document.getElementById("txAccount").value);
    const toAccount = resolveExistingAccountName(document.getElementById("txToAccount").value);
    const date = document.getElementById("txDate").value;
    const note = document.getElementById("txNote").value.trim();

    if (type === "transfer" && account === toAccount) {
      alert("Akun asal dan tujuan tidak boleh sama.");
      return;
    }

    if (type === "expense") {
      const group = document.getElementById("txGroup").value || classifyMainGroupFromText(note);
      const subgroup = inferSubgroupName(note, group, document.getElementById("txSubgroup").value);
      addTransaction({ type: "expense", amount, category: group, subgroup, account, date, note });
    } else if (type === "income") {
      const cat = document.getElementById("txCategory").value || "Lainnya";
      const isSal = cat === "Gaji" || /\bgaji\b/i.test(note);
      if (isSal) {
        processSalaryWorkflow({ amount, account, date, note });
      } else {
        addTransaction({ type: "income", amount, category: cat, account, date, note });
      }
    } else if (type === "set_balance") {
      addTransaction({ type: "set_balance", amount, category: "Posisi Saldo", account, date, note });
    } else if (type === "transfer") {
      addTransaction({ type: "transfer", amount, category: "Pindah Akun", account, toAccount, date, note });
    }

    e.target.reset();
    document.getElementById("txDate").value = toLocalDateStr(new Date());
    updateCategorySelect("expense");
    uiPrefs.manualFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-home", true);
  });

  document.getElementById("debtMode").addEventListener("change", (e) => {
    const mode = e.target.value;
    document.getElementById("installmentFields").classList.toggle("hidden", mode !== "installment");
    document.getElementById("recurringFields").classList.toggle("hidden", mode !== "recurring");
  });

  document.getElementById("debtForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const mode = document.getElementById("debtMode").value;
    const totalAmount = parseRupiahInput(document.getElementById("debtAmount").value);
    const party = document.getElementById("debtParty").value.trim();
    const dueDate = document.getElementById("debtDueDate").value;
    if (!totalAmount || !party) return;

    const frequency = document.getElementById("debtFrequency")?.value || "monthly";
    const group = document.getElementById("debtGroup")?.value || classifyMainGroupFromText(party);
    const tenor = mode === "installment" ? Math.max(1, Number(document.getElementById("debtTenorMonths").value) || 6) : 1;
    const customMonthly = parseRupiahInput(document.getElementById("debtMonthlyAmount").value) || 0;
    const monthlyInstallment =
      mode === "installment"
        ? customMonthly > 0
          ? customMonthly
          : Math.ceil(totalAmount / tenor)
        : totalAmount;

    addDebtItem({
      mode,
      frequency,
      group,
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
    document.getElementById("installmentFields").classList.add("hidden");
    document.getElementById("recurringFields").classList.remove("hidden");
    uiPrefs.debtFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-debts", true);
  });

  document.getElementById("savingsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const action = document.getElementById("savingsAction").value;
    const amount = parseRupiahInput(document.getElementById("savingsAmount").value);
    const account = resolveExistingAccountName(document.getElementById("savingsAccount").value);
    const note =
      document.getElementById("savingsNote").value.trim() ||
      (action === "deposit" ? `Setor (${account})` : `Tarik (${account})`);
    if (!amount || amount <= 0) return;

    applySavingsChange(action, amount, note, account);
    e.target.reset();
    uiPrefs.savingsFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-savings", true);
  });

  document.getElementById("goalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = document.getElementById("goalTitle").value.trim();
    const targetAmount = parseRupiahInput(document.getElementById("goalTargetAmount").value);
    const savedAmount = parseRupiahInput(document.getElementById("goalSavedAmount").value) || 0;
    const months = Math.max(1, Number(document.getElementById("goalMonths").value) || 12);
    if (!title || !targetAmount) return;

    addGoalItem({ title, targetAmount, savedAmount, months });
    e.target.reset();
    document.getElementById("goalMonths").value = "12";
    uiPrefs.goalFormOpen = false;
    applyAllCollapsibleForms();
    switchTab("tab-savings", true);
  });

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
    feedbackEl.textContent = "Memproses...";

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
        feedbackEl.textContent = `Target "${result.title || rawText}" tersimpan.`;
      } else if (result.kind === "savings") {
        const acc = resolveExistingAccountName(result.account || detectAccountFromText(cleanedText.toLowerCase()));
        applySavingsChange(result.action || "deposit", result.amount, rawText, acc);
        feedbackEl.textContent = `Tabungan ${formatRupiah(result.amount)} tersimpan.`;
      } else if (result.kind === "debt") {
        addDebtItem({
          mode: result.mode || "recurring",
          frequency: result.frequency || "monthly",
          group: result.group || classifyMainGroupFromText(rawText),
          totalAmount: result.amount,
          remainingAmount: result.amount,
          monthlyInstallment: result.monthlyInstallment || Math.ceil(result.amount / (result.tenorMonths || 6)),
          tenorMonths: result.tenorMonths || 6,
          paidMonths: 0,
          party: result.party || rawText,
          dueDate: ""
        });
        feedbackEl.textContent = `Tanggungan "${result.party || rawText}" tersimpan.`;
      } else {
        const items = Array.isArray(result.items) ? result.items : [result];
        const firstSal = items.find((i) => i.type === "income" && (i.category === "Gaji" || /\bgaji\b/i.test(i.note || rawText)));

        if (firstSal) {
          const acc = resolveExistingAccountName(firstSal.account || detectAccountFromText(cleanedText.toLowerCase()));
          processSalaryWorkflow({
            amount: firstSal.amount,
            account: acc,
            date: firstSal.date || toLocalDateStr(new Date()),
            note: firstSal.note || rawText
          });
          feedbackEl.textContent = `Periode baru dimulai (${formatRupiah(firstSal.amount)}).`;
        } else {
          items.forEach((item) => addTransaction(item, false));
          saveJSON(KEYS.TRANSACTIONS, transactions);
          refreshAll(false);
          feedbackEl.textContent = `Tersimpan: ${items[0].note}`;
        }
      }

      inputEl.value = "";
    } catch {
      const fallback = parseQuickInputLocal(cleanedText, rawText);
      const firstItem = (fallback.items || [fallback])[0];
      if (fallback.kind === "savings") {
        applySavingsChange(fallback.action || "deposit", fallback.amount, rawText, detectAccountFromText(cleanedText.toLowerCase()));
      } else if (fallback.kind === "goal") {
        addGoalItem({ title: fallback.title, targetAmount: fallback.targetAmount, savedAmount: 0, months: fallback.months });
      } else if (fallback.kind === "debt") {
        addDebtItem({
          mode: fallback.mode,
          frequency: fallback.frequency || "monthly",
          group: fallback.group || classifyMainGroupFromText(rawText),
          totalAmount: fallback.amount,
          remainingAmount: fallback.amount,
          monthlyInstallment: fallback.monthlyInstallment,
          tenorMonths: fallback.tenorMonths,
          paidMonths: 0,
          party: fallback.party,
          dueDate: ""
        });
      } else if (firstItem.type === "income" && (firstItem.category === "Gaji" || /\bgaji\b/i.test(rawText))) {
        processSalaryWorkflow({
          amount: firstItem.amount,
          account: resolveExistingAccountName(firstItem.account),
          date: firstItem.date || toLocalDateStr(new Date()),
          note: rawText
        });
      } else {
        (fallback.items || [fallback]).forEach((item) => addTransaction(item, false));
        saveJSON(KEYS.TRANSACTIONS, transactions);
        refreshAll(false);
      }
      feedbackEl.textContent = `Tersimpan: ${rawText}`;
      inputEl.value = "";
    } finally {
      btn.disabled = false;
      btn.textContent = "Catat";
    }
  });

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

  document.getElementById("btnRefreshEval")?.addEventListener("click", renderEvaluations);
  document.getElementById("btnForceRefreshTips").addEventListener("click", () => refreshAll(true));

  ["filterSearch", "filterPeriod", "filterWeek", "filterType", "filterCategory", "filterMonth"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", renderTransactionTable);
    document.getElementById(id)?.addEventListener("change", renderTransactionTable);
  });

  document.getElementById("btnSettings").addEventListener("click", openSettingsModal);
  document.getElementById("btnCloseSettings").addEventListener("click", () => {
    document.getElementById("settingsModal").classList.add("hidden");
  });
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
  setEyeButtonState("btnToggleTipsMonth", uiPrefs.tipsThisMonth, "Periode Ini");

  const savDetailOpen = Boolean(uiPrefs.savingsAccountDetailOpen);
  document.getElementById("savingsAccountDetailBox")?.classList.toggle("hidden", !savDetailOpen);
  setEyeButtonState("btnToggleSavingsAccounts", savDetailOpen, "Rincian tabungan");
}

// =========================================================
// SCAN STRUK / NOTA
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
  const prompt = `Baca struk/nota ini. Kelompok yang tersedia: ${JSON.stringify(MAIN_GROUPS)}.
Kembalikan JSON murni tanpa markdown:
{"amount":number,"group":"Kebutuhan Pokok / Rutin"|"Keinginan & Gaya Hidup"|"Kontribusi Rumah","subgroup":"string","date":"YYYY-MM-DD","note":"string"}`;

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
    throw new Error("OCR belum dimuat");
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

  const firstLine = lines[0] || "Struk";
  const group = classifyMainGroupFromText(text);
  const subgroup = inferSubgroupName(firstLine, group);

  return {
    amount: totalFromLabel || maxVal || 0,
    group,
    subgroup,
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
    feedbackEl.textContent = "Pilih foto struk terlebih dahulu.";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Membaca...";
  feedbackEl.textContent = "Memindai struk...";

  try {
    let parsed = null;
    if (canUseAiApi()) {
      try {
        parsed = await parseReceiptWithAi(file);
      } catch {
        parsed = await parseReceiptLocalOcr(file);
      }
    } else {
      parsed = await parseReceiptLocalOcr(file);
    }

    setRupiahInputValue("receiptAmount", Number(parsed.amount) || 0);
    const groupSelect = document.getElementById("receiptGroup");
    const chosenGroup = MAIN_GROUPS.includes(parsed.group) ? parsed.group : classifyMainGroupFromText(parsed.note || "");
    groupSelect.value = chosenGroup;
    document.getElementById("receiptSubgroup").value = inferSubgroupName(parsed.note || "", chosenGroup, parsed.subgroup);
    document.getElementById("receiptDate").value = parsed.date || toLocalDateStr(new Date());
    document.getElementById("receiptNote").value = parsed.note || "Struk";

    previewBox.classList.remove("hidden");
    feedbackEl.textContent = "Struk terbaca.";
  } catch (err) {
    feedbackEl.textContent = `Gagal membaca struk: ${err.message || "Coba lagi"}`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Baca Struk";
  }
}

function saveScannedReceiptTx() {
  const amount = parseRupiahInput(document.getElementById("receiptAmount").value);
  const group = document.getElementById("receiptGroup").value || "Kebutuhan Pokok / Rutin";
  const note = document.getElementById("receiptNote").value.trim() || "Struk";
  const subgroup = inferSubgroupName(note, group, document.getElementById("receiptSubgroup").value);
  const account = resolveExistingAccountName(document.getElementById("receiptAccount").value);
  const date = document.getElementById("receiptDate").value || toLocalDateStr(new Date());

  if (!amount || amount <= 0) {
    alert("Nominal harus lebih dari 0.");
    return;
  }

  addTransaction({
    type: "expense",
    amount,
    category: group,
    subgroup,
    account,
    date,
    note
  });

  document.getElementById("receiptFileInput").value = "";
  document.getElementById("receiptPreviewBox").classList.add("hidden");
  document.getElementById("receiptFeedback").textContent = "Tersimpan.";
  switchTab("tab-home", true);
}

// =========================================================
// SALDO AKUN, ALUR GAJI (AUTO RESET PERIODE), TABUNGAN & HAPUS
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

function ensureSavingsAccountMap() {
  if (!savings.byAccount || typeof savings.byAccount !== "object") {
    savings.byAccount = {};
  }
  return savings.byAccount;
}

function recordSavingsByAccount(accountName, delta) {
  const acc = resolveExistingAccountName(accountName);
  const map = ensureSavingsAccountMap();
  const prev = Number(map[acc]) || 0;
  map[acc] = Math.max(0, prev + Number(delta || 0));
}

function startNewSalaryPeriod(salaryVal, dateStr) {
  const nextIndex = (Number(periodMeta?.currentPeriod) || 1) + 1;
  periodMeta.currentPeriod = nextIndex;
  periodMeta.periods = Array.isArray(periodMeta.periods) ? periodMeta.periods : [];
  periodMeta.periods.push({
    index: nextIndex,
    label: `Periode ${nextIndex}`,
    startDate: dateStr || toLocalDateStr(new Date()),
    salaryAmount: salaryVal
  });
  saveJSON(KEYS.PERIOD_META, periodMeta);
  populatePeriodFilter();
  return nextIndex;
}

function processSalaryWorkflow({ amount, account, date, note }) {
  const salaryVal = Number(amount) || 0;
  if (salaryVal <= 0) return;

  const targetAcc = resolveExistingAccountName(account);
  const balancesBefore = computeAccountBalances();
  const batchId = generateId();
  const effectiveDate = date || toLocalDateStr(new Date());

  const newPeriodIdx = startNewSalaryPeriod(salaryVal, effectiveDate);
  resetAllSubgroupsForNewPeriod();

  let nonCashSwept = 0;
  for (const [accName, bal] of Object.entries(balancesBefore)) {
    if (bal > 0 && isNonCashAccount(accName)) {
      nonCashSwept += bal;
      recordSavingsByAccount(accName, bal);
      addTransaction(
        {
          type: "expense",
          amount: bal,
          category: "Tabungan",
          account: accName,
          date: effectiveDate,
          periodIndex: newPeriodIdx,
          note: `Saldo ${accName} ke Tabungan`,
          savingsId: batchId,
          savingsAccount: accName,
          savingsAction: "deposit",
          isSystemSplit: true
        },
        false
      );
    }
  }

  addTransaction(
    {
      type: "income",
      amount: salaryVal,
      category: "Gaji",
      account: targetAcc,
      date: effectiveDate,
      periodIndex: newPeriodIdx,
      note: note || "Gaji",
      salaryBatchId: batchId
    },
    false
  );

  const splitPercent = normalizeSavingsSplitPercent(settings.savingsSplitPercent);
  const splitSavings = Math.round(salaryVal * (splitPercent / 100));
  if (splitSavings > 0) {
    recordSavingsByAccount(targetAcc, splitSavings);
    addTransaction(
      {
        type: "expense",
        amount: splitSavings,
        category: "Tabungan",
        account: targetAcc,
        date: effectiveDate,
        periodIndex: newPeriodIdx,
        note: `${splitPercent}% gaji ke Tabungan`,
        savingsId: batchId,
        savingsAccount: targetAcc,
        savingsAction: "deposit",
        isSystemSplit: true
      },
      false
    );
  }

  const totalAdded = nonCashSwept + splitSavings;
  savings.balance = (Number(savings.balance) || 0) + totalAdded;
  savings.logs = Array.isArray(savings.logs) ? savings.logs : [];
  savings.logs.unshift({
    id: batchId,
    action: "deposit",
    amount: totalAdded,
    note: `Gaji ${formatRupiah(salaryVal)}`,
    account: targetAcc,
    date: effectiveDate
  });
  savings.logs = savings.logs.slice(0, 40);
  saveJSON(KEYS.SAVINGS, savings);

  const spendablePool = Math.max(0, salaryVal - splitSavings);
  settings.monthlySalary = salaryVal;
  MAIN_GROUPS.forEach((g) => {
    settings.budgets[g] = Math.round((spendablePool * (GROUP_RATIOS[g] || 0)) / 1000) * 1000;
  });
  saveJSON(KEYS.SETTINGS, settings);

  saveJSON(KEYS.TRANSACTIONS, transactions);
  refreshAll(false);
}

function applySavingsChange(action, amount, note, account) {
  const val = Number(amount) || 0;
  if (val <= 0) return;

  const accResolved = resolveExistingAccountName(account);
  const entryId = generateId();
  const dateStr = toLocalDateStr(new Date());

  if (action === "withdraw") {
    const actualCut = Math.min(Number(savings.balance) || 0, val);
    savings.balance = Math.max(0, (Number(savings.balance) || 0) - actualCut);
    recordSavingsByAccount(accResolved, -actualCut);
    addTransaction({
      type: "income",
      amount: val,
      category: "Tabungan",
      account: accResolved,
      date: dateStr,
      note: note || `Tarik (${accResolved})`,
      savingsId: entryId,
      savingsAccount: accResolved,
      savingsAction: "withdraw",
      savingsCutAmount: actualCut
    });
  } else {
    savings.balance = (Number(savings.balance) || 0) + val;
    recordSavingsByAccount(accResolved, val);
    addTransaction({
      type: "expense",
      amount: val,
      category: "Tabungan",
      account: accResolved,
      date: dateStr,
      note: note || `Setor (${accResolved})`,
      savingsId: entryId,
      savingsAccount: accResolved,
      savingsAction: "deposit",
      savingsCutAmount: val
    });
  }

  savings.logs = Array.isArray(savings.logs) ? savings.logs : [];
  savings.logs.unshift({
    id: entryId,
    action,
    amount: val,
    note,
    account: accResolved,
    date: dateStr
  });
  savings.logs = savings.logs.slice(0, 40);

  saveJSON(KEYS.SAVINGS, savings);
  renderSavings();
  renderGoals();
}

function renderSavings() {
  const tabEl = document.getElementById("totalSavingsTab");
  const totalSav = Number(savings.balance) || 0;
  if (tabEl) tabEl.textContent = formatRupiah(totalSav);

  const barEl = document.getElementById("savingsAllocationBar");
  const breakdownEl = document.getElementById("savingsAccountBreakdown");
  const map = ensureSavingsAccountMap();
  const entries = Object.entries(map).filter(([, amt]) => (Number(amt) || 0) > 0);
  const sumEntries = entries.reduce((s, [, amt]) => s + Number(amt), 0);

  if (barEl) {
    if (entries.length === 0 || sumEntries <= 0) {
      barEl.innerHTML = "";
    } else {
      barEl.innerHTML = entries
        .map(([accName, amt], idx) => {
          const pct = Math.max(4, (Number(amt) / sumEntries) * 100);
          const color = ACCOUNT_BAR_COLORS[idx % ACCOUNT_BAR_COLORS.length];
          return `<div title="${escapeHtml(accName)}: ${formatRupiah(amt)}" style="width:${pct}%;background:${color};height:100%;"></div>`;
        })
        .join("");
    }
  }

  if (breakdownEl) {
    if (entries.length === 0) {
      breakdownEl.innerHTML = `<span class="muted tiny-text">Belum ada rincian per akun.</span>`;
    } else {
      breakdownEl.innerHTML = entries
        .map(([accName, amt], idx) => {
          const color = ACCOUNT_BAR_COLORS[idx % ACCOUNT_BAR_COLORS.length];
          return `
            <span class="account-pill" style="background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;">
              <span style="width:10px;height:10px;border-radius:50%;background:${color};display:inline-block;"></span>
              <span>${escapeHtml(accName)}: <strong>${formatRupiah(amt)}</strong></span>
            </span>
          `;
        })
        .join("");
    }
  }

  const listEl = document.getElementById("savingsHistoryList");
  if (!listEl) return;

  const logs = Array.isArray(savings.logs) ? savings.logs : [];
  if (logs.length === 0) {
    listEl.innerHTML = `<p class="muted tiny-text">Belum ada riwayat tabungan.</p>`;
    return;
  }

  listEl.innerHTML = logs
    .map((l) => {
      const sign = l.action === "withdraw" ? "-" : "+";
      const accTag = l.account ? ` • ${l.account}` : "";
      return `<div class="mini-log-item"><span>${escapeHtml(l.note)} (${escapeHtml(l.date)}${escapeHtml(accTag)})</span><strong>${sign}${formatRupiah(l.amount)}</strong></div>`;
    })
    .join("");
}

function addTransaction(data, shouldRefresh = true) {
  const accName = resolveExistingAccountName(data.account || data.wallet);
  const toAccName = data.toAccount || data.toWallet ? resolveExistingAccountName(data.toAccount || data.toWallet) : "";
  const txType = data.type || "expense";
  const periodIdx = Number(data.periodIndex) || getCurrentPeriodIndex();

  let category = data.category || "Lainnya";
  let subgroup = "";

  if (txType === "expense" && category !== "Tabungan") {
    if (!MAIN_GROUPS.includes(category)) {
      category = classifyMainGroupFromText(data.note || category);
    }
    subgroup = inferSubgroupName(data.note || "", category, data.subgroup || "");
    if (periodIdx === getCurrentPeriodIndex()) {
      registerSubgroup(category, subgroup);
    }
  }

  const tx = {
    id: generateId(),
    type: txType,
    amount: Number(data.amount) || 0,
    category,
    subgroup,
    account: accName,
    toAccount: toAccName,
    date: data.date || toLocalDateStr(new Date()),
    periodIndex: periodIdx,
    note: data.note || "Transaksi",
    savingsId: data.savingsId || "",
    savingsAccount: data.savingsAccount || accName,
    savingsAction: data.savingsAction || "",
    savingsCutAmount: Number(data.savingsCutAmount) || 0,
    salaryBatchId: data.salaryBatchId || "",
    isSystemSplit: Boolean(data.isSystemSplit),
    debtId: data.debtId || "",
    debtMode: data.debtMode || "",
    debtPayAmount: Number(data.debtPayAmount) || 0,
    prevRemainingAmount: data.prevRemainingAmount ?? null,
    prevPaidMonths: data.prevPaidMonths ?? null,
    prevStatus: data.prevStatus || "",
    prevPaidPeriodIndex: data.prevPaidPeriodIndex ?? null,
    prevLastPaidAt: data.prevLastPaidAt ?? null,
    prevPaidCount: data.prevPaidCount ?? null,
    prevDueDate: data.prevDueDate ?? null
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
  const amt = Number(tx.savingsCutAmount) || Number(tx.amount) || 0;
  if (amt <= 0) return;

  const isSavingsTx = Boolean(tx.savingsId) || tx.category === "Tabungan";
  if (!isSavingsTx) return;

  const action = tx.savingsAction || (tx.type === "income" ? "withdraw" : "deposit");
  const targetAcc = resolveExistingAccountName(tx.savingsAccount || tx.account);
  savings.balance = Number(savings.balance) || 0;
  savings.logs = Array.isArray(savings.logs) ? savings.logs : [];

  if (action === "deposit") {
    savings.balance = Math.max(0, savings.balance - amt);
    recordSavingsByAccount(targetAcc, -amt);
  } else if (action === "withdraw") {
    savings.balance = savings.balance + amt;
    recordSavingsByAccount(targetAcc, amt);
  }

  if (tx.savingsId) {
    const remainingWithSameId = transactions.filter((t) => t.id !== tx.id && t.savingsId === tx.savingsId);
    if (remainingWithSameId.length === 0) {
      savings.logs = savings.logs.filter((l) => l.id !== tx.savingsId);
    }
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

function revertDebtProgressForDeletedTx(tx) {
  if (!tx) return;

  let targetDebt = null;
  if (tx.debtId) {
    targetDebt = debts.find((d) => d.id === tx.debtId) || null;
  }
  if (!targetDebt && /^bayar\s+/i.test(tx.note || "")) {
    const partyQuery = String(tx.note || "").replace(/^bayar\s+/i, "").trim().toLowerCase();
    targetDebt = debts.find((d) => String(d.party || "").trim().toLowerCase() === partyQuery) || null;
  }
  if (!targetDebt) return;

  if (targetDebt.mode === "recurring") {
    if (tx.prevPaidPeriodIndex !== null && tx.prevPaidPeriodIndex !== undefined) {
      targetDebt.paidPeriodIndex = Number(tx.prevPaidPeriodIndex) || 0;
    } else if (Number(targetDebt.paidPeriodIndex) === Number(tx.periodIndex || getCurrentPeriodIndex())) {
      targetDebt.paidPeriodIndex = 0;
    }

    if (tx.prevLastPaidAt !== null && tx.prevLastPaidAt !== undefined) {
      targetDebt.lastPaidAt = tx.prevLastPaidAt;
    }
    if (tx.prevPaidCount !== null && tx.prevPaidCount !== undefined) {
      targetDebt.paidCount = Math.max(0, Number(tx.prevPaidCount) || 0);
    } else if (targetDebt.paidCount) {
      targetDebt.paidCount = Math.max(0, Number(targetDebt.paidCount) - 1);
    }
    if (tx.prevDueDate) {
      targetDebt.dueDate = tx.prevDueDate;
    }
  } else {
    const refunded = Number(tx.debtPayAmount) || Number(tx.amount) || 0;
    if (tx.prevRemainingAmount !== null && tx.prevRemainingAmount !== undefined) {
      targetDebt.remainingAmount = Math.min(targetDebt.totalAmount || Infinity, Number(tx.prevRemainingAmount) || 0);
    } else {
      targetDebt.remainingAmount = Math.min(
        targetDebt.totalAmount || Infinity,
        (Number(targetDebt.remainingAmount) || 0) + refunded
      );
    }

    if (tx.prevPaidMonths !== null && tx.prevPaidMonths !== undefined) {
      targetDebt.paidMonths = Math.max(0, Number(tx.prevPaidMonths) || 0);
    } else if (targetDebt.paidMonths) {
      targetDebt.paidMonths = Math.max(0, Number(targetDebt.paidMonths) - 1);
    }

    if (tx.prevDueDate) {
      targetDebt.dueDate = tx.prevDueDate;
    }

    if (tx.prevStatus) {
      targetDebt.status = tx.prevStatus;
    } else if ((Number(targetDebt.remainingAmount) || 0) > 0) {
      targetDebt.status = "unpaid";
      delete targetDebt.paidAt;
    }
  }

  saveJSON(KEYS.DEBTS, debts);
}

function deleteTransaction(id) {
  const target = transactions.find((t) => t.id === id);
  if (!target) return;

  if (target.salaryBatchId) {
    const relatedSplits = transactions.filter(
      (t) => t.id !== target.id && t.savingsId === target.salaryBatchId
    );
    relatedSplits.forEach((sp) => revertSavingsForDeletedTx(sp));
    transactions = transactions.filter(
      (t) => t.id !== target.id && t.savingsId !== target.salaryBatchId
    );
    savings.logs = (savings.logs || []).filter((l) => l.id !== target.salaryBatchId);
    saveJSON(KEYS.SAVINGS, savings);
  } else {
    revertSavingsForDeletedTx(target);
    revertDebtProgressForDeletedTx(target);
    transactions = transactions.filter((t) => t.id !== id);
  }

  saveJSON(KEYS.TRANSACTIONS, transactions);
  refreshAll(false);
}

// =========================================================
// NOTIFIKASI & POP-UP SAAT SALDO MINUS DI SD
// =========================================================
function getNegativeAccounts() {
  const balances = computeAccountBalances();
  return Object.entries(balances)
    .filter(([, bal]) => Number(bal) < 0)
    .map(([name, balance]) => ({ name, balance: Number(balance) }));
}

function checkNegativeBalancesAlert() {
  const banner = document.getElementById("negativeBalanceBanner");
  const textEl = document.getElementById("negativeBalanceText");
  if (!banner || !textEl) return;

  const negs = getNegativeAccounts();
  if (negs.length === 0) {
    dismissedNegativeSig = "";
    banner.classList.add("hidden");
    return;
  }

  const sig = negs.map((n) => `${n.name}:${n.balance}`).join("|");
  if (sig === dismissedNegativeSig) {
    banner.classList.add("hidden");
    return;
  }

  const summary = negs.map((n) => `${n.name} (${formatRupiah(n.balance)})`).join(", ");
  textEl.textContent = `${summary} • Tabungan: ${formatRupiah(savings.balance || 0)}`;
  banner.classList.remove("hidden");
}

function openNegativeBalanceModal() {
  const negs = getNegativeAccounts();
  const firstNeg = negs[0];
  const modal = document.getElementById("negativeBalanceModal");
  const desc = document.getElementById("negativeModalDesc");
  const accSelect = document.getElementById("negTargetAccount");

  if (!modal) return;
  if (firstNeg && accSelect) {
    accSelect.value = resolveExistingAccountName(firstNeg.name);
    const needed = Math.abs(firstNeg.balance);
    setRupiahInputValue("negWithdrawAmount", needed);
    desc.textContent = `${firstNeg.name} minus ${formatRupiah(needed)} • Tabungan: ${formatRupiah(savings.balance || 0)}`;
  }
  modal.classList.remove("hidden");
}

// =========================================================
// TANGGUNGAN (DIPISAH DENGAN RUTINAN) + LOADING BAR GRADASI & API MEMBESAR
// =========================================================
function addDebtItem(item) {
  debts.unshift({
    id: generateId(),
    mode: item.mode || "recurring",
    frequency: item.frequency || "monthly",
    group: MAIN_GROUPS.includes(item.group) ? item.group : "Kebutuhan Pokok / Rutin",
    totalAmount: Number(item.totalAmount) || 0,
    remainingAmount: Number(item.remainingAmount) ?? Number(item.totalAmount) ?? 0,
    monthlyInstallment: Number(item.monthlyInstallment) || 0,
    tenorMonths: Number(item.tenorMonths) || 1,
    paidMonths: Number(item.paidMonths) || 0,
    party: item.party || "Tanggungan",
    dueDate: item.dueDate || "",
    paidPeriodIndex: 0,
    paidCount: 0,
    status: "unpaid",
    createdAt: toLocalDateStr(new Date())
  });
  saveJSON(KEYS.DEBTS, debts);
  renderDebts();
  renderSummaryCards();
}

function advanceDueDateByMonths(dueDateStr, monthsToAdd = 1) {
  const base = dueDateStr ? new Date(`${dueDateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return "";
  const targetDay = base.getDate();
  const next = new Date(base.getFullYear(), base.getMonth() + monthsToAdd, 1);
  const lastDayOfNextMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(targetDay, lastDayOfNextMonth));
  return toLocalDateStr(next);
}

function advanceDueDateByFrequency(dueDateStr, frequency) {
  const base = dueDateStr ? new Date(`${dueDateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return "";
  if (frequency === "weekly") {
    base.setDate(base.getDate() + 7);
    return toLocalDateStr(base);
  }
  if (frequency === "yearly") {
    return advanceDueDateByMonths(dueDateStr, 12);
  }
  return advanceDueDateByMonths(dueDateStr, 1);
}

function isRecurringPaidThisPeriod(debt) {
  if (debt.mode !== "recurring") return false;
  return Number(debt.paidPeriodIndex) === getCurrentPeriodIndex();
}

function getDaysUntilDue(dueDateStr) {
  if (!dueDateStr) return 30;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(`${dueDateStr}T00:00:00`);
  if (Number.isNaN(due.getTime())) return 30;
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

// Gerak & skala api murni dari tanggal jatuh tempo (bukan jumlah cicilan terbayar)
function getBurnProgressRatio(debt) {
  const days = getDaysUntilDue(debt?.dueDate);
  if (days <= 0) return 1;
  if (days >= 30) return 0;
  return Math.min(1, Math.max(0, (30 - days) / 30));
}

function renderHourglassCoinBar(debt, isDone = false) {
  if (isDone) {
    return `
      <div style="width:100%;height:14px;border-radius:999px;background:#dcfce7;border:1px solid #86efac;overflow:hidden;margin-bottom:10px;position:relative;">
        <div style="width:100%;height:100%;background:linear-gradient(90deg,#34d399 0%,#10b981 100%);"></div>
      </div>
    `;
  }

  const ratio = getBurnProgressRatio(debt);
  const pct = Math.min(100, Math.max(6, Math.round(ratio * 100)));
  const fireScale = (0.75 + ratio * 0.8).toFixed(2);
  const fireLeftPct = Math.min(95, Math.max(5, pct));

  return `
    <div style="position:relative;width:100%;padding:10px 0 6px;margin-bottom:8px;box-sizing:border-box;">
      <div style="width:100%;height:12px;border-radius:999px;background:#e2e8f0;overflow:hidden;border:1px solid #cbd5e1;">
        <div style="width:${pct}%;height:100%;border-radius:999px;background:linear-gradient(90deg,#22c55e 0%,#eab308 50%,#f97316 80%,#ef4444 100%);transition:width 0.3s ease;"></div>
      </div>
      <div style="position:absolute;top:50%;left:${fireLeftPct}%;transform:translate(-50%,-55%) scale(${fireScale});transform-origin:center bottom;transition:left 0.3s ease,transform 0.3s ease;pointer-events:none;">
        <svg viewBox="0 0 28 32" width="22" height="26" style="display:block;filter:drop-shadow(0 1px 3px rgba(234,88,12,0.45));">
          <path d="M14.5 2C14.5 8 7 11.5 7 19.5C7 25 10.8 29 15 29C19.5 29 23 25 23 19.8C23 15.2 20 12 18.2 9.8C18.4 12.5 16.8 14.2 15.2 14.6C16.6 11.5 16.8 6.8 14.5 2Z"
                fill="#f97316" stroke="#9a3412" stroke-width="1.1" stroke-linejoin="round"/>
          <path d="M14.8 13.5C14.8 17 11.2 19 11.2 23.2C11.2 26 13 27.5 15.2 27.5C17.4 27.5 19 26 19 23.4C19 20.8 17.2 18.8 16.2 17.6C16.3 19.2 15.4 20.2 14.5 20.5C15.4 18.5 15.6 16 14.8 13.5Z"
                fill="#fde047"/>
        </svg>
      </div>
    </div>
  `;
}

function buildGoogleCalendarUrl(debt) {
  const baseDate = debt.dueDate
    ? new Date(`${debt.dueDate}T09:00:00`)
    : new Date(Date.now() + 86400000);
  const pad = (n) => String(n).padStart(2, "0");
  const y = baseDate.getFullYear();
  const m = pad(baseDate.getMonth() + 1);
  const d = pad(baseDate.getDate());
  const startStr = `${y}${m}${d}T090000`;
  const endStr = `${y}${m}${d}T093000`;

  const amt = debt.mode === "installment" ? debt.monthlyInstallment : debt.totalAmount;
  const title = encodeURIComponent(`Bayar ${debt.party} (${formatRupiah(amt)})`);
  const details = encodeURIComponent(`Pengingat: ${debt.party} (${formatRupiah(amt)})`);
  const recur = debt.mode === "recurring"
    ? debt.frequency === "weekly"
      ? "&recur=RRULE:FREQ=WEEKLY"
      : debt.frequency === "yearly"
        ? "&recur=RRULE:FREQ=YEARLY"
        : "&recur=RRULE:FREQ=MONTHLY"
    : "";

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startStr}/${endStr}&details=${details}${recur}`;
}

function payDebtWithAccount(id, accountName) {
  const target = debts.find((d) => d.id === id);
  if (!target) return;

  const chosenAcc = resolveExistingAccountName(accountName || getDefaultAccountName());
  const payAmount =
    target.mode === "installment"
      ? Math.min(target.remainingAmount, target.monthlyInstallment || target.remainingAmount)
      : target.mode === "recurring"
        ? target.totalAmount
        : target.remainingAmount;

  if (!payAmount || payAmount <= 0) return;

  const snapshot = {
    debtId: target.id,
    debtMode: target.mode,
    debtPayAmount: payAmount,
    prevRemainingAmount: Number(target.remainingAmount) || 0,
    prevPaidMonths: Number(target.paidMonths) || 0,
    prevStatus: target.status || "unpaid",
    prevPaidPeriodIndex: Number(target.paidPeriodIndex) || 0,
    prevLastPaidAt: target.lastPaidAt || "",
    prevPaidCount: Number(target.paidCount) || 0,
    prevDueDate: target.dueDate || ""
  };

  if (target.mode === "recurring") {
    target.paidPeriodIndex = getCurrentPeriodIndex();
    target.lastPaidAt = toLocalDateStr(new Date());
    target.paidCount = (target.paidCount || 0) + 1;
    target.dueDate = advanceDueDateByFrequency(target.dueDate, target.frequency);
  } else {
    target.remainingAmount = Math.max(0, target.remainingAmount - payAmount);
    target.paidMonths = (target.paidMonths || 0) + 1;
    if (target.remainingAmount <= 0) {
      target.status = "paid";
      target.paidAt = toLocalDateStr(new Date());
    } else if (target.mode === "installment") {
      // PayLater / Cicilan: jatuh tempo bergeser ke bulan berikutnya (mis. 1 April -> 1 Mei)
      target.dueDate = advanceDueDateByMonths(target.dueDate, 1);
    }
  }

  saveJSON(KEYS.DEBTS, debts);

  const txType = target.mode === "receivable" ? "income" : "expense";
  const group = MAIN_GROUPS.includes(target.group) ? target.group : classifyMainGroupFromText(target.party);

  addTransaction({
    type: txType,
    amount: payAmount,
    category: txType === "income" ? "Transfer Masuk" : group,
    subgroup: inferSubgroupName(target.party, group),
    account: chosenAcc,
    date: toLocalDateStr(new Date()),
    note: `Bayar ${target.party}`,
    ...snapshot
  });

  renderDebts();
}

function deleteDebt(id) {
  debts = debts.filter((d) => d.id !== id);
  saveJSON(KEYS.DEBTS, debts);
  renderDebts();
  renderSummaryCards();
}

function renderDebts() {
  const recurringItems = debts.filter((d) => d.mode === "recurring");
  const obligationItems = debts.filter((d) => d.mode !== "recurring");

  const unpaidRecurring = recurringItems
    .filter((d) => !isRecurringPaidThisPeriod(d))
    .reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);

  const unpaidObligations = obligationItems
    .filter((d) => d.status !== "paid" && d.mode !== "receivable")
    .reduce((s, d) => s + (Number(d.remainingAmount) || 0), 0);

  const recPill = document.getElementById("recurringSummaryPill");
  if (recPill) recPill.textContent = formatRupiah(unpaidRecurring);

  const debtPill = document.getElementById("debtSummaryPill");
  if (debtPill) debtPill.textContent = formatRupiah(unpaidObligations);

  const accOptionsHtml = settings.accounts
    .map((a) => `<option value="${escapeHtml(a.name)}">${escapeHtml(a.name)}</option>`)
    .join("");

  const renderCard = (d) => {
    const isRecPaidNow = isRecurringPaidThisPeriod(d);
    const isFixedPaid = d.mode !== "recurring" && d.status === "paid";
    const isDone = isRecPaidNow || isFixedPaid;

    const freqLabel = d.frequency === "weekly" ? "Mingguan" : d.frequency === "yearly" ? "Tahunan" : "Bulanan";
    const modeLabel =
      d.mode === "recurring"
        ? `${freqLabel} • ${formatRupiah(d.totalAmount)}`
        : d.mode === "receivable"
          ? `Piutang • ${formatRupiah(d.remainingAmount)}`
          : d.mode === "installment"
            ? `Cicilan (${d.paidMonths || 0}/${d.tenorMonths} bln) • Sisa ${formatRupiah(d.remainingAmount)}`
            : `Sekali Bayar • Sisa ${formatRupiah(d.remainingAmount)}`;

    const dueText = d.dueDate ? ` • Jatuh tempo: ${d.dueDate}` : "";
    const statusBadge = isRecPaidNow
      ? `<span class="badge-mode" style="background:#dcfce7;color:#166534;margin-left:6px;">Dibayar Periode Ini</span>`
      : isFixedPaid
        ? `<span class="badge-mode" style="background:#dcfce7;color:#166534;margin-left:6px;">Lunas</span>`
        : "";

    const calUrl = buildGoogleCalendarUrl(d);
    const cardStyle = isDone
      ? "background:#f8fafc;border:1px solid #86efac;flex-direction:column;align-items:stretch;"
      : "flex-direction:column;align-items:stretch;";

    return `
      <div class="debt-item ${isFixedPaid ? "paid" : ""}" style="${cardStyle}">
        ${renderHourglassCoinBar(d, isDone)}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <div class="debt-title">${escapeHtml(d.party)}${statusBadge}</div>
            <div class="debt-meta">${modeLabel}${dueText}</div>
          </div>
          <div class="debt-actions">
            ${
              !isDone
                ? `
                  <select id="payAcc_${d.id}" style="padding: 5px 8px; border-radius: 8px; border: 1px solid #cbd5e1; font-size: 0.78rem;">
                    ${accOptionsHtml}
                  </select>
                  <button type="button" class="btn-settle" onclick="payDebtWithAccount('${d.id}', document.getElementById('payAcc_${d.id}').value)">Bayar</button>
                `
                : ""
            }
            <a href="${calUrl}" target="_blank" rel="noopener noreferrer" class="btn-chip" style="text-decoration:none;">Kalender</a>
            <button type="button" class="btn-delete" onclick="deleteDebt('${d.id}')">Hapus</button>
          </div>
        </div>
      </div>
    `;
  };

  const recEl = document.getElementById("recurringListTabDebts");
  if (recEl) {
    recEl.innerHTML =
      recurringItems.length === 0
        ? `<p class="muted tiny-text">Belum ada rutinan.</p>`
        : recurringItems.map(renderCard).join("");
  }

  const debtEl = document.getElementById("debtListTabDebts");
  if (debtEl) {
    debtEl.innerHTML =
      obligationItems.length === 0
        ? `<p class="muted tiny-text">Belum ada tanggungan.</p>`
        : obligationItems.map(renderCard).join("");
  }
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

function buildGoalEstimateMessage(goal) {
  const remaining = Math.max(0, (goal.targetAmount || 0) - (goal.savedAmount || 0));
  if (remaining <= 0) return "Tercapai";
  const targetMonths = Math.max(1, goal.months || 12);
  const perMonth = Math.ceil(remaining / targetMonths);
  return `Estimasi: ${formatRupiah(perMonth)}/bln (${targetMonths} bln)`;
}

function renderGoals() {
  const badge = document.getElementById("goalCountBadge");
  if (badge) badge.textContent = `${goals.length} Target`;

  const html =
    goals.length === 0
      ? `<p class="muted tiny-text">Belum ada target.</p>`
      : goals
          .map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round(((g.savedAmount || 0) / g.targetAmount) * 100)) : 0;
            const estMsg = buildGoalEstimateMessage(g);
            return `
              <div class="goal-card">
                <div class="goal-top">
                  <div>
                    <div class="goal-title">${escapeHtml(g.title)}</div>
                    <div class="goal-meta">${formatRupiah(g.savedAmount || 0)} / ${formatRupiah(g.targetAmount)} (${pct}%) • ${escapeHtml(estMsg)}</div>
                  </div>
                  <div class="debt-actions">
                    <button type="button" class="btn-settle" onclick="addTopUpToGoal('${g.id}', 100000)">+ Rp100rb</button>
                    <button type="button" class="btn-delete" onclick="deleteGoal('${g.id}')">Hapus</button>
                  </div>
                </div>
                <div class="progress-track" style="width:100%;">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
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
// RINGKASAN, EVALUASI & TIPS YANG SALING NYAMBUNG (1-2 KALIMAT)
// =========================================================
function refreshAll(forceRefreshTips = false) {
  renderSummaryCards();
  renderSavings();
  checkNegativeBalancesAlert();
  renderEvaluations();
  renderBudgetAndChart();
  renderDebts();
  renderGoals();
  populatePeriodFilter();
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

  const periodTx = getActivePeriodTransactions();
  const income = periodTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = periodTx
    .filter((t) => t.type === "expense" && t.category !== "Tabungan")
    .reduce((s, t) => s + t.amount, 0);

  const unpaidRecurring = debts
    .filter((d) => d.mode === "recurring" && !isRecurringPaidThisPeriod(d))
    .reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
  const unpaidObligations = debts
    .filter((d) => d.mode !== "recurring" && d.status !== "paid" && d.mode !== "receivable")
    .reduce((s, d) => s + (Number(d.remainingAmount) || 0), 0);

  document.getElementById("monthIncome").textContent = formatRupiah(income);
  document.getElementById("monthExpense").textContent = formatRupiah(expense);
  const homeDebtEl = document.getElementById("homeUnpaidDebt");
  if (homeDebtEl) homeDebtEl.textContent = formatRupiah(unpaidRecurring + unpaidObligations);
}

function summarizePeriod(txList) {
  const expenses = txList.filter((t) => t.type === "expense" && t.category !== "Tabungan");
  const incomes = txList.filter((t) => t.type === "income");
  const totalExp = expenses.reduce((s, t) => s + t.amount, 0);
  const totalInc = incomes.reduce((s, t) => s + t.amount, 0);

  const byCat = {};
  const countByCat = {};
  expenses.forEach((t) => {
    const grp = MAIN_GROUPS.includes(t.category) ? t.category : classifyMainGroupFromText(t.note);
    byCat[grp] = (byCat[grp] || 0) + t.amount;
    countByCat[grp] = (countByCat[grp] || 0) + 1;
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

function renderEvaluations() {
  const r = getDateRanges();
  const yStats = summarizePeriod(filterTxByRange(r.yesterday, r.yesterday));
  const wStats = summarizePeriod(filterTxByRange(r.startOfLastWeek, r.endOfLastWeek));
  const mStats = summarizePeriod(filterTxByRange(r.startOfLastMonth, r.endOfLastMonth));

  document.getElementById("dateEvalYesterday").textContent = toLocalDateStr(r.yesterday);
  document.getElementById("dateEvalLastWeek").textContent =
    `${toLocalDateStr(r.startOfLastWeek)} s.d. ${toLocalDateStr(r.endOfLastWeek)}`;
  document.getElementById("dateEvalLastMonth").textContent =
    `${toLocalDateStr(r.startOfLastMonth)} s.d. ${toLocalDateStr(r.endOfLastMonth)}`;

  let textY = "";
  if (yStats.countExp === 0) {
    textY = "Kemarin nggak ada pengeluaran sama sekali, tumben dompet lu selamat.";
  } else {
    const topY = yStats.topCat ? ` paling gede di ${yStats.topCat[0]} (${formatRupiah(yStats.topCat[1])})` : "";
    textY = `Kemarin habis ${formatRupiah(yStats.totalExp)} (${yStats.countExp}x),${topY}.`;
  }

  let textW = "";
  if (wStats.countExp === 0) {
    textW = yStats.countExp > 0
      ? "Minggu kemarin bersih tanpa jajan, jangan sampai kebocoran kemarin keulang minggu ini."
      : "Minggu kemarin juga adem tanpa pengeluaran, pertahanin biar nggak boncos.";
  } else {
    const topW = wStats.topCat ? `${wStats.topCat[0]} (${formatRupiah(wStats.topCat[1])})` : "-";
    textW = limitToMaxTwoSentences(`Minggu kemarin keluar ${formatRupiah(wStats.totalExp)}, paling gede di ${topW}.`);
  }

  let textM = "";
  if (mStats.countExp === 0) {
    textM = "Bulan kemarin belum ada pengeluaran tercatat.";
  } else {
    const topM = mStats.topCat ? `${mStats.topCat[0]} (${formatRupiah(mStats.topCat[1])})` : "-";
    textM = limitToMaxTwoSentences(`Bulan kemarin total keluar ${formatRupiah(mStats.totalExp)}, paling besar di ${topM}.`);
  }

  document.getElementById("textEvalYesterday").textContent = textY;
  document.getElementById("textEvalLastWeek").textContent = textW;
  document.getElementById("textEvalLastMonth").textContent = textM;
}

function computeBundleFingerprint(todayStr, weekStr, periodIdx, todayStats, weekStats, periodStats, alertSig) {
  return [
    todayStr,
    weekStr,
    periodIdx,
    alertSig,
    `d:${todayStats.countExp}:${todayStats.totalExp}`,
    `w:${weekStats.countExp}:${weekStats.totalExp}`,
    `p:${periodStats.countExp}:${periodStats.totalExp}`
  ].join("|");
}

async function updateSmartTips(forceRefresh = false) {
  const r = getDateRanges();
  const todayStr = toLocalDateStr(r.today);
  const weekStr = toLocalDateStr(r.startOfThisWeek);

  const todayStats = summarizePeriod(filterTxByRange(r.today, r.today));
  const weekStats = summarizePeriod(filterTxByRange(r.startOfThisWeek, r.today));
  const periodStats = summarizePeriod(getActivePeriodTransactions());

  const budgetAlerts = [];
  MAIN_GROUPS.forEach((cat) => {
    const spent = periodStats.byCat[cat] || 0;
    const limit = settings.budgets[cat] || 0;
    if (limit > 0) {
      const ratio = spent / limit;
      if (ratio >= 1) budgetAlerts.push(`${cat}:OVER`);
      else if (ratio >= 0.8) budgetAlerts.push(`${cat}:WARN`);
    }
  });
  const alertSig = budgetAlerts.sort().join(",") || "OK";

  const bundleFp = computeBundleFingerprint(todayStr, weekStr, r.activePeriodIdx, todayStats, weekStats, periodStats, alertSig);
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
  let focusCat = null;
  let overLimit = false;
  let nearLimit = false;

  for (const cat of MAIN_GROUPS) {
    const spent = periodStats.byCat[cat] || 0;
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
      today: "Hari ini belum ada pengeluaran, tahan terus biar nggak impulsif.",
      week: "Karena hari ini masih bersih, minggu ini tinggal jaga ritme.",
      month: "Periode ini masih aman, sisain ruang buat kebutuhan wajib."
    };
  }

  const todayCount = todayStats.countByCat[focusCat] || 0;
  const todaySpent = todayStats.byCat[focusCat] || 0;
  const weekSpent = weekStats.byCat[focusCat] || 0;
  const periodSpent = periodStats.byCat[focusCat] || 0;
  const limitVal = settings.budgets[focusCat] || 0;

  if (overLimit) {
    return {
      today: todayCount > 0
        ? `Hari ini masih keluar ${formatRupiah(todaySpent)} di "${focusCat}" padahal limitnya jebol, stop dulu njing.`
        : `Aman hari ini nggak nambah di "${focusCat}", soalnya limitnya udah lewat batas.`,
      week: `Minggu ini "${focusCat}" udah tembus ${formatRupiah(weekSpent)}, sisa minggu ini wajib ngerem.`,
      month: `Periode ini "${focusCat}" udah ${formatRupiah(periodSpent)} dari ${formatRupiah(limitVal)}, tahan sampai periode baru.`
    };
  }

  if (nearLimit) {
    return {
      today: todayCount > 0
        ? `Hari ini keluar ${formatRupiah(todaySpent)} (${todayCount}x) di "${focusCat}", besok dikurangin.`
        : `Hari ini belum nambah di "${focusCat}", pertahanin karena kuotanya menipis.`,
      week: `Minggu ini "${focusCat}" udah ${formatRupiah(weekSpent)}, jangan dihajar terus kalau nggak mau jebol.`,
      month: `Periode ini "${focusCat}" kepakai ${formatRupiah(periodSpent)} dari ${formatRupiah(limitVal)}, atur napas.`
    };
  }

  return {
    today: todayCount > 0
      ? `Hari ini udah ${todayCount}x keluar duit di "${focusCat}" (${formatRupiah(todaySpent)}), besok hemat.`
      : `Hari ini belum keluar di "${focusCat}", lumayan buat nahan ritme.`,
    week: `Minggu ini "${focusCat}" udah ${formatRupiah(weekSpent)}, jaga biar tetap aman.`,
    month: `Periode ini "${focusCat}" baru kepakai ${formatRupiah(periodSpent)}, pertahanin.`
  };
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

  if (/\b(wifi|kuota|paket\s*data|listrik|token|spotify|netflix|langganan\s*rutin)\b/.test(lower)) {
    return {
      kind: "debt",
      mode: "recurring",
      frequency: "monthly",
      group: classifyMainGroupFromText(lower),
      amount,
      tenorMonths: 1,
      monthlyInstallment: amount,
      party: rawText
    };
  }

  if (/\b(cicilan|paylater|spaylater|utang|hutang|tanggungan|bon)\b/.test(lower)) {
    const tenorMatch = lower.match(/(\d+)\s*(?:bulan|bln|x)/);
    const tenorMonths = tenorMatch ? Math.max(1, parseInt(tenorMatch[1], 10)) : 6;
    const mode = /\b(cicilan|paylater|spaylater)\b/.test(lower) ? "installment" : "lump_sum";
    return {
      kind: "debt",
      mode,
      group: classifyMainGroupFromText(lower),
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

  if (type === "income") {
    let category = "Transfer Masuk";
    if (lower.includes("gaji")) category = "Gaji";
    else if (lower.includes("bonus") || lower.includes("lembur")) category = "Bonus & Lembur";
    else if (lower.includes("freelance") || lower.includes("jual")) category = "Usaha / Freelance";

    return {
      kind: "transaction",
      items: [
        {
          type: "income",
          amount,
          category,
          account,
          date: toLocalDateStr(new Date()),
          note: rawText
        }
      ]
    };
  }

  const group = classifyMainGroupFromText(lower);
  const subgroup = inferSubgroupName(rawText, group);

  return {
    kind: "transaction",
    items: [
      {
        type: "expense",
        amount,
        category: group,
        subgroup,
        account,
        date: toLocalDateStr(new Date()),
        note: rawText
      }
    ]
  };
}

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
    // Abaikan error jaringan
  }

  return isVision ? "meta-llama/llama-4-scout-17b-16e-instruct" : "llama-3.1-8b-instant";
}

async function callGroqChat(messages, expectJson = false, isVision = false) {
  if (!canUseAiApi()) throw new Error("AI cooldown / unavailable");

  const apiKey = normalizeApiKey(settings.apiKey);
  let model = await resolveGroqModel(apiKey, isVision);

  const buildBody = (targetModel) => {
    const payload = { model: targetModel, messages, temperature: 0.3 };
    if (expectJson) payload.response_format = { type: "json_object" };
    return JSON.stringify(payload);
  };

  let res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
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
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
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
  if (!res.ok) throw new Error(`Groq error (${res.status})`);

  updateAiBadge("AI Groq Aktif");
  const json = await res.json();
  return json.choices?.[0]?.message?.content || "";
}

async function resolveWorkingGeminiModel(apiKey) {
  const preferred = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-latest", "gemini-2.0-flash"];
  if (activeGeminiModel && !activeGeminiModel.includes("1.5")) return activeGeminiModel;

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (res.ok) {
      const data = await res.json();
      const available = (data.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""));

      for (const cand of preferred) {
        if (available.includes(cand)) {
          activeGeminiModel = cand;
          localStorage.setItem(KEYS.GEMINI_MODEL, activeGeminiModel);
          return activeGeminiModel;
        }
      }
      const anyFlash = available.find((n) => n.includes("flash") && !n.includes("tts") && !n.includes("image") && !n.includes("thinking"));
      if (anyFlash) {
        activeGeminiModel = anyFlash;
        localStorage.setItem(KEYS.GEMINI_MODEL, activeGeminiModel);
        return activeGeminiModel;
      }
    }
  } catch {
    // Abaikan error jaringan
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
  if (!canUseAiApi()) throw new Error("AI cooldown / unavailable");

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
  if (!res.ok) throw new Error(`Gemini error (${res.status})`);

  updateAiBadge("AI Gemini Aktif");
  const json = await res.json();
  return json.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

async function callAiText(promptText, expectJson = false) {
  const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  if (provider === "groq") {
    return callGroqChat([{ role: "user", content: promptText }], expectJson, false);
  }
  return callGeminiWithParts([{ text: promptText }], expectJson);
}

async function parseQuickInputWithAi(rawText, cleanedText) {
  const accNames = settings.accounts.map((a) => a.name);
  const prompt = `Parser keuangan bahasa Indonesia.
Teks: "${rawText}" (koreksi: "${cleanedText}")
Kelompok pengeluaran utama WAJIB salah satu dari: ${JSON.stringify(MAIN_GROUPS)}
Subkelompok: buat nama subkelompok singkat (misal "Kopi", "Bensin", "Kos", "Kontribusi Rumah") dan JANGAN pernah gunakan "Lainnya".
Kategori pemasukan: ${JSON.stringify(INCOME_CATEGORIES)}
Daftar akun TERSEDIA (pilih salah satu persis): ${JSON.stringify(accNames)}

Balas JSON murni tanpa markdown:
- Target: {"kind":"goal","title":"string","targetAmount":number,"months":number}
- Tabungan: {"kind":"savings","action":"deposit"|"withdraw","amount":number,"account":"string"}
- Tanggungan/Rutin/Cicilan: {"kind":"debt","mode":"recurring"|"installment"|"lump_sum","frequency":"monthly"|"weekly"|"yearly","group":"Kebutuhan Pokok / Rutin"|"Keinginan & Gaya Hidup"|"Kontribusi Rumah","amount":number,"tenorMonths":number,"monthlyInstallment":number,"party":"string"}
- Saldo: {"kind":"transaction","items":[{"type":"set_balance","amount":number,"category":"Posisi Saldo","account":"string","note":"string"}]}
- Transaksi: {"kind":"transaction","items":[{"type":"expense"|"income","amount":number,"category":"string","subgroup":"string","account":"string","note":"string"}]}`;

  const text = await callAiText(prompt, true);
  const parsed = JSON.parse(cleanJsonString(text));
  if (["goal", "savings", "debt"].includes(parsed.kind)) return parsed;

  const items = Array.isArray(parsed.items) ? parsed.items : [];
  return {
    kind: "transaction",
    items: items.map((it) => {
      const txType = ["expense", "income", "set_balance"].includes(it.type) ? it.type : "expense";
      const grp = txType === "expense"
        ? MAIN_GROUPS.includes(it.category)
          ? it.category
          : classifyMainGroupFromText(it.note || rawText)
        : it.category || "Lainnya";
      const sub = txType === "expense" ? inferSubgroupName(it.note || rawText, grp, it.subgroup) : "";
      return {
        type: txType,
        amount: Number(it.amount) || 0,
        category: txType === "set_balance" ? "Posisi Saldo" : grp,
        subgroup: sub,
        account: resolveExistingAccountName(it.account),
        date: toLocalDateStr(new Date()),
        note: it.note || rawText
      };
    })
  };
}

async function generateCoherentTipsWithAi(todayStats, weekStats, periodStats) {
  const prompt = `Buat 3 tips keuangan yang SALING NYAMBUNG dan konsisten satu sama lain dalam bahasa Indonesia non-formal/gaul/sarkas blak-blakan (boleh pakai kata kasar santai seperti njing/anjir/boncos).
Masing-masing maksimal 1-2 kalimat singkat.

Data Hari Ini: pengeluaran Rp${todayStats.totalExp} (${todayStats.countExp}x), per kelompok: ${JSON.stringify(todayStats.byCat)}, frekuensi: ${JSON.stringify(todayStats.countByCat)}.
Data Minggu Ini: pengeluaran Rp${weekStats.totalExp} (${weekStats.countExp}x), per kelompok: ${JSON.stringify(weekStats.byCat)}.
Data Periode Ini: pengeluaran Rp${periodStats.totalExp}, per kelompok: ${JSON.stringify(periodStats.byCat)}, limit kelompok: ${JSON.stringify(settings.budgets)}.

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
// LIMIT PENGELUARAN + SUBKELOMPOK OTOMATIS, GRAFIK & TABEL RIWAYAT
// =========================================================
function renderBudgetAndChart() {
  const periodTx = getActivePeriodTransactions();
  const stats = summarizePeriod(periodTx);

  const budgetListEl = document.getElementById("budgetList");
  budgetListEl.innerHTML = MAIN_GROUPS
    .map((groupName) => {
      const spent = stats.byCat[groupName] || 0;
      const limit = settings.budgets[groupName] || 0;
      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
      const barClass = limit > 0 && spent > limit ? "over" : pct >= 80 ? "warn" : "";
      const subs = Array.isArray(activeSubgroups[groupName]) ? activeSubgroups[groupName] : [];
      const subSummary = subs.length > 0 ? subs.join(" • ") : "Belum ada subkelompok";

      return `
        <div class="budget-item">
          <div class="budget-meta">
            <strong>${escapeHtml(groupName)}</strong>
            <span>${formatRupiah(spent)} / ${formatRupiah(limit)}</span>
          </div>
          <div class="muted tiny-text" style="margin-bottom: 6px;">${escapeHtml(subSummary)}</div>
          <div class="progress-track">
            <div class="progress-fill ${barClass}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  const chartEntries = Object.entries(stats.byCat).filter(([cat, val]) => MAIN_GROUPS.includes(cat) && val > 0);
  const labels = chartEntries.map(([cat]) => cat);
  const values = chartEntries.map(([, val]) => val);
  const ctx = document.getElementById("expenseChart");

  if (expenseChartInstance) {
    expenseChartInstance.destroy();
  }

  const palette = ["#2563eb", "#10b981", "#f59e0b"];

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

function matchWeekFilter(dateStr, weekCode) {
  if (!weekCode || weekCode === "all") return true;
  const parts = String(dateStr || "").split("-");
  const day = Number(parts[2]) || 1;
  if (weekCode === "w1") return day >= 1 && day <= 7;
  if (weekCode === "w2") return day >= 8 && day <= 14;
  if (weekCode === "w3") return day >= 15 && day <= 21;
  if (weekCode === "w4") return day >= 22 && day <= 28;
  if (weekCode === "w5") return day >= 29;
  return true;
}

function renderTransactionTable() {
  const search = document.getElementById("filterSearch").value.toLowerCase();
  const fPeriod = document.getElementById("filterPeriod")?.value || "all";
  const fWeek = document.getElementById("filterWeek")?.value || "all";
  const fType = document.getElementById("filterType").value;
  const fCat = document.getElementById("filterCategory").value;
  const fMonth = document.getElementById("filterMonth").value;

  const filtered = transactions.filter((tx) => {
    const acc = resolveExistingAccountName(tx.account || tx.wallet);
    const toAcc = tx.toAccount || tx.toWallet ? resolveExistingAccountName(tx.toAccount || tx.toWallet) : "";
    const sub = String(tx.subgroup || "").toLowerCase();
    const txPeriod = Number(tx.periodIndex) || 1;

    if (
      search &&
      !tx.note.toLowerCase().includes(search) &&
      !tx.category.toLowerCase().includes(search) &&
      !sub.includes(search) &&
      !acc.toLowerCase().includes(search) &&
      !toAcc.toLowerCase().includes(search)
    ) {
      return false;
    }
    if (fPeriod !== "all" && String(txPeriod) !== String(fPeriod)) return false;
    if (!matchWeekFilter(tx.date, fWeek)) return false;
    if (fType !== "all" && tx.type !== fType) return false;
    if (fCat !== "all" && tx.category !== fCat) return false;
    if (fMonth && !tx.date.startsWith(fMonth)) return false;
    return true;
  });

  const tbody = document.getElementById("txTableBody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="center muted">Belum ada data.</td></tr>`;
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
      const catSubLabel = tx.subgroup ? `${tx.category} • ${tx.subgroup}` : tx.category;

      return `
        <tr>
          <td>${tx.date}</td>
          <td>${escapeHtml(tx.note)}</td>
          <td>${escapeHtml(catSubLabel)}</td>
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
// MODAL PENGATURAN, SUMBER DANA (TAMBAH & HAPUS), BACKUP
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

function renderBudgetSettingsInputs() {
  const container = document.getElementById("budgetSettingsContainer");
  if (!container) return;
  container.innerHTML = MAIN_GROUPS.map((grp) => {
    const val = settings.budgets[grp] || 0;
    return `
      <label>
        ${escapeHtml(grp)}
        <input type="text" inputmode="decimal" data-rupiah-input data-budget-cat="${escapeHtml(grp)}" value="Rp${Number(val).toLocaleString("id-ID")}" />
      </label>
    `;
  }).join("");
  bindRupiahInputs();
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
    alert("Minimal harus ada 1 sumber dana.");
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
  const splitInput = document.getElementById("inputSavingsSplitPercent");
  if (splitInput) {
    splitInput.value = String(normalizeSavingsSplitPercent(settings.savingsSplitPercent));
  }
  renderCustomAccountsList();
  renderBudgetSettingsInputs();
  document.getElementById("settingsModal").classList.remove("hidden");
}

function saveSettingsFromModal() {
  const inputVal = normalizeApiKey(document.getElementById("inputApiKey").value);
  const selectedProvider = document.getElementById("selectAiProvider")?.value || "groq";
  const splitInput = document.getElementById("inputSavingsSplitPercent");

  settings.apiKey = inputVal;
  settings.aiProvider = detectProviderFromKey(inputVal, selectedProvider);
  settings.savingsSplitPercent = normalizeSavingsSplitPercent(
    splitInput ? splitInput.value : settings.savingsSplitPercent
  );
  settings.expenseCategories = [...MAIN_GROUPS];
  aiCooldownUntil = 0;
  modelDiscoveryDone = false;
  activeGroqTextModel = "";
  activeGroqVisionModel = "";
  localStorage.removeItem(KEYS.GROQ_MODEL);
  localStorage.removeItem(KEYS.GROQ_VISION_MODEL);

  document.querySelectorAll("[data-budget-cat]").forEach((input) => {
    const cat = input.getAttribute("data-budget-cat");
    settings.budgets[cat] = parseRupiahInput(input.value) || 0;
  });

  saveJSON(KEYS.SETTINGS, settings);
  updateAiBadge();
  updateCategorySelect(document.getElementById("txType").value);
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
    activeSubgroups,
    periodMeta,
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
      if (parsed.activeSubgroups) {
        activeSubgroups = parsed.activeSubgroups;
        saveJSON(KEYS.SUBGROUPS, activeSubgroups);
      }
      if (parsed.periodMeta) {
        periodMeta = parsed.periodMeta;
        saveJSON(KEYS.PERIOD_META, periodMeta);
      }
      if (parsed.settings) {
        settings = { ...settings, ...parsed.settings };
        settings.apiKey = normalizeApiKey(settings.apiKey);
        settings.aiProvider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
        settings.savingsSplitPercent = normalizeSavingsSplitPercent(settings.savingsSplitPercent);
        settings.expenseCategories = [...MAIN_GROUPS];
        settings.accounts = sanitizeStoredAccounts(settings.accounts);
        saveJSON(KEYS.SETTINGS, settings);
      }
      if (parsed.uiPrefs) {
        uiPrefs = {
          ...uiPrefs,
          ...parsed.uiPrefs,
          savingsAccountDetailOpen: false,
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
      populatePeriodFilter();
      populateFilterCategories();
      populateAccountSelects();
      applyUiVisibility();
      applyAllCollapsibleForms();
      updateAiBadge();
      refreshAll(false);
      alert("Backup berhasil dipulihkan.");
    } catch {
      alert("File backup tidak valid.");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
}

function exportCsvReport() {
  const headers = ["Tanggal", "Periode", "Jenis", "Kelompok", "Subkelompok", "Akun", "Tipe Akun", "Akun Tujuan", "Nominal", "Catatan"];
  const rows = transactions.map((t) => {
    const acc = resolveExistingAccountName(t.account || t.wallet);
    return [
      t.date,
      t.periodIndex || 1,
      t.type,
      `"${t.category.replace(/"/g, '""')}"`,
      `"${(t.subgroup || "").replace(/"/g, '""')}"`,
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
