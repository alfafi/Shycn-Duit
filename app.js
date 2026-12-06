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

const EXPENSE_CATEGORIES = [
  "Makan & Minum",
  "Transportasi",
  "Tagihan & Kos",
  "Belanja Harian",
  "Hiburan & Kopi",
  "Kesehatan",
  "Tabungan",
  "Lainnya"
];

const INCOME_CATEGORIES = [
  "Gaji",
  "Bonus & Lembur",
  "Usaha / Freelance",
  "Transfer Masuk",
  "Tabungan",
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
  accounts: DEFAULT_ACCOUNTS,
  budgets: {
    "Makan & Minum": 1200000,
    "Transportasi": 500000,
    "Tagihan & Kos": 1000000,
    "Belanja Harian": 600000,
    "Hiburan & Kopi": 400000,
    "Kesehatan": 300000,
    "Tabungan": 500000,
    "Lainnya": 300000
  }
});

if (!settings.aiProvider) {
  settings.aiProvider = String(settings.apiKey || "").trim().startsWith("AIza") ? "gemini" : "groq";
}

if (!Array.isArray(settings.accounts) || settings.accounts.length === 0) {
  settings.accounts = [...DEFAULT_ACCOUNTS];
}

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
  today: { fingerprint: "", text: "", source: "Lokal" },
  week: { fingerprint: "", text: "", source: "Lokal" },
  month: { fingerprint: "", text: "", source: "Lokal" }
});

let expenseChartInstance = null;
let aiCooldownUntil = 0;
let activeGeminiModel = localStorage.getItem(KEYS.GEMINI_MODEL) || "";
let modelDiscoveryDone = false;
let activeGroqTextModel = localStorage.getItem(KEYS.GROQ_MODEL) || "";
let activeGroqVisionModel = localStorage.getItem(KEYS.GROQ_VISION_MODEL) || "";

// =========================================================
// UTILITAS LOCALSTORAGE, API KEY & FORMATTER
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

function getAccountType(accountName) {
  const found = settings.accounts.find((a) => a.name.toLowerCase() === String(accountName).toLowerCase());
  if (found) return found.type;
  const low = String(accountName).toLowerCase();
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
        "shopeepay",
        "gopay",
        "dana",
        "ovo",
        "seabank",
        "mandiri",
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
// RENTANG WAKTU
// =========================================================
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

  const startOfThisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const endOfThisMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);

  return {
    today,
    yesterday,
    startOfThisWeek,
    endOfThisWeek,
    startOfLastWeek,
    endOfLastWeek,
    startOfThisMonth,
    endOfThisMonth,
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
  updateCategorySelect("expense");

  const receiptCatEl = document.getElementById("receiptCategory");
  if (receiptCatEl) {
    receiptCatEl.innerHTML = EXPENSE_CATEGORIES.filter((c) => c !== "Tabungan")
      .map((cat) => `<option value="${cat}">${cat}</option>`)
      .join("");
  }

  populateAccountSelects();

  const filterCat = document.getElementById("filterCategory");
  const allCats = [...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, "Posisi Saldo", "Pindah Akun", "Cicilan / Tanggungan"])];
  allCats.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    filterCat.appendChild(opt);
  });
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

  const list = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  catSelect.innerHTML = list.map((cat) => `<option value="${cat}">${cat}</option>`).join("");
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
    const account = document.getElementById("txAccount").value;
    const toAccount = document.getElementById("txToAccount").value;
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
    const account = document.getElementById("savingsAccount").value || "Tunai";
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

  // Limit Pengeluaran Otomatis (Tanpa Tabungan)
  document.getElementById("btnAutoLimit").addEventListener("click", applyAutoBudgetLimits);
  document.getElementById("monthlySalaryInput").addEventListener("change", (e) => {
    settings.monthlySalary = Number(e.target.value) || 0;
    saveJSON(KEYS.SETTINGS, settings);
  });

  // Quick Input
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
        const acc = result.account || detectAccountFromText(cleanedText.toLowerCase());
        applySavingsChange(result.action || "deposit", result.amount, rawText, acc);
        feedbackEl.textContent =
          result.action === "withdraw"
            ? `Tarik tabungan ${formatRupiah(result.amount)} masuk ke ${acc}.`
            : `Nabung ${formatRupiah(result.amount)} dihitung sebagai uang keluar dari ${acc}.`;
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
            if (i.type === "set_balance") return `Saldo ${i.account} diatur ke ${formatRupiah(i.amount)}`;
            return `${i.note} (${i.type === "income" ? "+" : "-"}${formatRupiah(i.amount)} • ${i.account} • ${i.category})`;
          })
          .join(", ");
        feedbackEl.textContent = `Tersimpan: ${summary}`;
      }

      inputEl.value = "";
    } catch {
      const fallback = parseQuickInputLocal(cleanedText, rawText);
      if (fallback.kind === "savings") {
        applySavingsChange(fallback.action || "deposit", fallback.amount, rawText, detectAccountFromText(cleanedText.toLowerCase()));
        feedbackEl.textContent = `Nabung ${formatRupiah(fallback.amount)} dicatat sebagai uang keluar.`;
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

  // Tombol Mata + Nama Bagian (jika Tips Bulan Ini dibuka, perbarui tipsnya)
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
  setEyeButtonState("btnToggleTipsMonth", uiPrefs.tipsThisMonth, "Tips Bulan Ini");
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
  const cats = EXPENSE_CATEGORIES.filter((c) => c !== "Tabungan");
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
  const account = document.getElementById("receiptAccount").value || "Tunai";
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
// SALDO AKUN, TRANSAKSI & TABUNGAN (SINKRON DENGAN RIWAYAT)
// =========================================================
function computeAccountBalances() {
  const balances = {};
  settings.accounts.forEach((a) => {
    balances[a.name] = 0;
  });

  const chronological = [...transactions].reverse();
  chronological.forEach((tx) => {
    const src = tx.account || tx.wallet || "Tunai";
    const dst = tx.toAccount || tx.toWallet || "";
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

function applySavingsChange(action, amount, note, account = "Tunai") {
  const val = Number(amount) || 0;
  if (val <= 0) return;

  const entryId = generateId();
  const dateStr = toLocalDateStr(new Date());

  if (action === "withdraw") {
    savings.balance = Math.max(0, (savings.balance || 0) - val);
    addTransaction({
      type: "income",
      amount: val,
      category: "Tabungan",
      account,
      date: dateStr,
      note: note || `Tarik tabungan ke ${account}`,
      savingsId: entryId,
      savingsAction: "withdraw"
    });
  } else {
    savings.balance = (savings.balance || 0) + val;
    addTransaction({
      type: "expense",
      amount: val,
      category: "Tabungan",
      account,
      date: dateStr,
      note: note || `Nabung (${account})`,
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

function addTransaction(data, shouldRefresh = true) {
  const accName = data.account || data.wallet || "Tunai";
  ensureAccountExists(accName);
  if (data.toAccount || data.toWallet) {
    ensureAccountExists(data.toAccount || data.toWallet);
  }

  const tx = {
    id: generateId(),
    type: data.type || "expense",
    amount: Number(data.amount) || 0,
    category: data.category || "Lainnya",
    account: accName,
    toAccount: data.toAccount || data.toWallet || "",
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

function ensureAccountExists(name) {
  const clean = String(name || "").trim();
  if (!clean) return;
  const exists = settings.accounts.some((a) => a.name.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    settings.accounts.push({ name: clean, type: getAccountType(clean) });
    saveJSON(KEYS.SETTINGS, settings);
    populateAccountSelects();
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
    account: "Tunai",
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
    account: "Tunai",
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
  const monthTx = filterTxByRange(r.startOfThisMonth, r.endOfThisMonth);
  const monthIncome = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const monthExpense = monthTx.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const incomeRef = Number(settings.monthlySalary) > 0 ? Number(settings.monthlySalary) : monthIncome;
  const installments = getActiveMonthlyInstallmentsTotal();

  const netSurplus = Math.max(0, incomeRef - monthExpense - installments);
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
// LIMIT PENGELUARAN OTOMATIS (TANPA MEMASUKKAN TABUNGAN)
// =========================================================
function getLimitWithoutSavingsContext() {
  const r = getDateRanges();
  const monthTx = filterTxByRange(r.startOfThisMonth, r.endOfThisMonth);
  const monthIncome = monthTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const balances = computeAccountBalances();
  const totalBalance = Math.max(0, Object.values(balances).reduce((a, b) => a + b, 0));

  const salaryInput = Number(document.getElementById("monthlySalaryInput")?.value) || settings.monthlySalary || 0;
  const incomeBase = salaryInput > 0 ? salaryInput : monthIncome > 0 ? monthIncome : totalBalance;

  const activeInstallments = getActiveMonthlyInstallmentsTotal();
  const unpaidLumpSum = debts
    .filter((d) => d.status !== "paid" && d.mode === "lump_sum")
    .reduce((s, d) => s + d.remainingAmount, 0);
  const lumpSumReserve = Math.round((unpaidLumpSum * 0.2) / 10000) * 10000;

  const availableForCategories = Math.max(0, incomeBase - activeInstallments - lumpSumReserve);

  return {
    incomeBase,
    activeInstallments,
    lumpSumReserve,
    availableForCategories
  };
}

function computeLocalBudgetsWithoutSavings(ctx) {
  const pool = ctx.availableForCategories;
  const weights = {
    "Makan & Minum": 0.38,
    "Tagihan & Kos": 0.25,
    "Transportasi": 0.14,
    "Belanja Harian": 0.12,
    "Hiburan & Kopi": 0.06,
    "Kesehatan": 0.03,
    "Lainnya": 0.02
  };

  const nextBudgets = { ...settings.budgets, Tabungan: 0 };
  EXPENSE_CATEGORIES.forEach((cat) => {
    if (cat === "Tabungan") {
      nextBudgets[cat] = 0;
      return;
    }
    const raw = pool * (weights[cat] || 0.05);
    nextBudgets[cat] = Math.round(raw / 10000) * 10000;
  });
  return nextBudgets;
}

async function applyAutoBudgetLimits() {
  settings.monthlySalary = Number(document.getElementById("monthlySalaryInput").value) || 0;
  saveJSON(KEYS.SETTINGS, settings);

  const ctx = getLimitWithoutSavingsContext();
  const breakdownEl = document.getElementById("autoLimitBreakdownText");

  if (!ctx.incomeBase || ctx.incomeBase <= 0) {
    breakdownEl.textContent = "Masukkan pendapatan/gaji acuan atau catat pemasukan/saldo terlebih dahulu.";
    return;
  }

  let nextBudgets = computeLocalBudgetsWithoutSavings(ctx);
  let modeLabel = "Rumus Lokal (Tanpa Tabungan)";

  if (canUseAiApi()) {
    try {
      const catsForLimit = EXPENSE_CATEGORIES.filter((c) => c !== "Tabungan");
      const prompt = `Susun batas limit pengeluaran bulanan untuk kategori: ${JSON.stringify(catsForLimit)}.
Acuan dana: Rp${ctx.availableForCategories} (dari pendapatan Rp${ctx.incomeBase} dikurangi cicilan/tanggungan Rp${ctx.activeInstallments + ctx.lumpSumReserve}; jangan masukkan tabungan).
Kembalikan JSON object murni dengan key nama kategori dan value angka kelipatan 10000.`;

      const rawAi = await callAiText(prompt, true);
      const aiObj = JSON.parse(cleanJsonString(rawAi));
      catsForLimit.forEach((cat) => {
        if (typeof aiObj[cat] === "number" && aiObj[cat] >= 0) {
          nextBudgets[cat] = Math.round(aiObj[cat] / 10000) * 10000;
        }
      });
      nextBudgets["Tabungan"] = 0;
      const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
      modeLabel = provider === "groq" ? "AI Groq (Tanpa Tabungan)" : "AI Gemini (Tanpa Tabungan)";
    } catch {
      // Fallback otomatis ke rumus lokal
    }
  }

  settings.budgets = nextBudgets;
  saveJSON(KEYS.SETTINGS, settings);

  breakdownEl.textContent =
    `[${modeLabel}] Acuan ${formatRupiah(ctx.incomeBase)} − Cicilan/Tanggungan ${formatRupiah(ctx.activeInstallments + ctx.lumpSumReserve)} = Total Limit Pengeluaran ${formatRupiah(ctx.availableForCategories)} (tabungan tidak dihitung).`;

  renderBudgetAndChart();
  updateSmartTips(false);
}

// =========================================================
// RINGKASAN, EVALUASI & TIPS (HEMAT KUOTA: HANYA YANG TERLIHAT)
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
    const hasTx = transactions.some((t) => (t.account || t.wallet) === name || (t.toAccount || t.toWallet) === name);
    return bal !== 0 || hasTx || name === "Tunai";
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
  const thisMonthTx = filterTxByRange(ranges.startOfThisMonth, ranges.endOfThisMonth);
  const income = thisMonthTx.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = thisMonthTx.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const unpaidDebt = debts
    .filter((d) => d.status !== "paid" && d.mode !== "receivable")
    .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);

  document.getElementById("monthIncome").textContent = formatRupiah(income);
  document.getElementById("monthExpense").textContent = formatRupiah(expense);
  const homeDebtEl = document.getElementById("homeUnpaidDebt");
  if (homeDebtEl) homeDebtEl.textContent = formatRupiah(unpaidDebt);
}

function summarizePeriod(txList) {
  const expenses = txList.filter((t) => t.type === "expense");
  const incomes = txList.filter((t) => t.type === "income");
  const totalExp = expenses.reduce((s, t) => s + t.amount, 0);
  const totalInc = incomes.reduce((s, t) => s + t.amount, 0);

  const byCat = {};
  expenses.forEach((t) => {
    byCat[t.category] = (byCat[t.category] || 0) + t.amount;
  });

  const sortedCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const topCat = sortedCats[0] || null;

  return { totalExp, totalInc, countExp: expenses.length, topCat, byCat };
}

function buildEvaluationText(label, stats) {
  if (stats.countExp === 0 && stats.totalInc === 0) {
    return `Belum ada catatan pengeluaran/pemasukan pada ${label.toLowerCase()}.`;
  }
  if (stats.countExp === 0 && stats.totalInc > 0) {
    return `Tidak ada pengeluaran tercatat (${formatRupiah(0)}), dengan pemasukan sebesar ${formatRupiah(stats.totalInc)}.`;
  }
  const topPart = stats.topCat
    ? ` Pos terbesar ada di ${stats.topCat[0]} (${formatRupiah(stats.topCat[1])}).`
    : "";
  const incPart = stats.totalInc > 0 ? ` Pemasukan tercatat ${formatRupiah(stats.totalInc)}.` : "";
  return `Total pengeluaran ${formatRupiah(stats.totalExp)} dari ${stats.countExp} transaksi.${topPart}${incPart}`;
}

function renderEvaluations() {
  const r = getDateRanges();
  document.getElementById("dateEvalYesterday").textContent = toLocalDateStr(r.yesterday);
  document.getElementById("textEvalYesterday").textContent = buildEvaluationText(
    "Hari Kemarin",
    summarizePeriod(filterTxByRange(r.yesterday, r.yesterday))
  );

  document.getElementById("dateEvalLastWeek").textContent =
    `${toLocalDateStr(r.startOfLastWeek)} s.d. ${toLocalDateStr(r.endOfLastWeek)}`;
  document.getElementById("textEvalLastWeek").textContent = buildEvaluationText(
    "Minggu Kemarin",
    summarizePeriod(filterTxByRange(r.startOfLastWeek, r.endOfLastWeek))
  );

  document.getElementById("dateEvalLastMonth").textContent =
    `${toLocalDateStr(r.startOfLastMonth)} s.d. ${toLocalDateStr(r.endOfLastMonth)}`;
  document.getElementById("textEvalLastMonth").textContent = buildEvaluationText(
    "Bulan Kemarin",
    summarizePeriod(filterTxByRange(r.startOfLastMonth, r.endOfLastMonth))
  );
}

function computePeriodFingerprint(periodKey, stats, extraContext) {
  const bucket50k = Math.floor(stats.totalExp / 50000);
  const topCatName = stats.topCat ? stats.topCat[0] : "none";
  return `${periodKey}|${extraContext}|top:${topCatName}|b50:${bucket50k}`;
}

async function updateSmartTips(forceRefresh = false) {
  const r = getDateRanges();
  const todayStr = toLocalDateStr(r.today);
  const weekStr = toLocalDateStr(r.startOfThisWeek);
  const monthStr = `${r.today.getFullYear()}-${String(r.today.getMonth() + 1).padStart(2, "0")}`;

  const todayStats = summarizePeriod(filterTxByRange(r.today, r.today));
  const weekStats = summarizePeriod(filterTxByRange(r.startOfThisWeek, r.endOfThisWeek));
  const monthStats = summarizePeriod(filterTxByRange(r.startOfThisMonth, r.endOfThisMonth));

  const budgetAlerts = [];
  Object.entries(monthStats.byCat).forEach(([cat, spent]) => {
    const limit = settings.budgets[cat] || 0;
    if (limit > 0) {
      const ratio = spent / limit;
      if (ratio >= 1) budgetAlerts.push(`${cat}:OVER`);
      else if (ratio >= 0.8) budgetAlerts.push(`${cat}:WARN`);
    }
  });
  const alertSig = budgetAlerts.sort().join(",") || "OK";

  const configs = [
    {
      slot: "today",
      label: "Hari Ini",
      visible: true,
      fp: computePeriodFingerprint(todayStr, todayStats, alertSig),
      stats: todayStats,
      textEl: document.getElementById("textTipsToday"),
      metaEl: document.getElementById("metaTipsToday")
    },
    {
      slot: "week",
      label: "Minggu Ini",
      visible: true,
      fp: computePeriodFingerprint(weekStr, weekStats, alertSig),
      stats: weekStats,
      textEl: document.getElementById("textTipsThisWeek"),
      metaEl: document.getElementById("metaTipsThisWeek")
    },
    {
      slot: "month",
      label: "Bulan Ini",
      visible: Boolean(uiPrefs.tipsThisMonth),
      fp: computePeriodFingerprint(monthStr, monthStats, alertSig),
      stats: monthStats,
      textEl: document.getElementById("textTipsThisMonth"),
      metaEl: document.getElementById("metaTipsThisMonth")
    }
  ];

  const provider = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  const aiLabel = provider === "groq" ? "AI Groq" : "AI Gemini";

  for (const cfg of configs) {
    if (!cfg.visible) continue;

    const cached = tipsCache[cfg.slot];
    const shouldRegenerate = forceRefresh || !cached.text || cached.fingerprint !== cfg.fp;

    if (!shouldRegenerate) {
      cfg.textEl.textContent = cached.text;
      cfg.metaEl.textContent = `${cached.source} • Stabil`;
      continue;
    }

    let tipText = "";
    let sourceLabel = "Lokal";

    if (canUseAiApi()) {
      try {
        tipText = await generateTipWithAi(cfg.label, cfg.stats, monthStats);
        sourceLabel = aiLabel;
      } catch {
        tipText = generateTipLocal(cfg.label, cfg.stats, monthStats);
      }
    } else {
      tipText = generateTipLocal(cfg.label, cfg.stats, monthStats);
    }

    tipsCache[cfg.slot] = {
      fingerprint: cfg.fp,
      text: tipText,
      source: sourceLabel
    };

    cfg.textEl.textContent = tipText;
    cfg.metaEl.textContent = `${sourceLabel} • Diperbarui`;
  }

  saveJSON(KEYS.TIPS_CACHE, tipsCache);
}

function generateTipLocal(periodLabel, stats, monthStats) {
  for (const [cat, spent] of Object.entries(monthStats.byCat)) {
    const limit = settings.budgets[cat] || 0;
    if (limit > 0 && spent >= limit) {
      return `Anggaran bulanan "${cat}" sudah melewati batas (${formatRupiah(spent)} / ${formatRupiah(limit)}). Tahan transaksi non-darurat di pos ini.`;
    }
    if (limit > 0 && spent >= limit * 0.8) {
      return `Pos "${cat}" sudah memakai ${Math.round((spent / limit) * 100)}% anggaran bulan ini. Batasi frekuensi belanja di pos ini.`;
    }
  }

  if (stats.countExp === 0) {
    return `${periodLabel} belum ada pengeluaran tercatat. Pertahankan hari hemat untuk menjaga sisa kas.`;
  }

  if (stats.topCat) {
    const [topName, topVal] = stats.topCat;
    const share = Math.round((topVal / stats.totalExp) * 100);
    return `Pengeluaran ${periodLabel.toLowerCase()} paling banyak di "${topName}" (${share}% atau ${formatRupiah(topVal)}). Mengurangi 1–2 transaksi kecil di pos ini bisa menghemat kas Anda.`;
  }

  return `Catat setiap pengeluaran kecil pada ${periodLabel.toLowerCase()} agar kebocoran halus mudah terdeteksi.`;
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
  for (const acc of settings.accounts) {
    const escaped = acc.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`).test(lowerText)) return acc.name;
  }
  return "Tunai";
}

function parseQuickInputLocal(cleanedText, rawText) {
  const lower = cleanedText.toLowerCase();
  const months = extractMonthsDuration(lower);
  const account = detectAccountFromText(lower);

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

  let category = "Lainnya";
  if (type === "income") {
    if (lower.includes("gaji")) category = "Gaji";
    else if (lower.includes("bonus") || lower.includes("lembur")) category = "Bonus & Lembur";
    else if (lower.includes("freelance") || lower.includes("jual")) category = "Usaha / Freelance";
    else category = "Transfer Masuk";
  } else {
    if (/(rawon|makan|nasi|mie|ayam|bakso|soto|sarapan|minum|es teh|warteg)/.test(lower)) category = "Makan & Minum";
    else if (/(kopi|cafe|kafe|nonton|bioskop|game|jajan)/.test(lower)) category = "Hiburan & Kopi";
    else if (/(bensin|pertalite|pertamax|parkir|gojek|grab|bus|kereta|tol|ojol)/.test(lower)) category = "Transportasi";
    else if (/(kos|listrik|token|air|wifi|kuota|pulsa|internet)/.test(lower)) category = "Tagihan & Kos";
    else if (/(sabun|galon|beras|indomaret|alfamart|belanja)/.test(lower)) category = "Belanja Harian";
    else if (/(obat|dokter|apotek|vitamin|klinik)/.test(lower)) category = "Kesehatan";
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
      temperature: 0.2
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
  const accList = settings.accounts.map((a) => `${a.name} (${a.type})`);
  const prompt = `Parser keuangan bahasa Indonesia.
Teks: "${rawText}" (koreksi: "${cleanedText}")
Kategori pengeluaran: ${JSON.stringify(EXPENSE_CATEGORIES)}
Kategori pemasukan: ${JSON.stringify(INCOME_CATEGORIES)}
Akun: ${JSON.stringify(accList)}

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
      category: it.type === "set_balance" ? "Posisi Saldo" : it.category || "Lainnya",
      account: it.account || "Tunai",
      date: toLocalDateStr(new Date()),
      note: it.note || rawText
    }))
  };
}

async function generateTipWithAi(periodLabel, stats, monthStats) {
  const prompt = `Berikan 1 saran keuangan singkat (maksimal 2 kalimat) dalam bahasa Indonesia untuk "${periodLabel}".
Pengeluaran ${periodLabel}: Rp${stats.totalExp} (${stats.countExp} tx), Kategori: ${JSON.stringify(stats.byCat)}.
Bulan ini: ${JSON.stringify(monthStats.byCat)}, Limit: ${JSON.stringify(settings.budgets)}.`;

  const text = await callAiText(prompt, false);
  return text.trim();
}

// =========================================================
// ANGGARAN, GRAFIK & TABEL RIWAYAT
// =========================================================
function renderBudgetAndChart() {
  const r = getDateRanges();
  const monthTx = filterTxByRange(r.startOfThisMonth, r.endOfThisMonth);
  const stats = summarizePeriod(monthTx);

  const budgetListEl = document.getElementById("budgetList");
  budgetListEl.innerHTML = EXPENSE_CATEGORIES.map((cat) => {
    const spent = stats.byCat[cat] || 0;
    const limit = settings.budgets[cat] || 0;
    const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
    const barClass = limit > 0 && spent > limit ? "over" : pct >= 80 ? "warn" : "";

    return `
      <div class="budget-item">
        <div class="budget-meta">
          <strong>${cat}</strong>
          <span>${formatRupiah(spent)} / ${formatRupiah(limit)}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${barClass}" style="width: ${pct}%"></div>
        </div>
      </div>
    `;
  }).join("");

  const labels = Object.keys(stats.byCat);
  const values = Object.values(stats.byCat);
  const ctx = document.getElementById("expenseChart");

  if (expenseChartInstance) {
    expenseChartInstance.destroy();
  }

  if (typeof Chart !== "undefined") {
    expenseChartInstance = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: labels.length ? labels : ["Belum ada pengeluaran"],
        datasets: [
          {
            data: values.length ? values : [1],
            backgroundColor: labels.length
              ? ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#0284c7", "#64748b"]
              : ["#e2e8f0"]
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
    const acc = tx.account || tx.wallet || "";
    const toAcc = tx.toAccount || tx.toWallet || "";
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
      const src = tx.account || tx.wallet || "Tunai";
      const dst = tx.toAccount || tx.toWallet || "";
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
// MODAL PENGATURAN, AKUN, BACKUP & EXPORT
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

function renderCustomAccountsList() {
  const listEl = document.getElementById("customAccountsList");
  listEl.innerHTML = settings.accounts
    .map((a) => `<span class="btn-chip">${escapeHtml(a.name)} • ${escapeHtml(a.type)}</span>`)
    .join("");
}

function addCustomAccount() {
  const nameInput = document.getElementById("newAccountName");
  const typeSelect = document.getElementById("newAccountType");
  const name = nameInput.value.trim();
  const type = typeSelect.value;

  if (!name) return;
  const exists = settings.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase());
  if (!exists) {
    settings.accounts.push({ name, type });
    saveJSON(KEYS.SETTINGS, settings);
    populateAccountSelects();
    renderCustomAccountsList();
    renderSummaryCards();
  }
  nameInput.value = "";
}

function openSettingsModal() {
  const providerEl = document.getElementById("selectAiProvider");
  if (providerEl) {
    providerEl.value = detectProviderFromKey(settings.apiKey, settings.aiProvider);
  }
  document.getElementById("inputApiKey").value = normalizeApiKey(settings.apiKey);
  renderCustomAccountsList();

  const container = document.getElementById("budgetSettingsContainer");
  container.innerHTML = EXPENSE_CATEGORIES.map(
    (cat) => `
      <label>
        ${cat}
        <input type="number" min="0" step="10000" data-budget-cat="${cat}" value="${settings.budgets[cat] || 0}" />
      </label>
    `
  ).join("");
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
        if (!Array.isArray(settings.accounts) || settings.accounts.length === 0) {
          settings.accounts = [...DEFAULT_ACCOUNTS];
        }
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
    const acc = t.account || t.wallet || "Tunai";
    return [
      t.date,
      t.type,
      `"${t.category.replace(/"/g, '""')}"`,
      `"${acc.replace(/"/g, '""')}"`,
      getAccountType(acc),
      `"${(t.toAccount || t.toWallet || "").replace(/"/g, '""')}"`,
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
