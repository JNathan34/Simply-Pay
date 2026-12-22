(function () {
  "use strict";

  const STORAGE_KEY = "hoursLogApp.v1";
  const OLD_STORAGE_KEY = "simpleInvoiceApp.v1";
  const PRODUCT_MODE_KEY = "simplyPay.activeProduct";
  const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
  const GOOGLE_SAVE_FILE_NAME = "hours-log-save.json";
  const DEFAULT_GOOGLE_CLIENT_ID = "664652124946-e7abvmled21k144u686pfbie60pu5giu.apps.googleusercontent.com";
  const DEFAULT_COMPANY = "General";
  const COMPANY_COLORS = [
    { name: "Teal", value: "#16756b" },
    { name: "Indigo", value: "#4f46e5" },
    { name: "Amber", value: "#d97706" },
    { name: "Rose", value: "#be123c" },
    { name: "Blue", value: "#2563eb" },
    { name: "Green", value: "#16a34a" },
    { name: "Purple", value: "#9333ea" },
    { name: "Red", value: "#dc2626" },
    { name: "Cyan", value: "#0891b2" },
    { name: "Gold", value: "#ca8a04" },
  ];

  const toIsoDate = (date) => {
    const localDate = new Date(date);
    localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
    return localDate.toISOString().slice(0, 10);
  };

  const todayIso = () => toIsoDate(new Date());

  const defaultState = {
    entries: [],
    invoices: [],
    plexPayments: [],
    moneyOwed: [],
    invoiceDraft: {
      invoiceDate: todayIso(),
      billNote: "Thank you for your business",
      company: DEFAULT_COMPANY,
    },
    settings: {
      businessName: "",
      yourName: "",
      businessContact: "",
      bankName: "",
      accountNumber: "",
      sortCode: "",
      currency: "GBP",
      moneyOwedCurrency: "GBP",
      defaultRate: "",
      dailyRate: "",
      defaultWork: "Manual Labour",
      companies: [DEFAULT_COMPANY],
      companyColors: {},
      defaultCompany: DEFAULT_COMPANY,
      nextInvoiceNumber: "1",
      googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
      darkMode: false,
    },
    account: null,
    updatedAt: "",
  };

  let state = loadState();
  let toastTimer = null;
  let actionPending = false;
  let googleRenderTimer = null;
  let lastRenderedGoogleClientId = "";
  let lastGoogleButtonWidth = 0;
  let googleTokenClient = null;
  let lastTokenClientId = "";
  let googleIdCredential = "";
  let googleAccessToken = "";
  let googleDriveFileId = "";
  let googleTokenRequest = null;
  let cloudSyncTimer = null;
  let cloudSyncing = false;
  let cloudSyncPending = false;
  let cloudReconnectPromise = null;
  let accountSyncing = false;
  let accountSyncPending = false;
  let accountSyncReady = null;
  let dotsRequest = null;
  let dotsSyncPaused = false;
  let dotsBusy = false;
  let applyingCloudState = false;
  let lastGoogleSyncAt = "";
  let arrivalGoogleRefreshRequested = false;
  let calendarMonthDate = startOfMonthDate(todayIso());
  let selectedCalendarDate = todayIso();
  let activeProduct = ["plexpoint", "money-owed"].includes(localStorage.getItem(PRODUCT_MODE_KEY)) ? localStorage.getItem(PRODUCT_MODE_KEY) : "simply-pay";
  let selectedOwedId = null;
  let editingOwedPaymentId = null;
  let editingOwedItemId = null;
  const PLEXPOINT_API = "https://plexpoint.uk/api/portal/admin/";
  const PLEXPOINT_PLEX_API = "https://plexpoint.uk/api/portal/plex/";
  const PLEX_MANAGER_SESSION_KEY = "plexpoint_manager_session";
  const plexManager = { users: [], selectedId: null, detail: null, loaded: false, editingPaymentId: null };
  const plexImport = { busy: false, users: [] };
  let plexManagerLoadVersion = 0;
  let plexDemoStatus = { total: 0, enabled: 0, active: false };
  let plexSort = { column: null, direction: "asc" };

  const els = {
    entryForm: document.querySelector("#entryForm"),
    invoiceForm: document.querySelector("#invoiceForm"),
    settingsForm: document.querySelector("#settingsForm"),
    entryFormTitle: document.querySelector("#entryFormTitle"),
    entryId: document.querySelector("#entryId"),
    workDate: document.querySelector("#workDate"),
    entryCompany: document.querySelector("#entryCompany"),
    workDescription: document.querySelector("#workDescription"),
    chargeType: document.querySelector("#chargeType"),
    hoursWorkedLabel: document.querySelector("#hoursWorkedLabel"),
    hoursWorked: document.querySelector("#hoursWorked"),
    fixedAmountLabel: document.querySelector("#fixedAmountLabel"),
    fixedAmount: document.querySelector("#fixedAmount"),
    saveEntry: document.querySelector("#saveEntry"),
    cancelEdit: document.querySelector("#cancelEdit"),
    logList: document.querySelector("#logList"),
    emptyLog: document.querySelector("#emptyLog"),
    logCount: document.querySelector("#logCount"),
    clearLog: document.querySelector("#clearLog"),
    invoiceCompany: document.querySelector("#invoiceCompany"),
    invoiceDate: document.querySelector("#invoiceDate"),
    invoiceNumber: document.querySelector("#invoiceNumber"),
    billNote: document.querySelector("#billNote"),
    createInvoice: document.querySelector("#createInvoice"),
    invoiceHelp: document.querySelector("#invoiceHelp"),
    historyList: document.querySelector("#historyList"),
    emptyHistory: document.querySelector("#emptyHistory"),
    historyCount: document.querySelector("#historyCount"),
    summaryHours: document.querySelector("#summaryHours"),
    summaryRate: document.querySelector("#summaryRate"),
    summaryTotal: document.querySelector("#summaryTotal"),
    summaryInvoices: document.querySelector("#summaryInvoices"),
    calendarSummary: document.querySelector("#calendarSummary"),
    calendarMonthTitle: document.querySelector("#calendarMonthTitle"),
    calendarLegend: document.querySelector("#calendarLegend"),
    workCalendar: document.querySelector("#workCalendar"),
    calendarDayDetails: document.querySelector("#calendarDayDetails"),
    calendarPrev: document.querySelector("#calendarPrev"),
    calendarToday: document.querySelector("#calendarToday"),
    calendarNext: document.querySelector("#calendarNext"),
    workspace: document.querySelector("#workspace"),
    billingContent: document.querySelector("#billingContent"),
    plexpointContent: document.querySelector("#plexpointContent"),
    moneyOwedContent: document.querySelector("#moneyOwedContent"),
    moneyOwedForm: document.querySelector("#moneyOwedForm"),
    owedPerson: document.querySelector("#owedPerson"),
    owedPeopleOptions: document.querySelector("#owedPeopleOptions"),
    owedAmount: document.querySelector("#owedAmount"),
    owedReason: document.querySelector("#owedReason"),
    owedItemDate: document.querySelector("#owedItemDate"),
    owedTotal: document.querySelector("#owedTotal"),
    owedPeople: document.querySelector("#owedPeople"),
    moneyOwedList: document.querySelector("#moneyOwedList"),
    moneyOwedEmpty: document.querySelector("#moneyOwedEmpty"),
    owedDetailPerson: document.querySelector("#owedDetailPerson"),
    owedCreatedDateForm: document.querySelector("#owedCreatedDateForm"),
    owedCreatedDate: document.querySelector("#owedCreatedDate"),
    moneyPaymentForm: document.querySelector("#moneyPaymentForm"),
    owedPaymentSubmitText: document.querySelector("#owedPaymentSubmitText"),
    owedPaymentItem: document.querySelector("#owedPaymentItem"),
    owedPaymentAmount: document.querySelector("#owedPaymentAmount"),
    owedPaymentDate: document.querySelector("#owedPaymentDate"),
    owedItemBreakdown: document.querySelector("#owedItemBreakdown"),
    owedPaymentHistory: document.querySelector("#owedPaymentHistory"),
    deleteOwedDebt: document.querySelector("#deleteOwedDebt"),
    productSwitcher: document.querySelector("#productSwitcher"),
    productMenu: document.querySelector("#productMenu"),
    brandMark: document.querySelector("#brandMark"),
    productTitle: document.querySelector("#productTitle"),
    productEyebrow: document.querySelector("#productEyebrow"),
    openSettings: document.querySelector("#openSettings"),
    closeSettings: document.querySelector("#closeSettings"),
    settingsDone: document.querySelector("#settingsDone"),
    settingsOverlay: document.querySelector("#settingsOverlay"),
    settingsEyebrow: document.querySelector("#settingsEyebrow"),
    settingsNav: document.querySelector("#settingsNav"),
    settingsContent: document.querySelector("#settingsContent"),
    settingsToast: document.querySelector("#settingsToast"),
    actionDialog: document.querySelector("#actionDialog"),
    actionTitle: document.querySelector("#actionTitle"),
    actionMessage: document.querySelector("#actionMessage"),
    actionField: document.querySelector("#actionField"),
    actionValue: document.querySelector("#actionValue"),
    actionAccept: document.querySelector("#actionAccept"),
    plexpointSettings: document.querySelector("#plexpointSettings"),
    plexManagedSearch: document.querySelector("#plexManagedSearch"),
    plexManageStatus: document.querySelector("#plexManageStatus"),
    plexDemoStatus: document.querySelector("#plexDemoStatus"),
    plexDemoOption: document.querySelector("#plexDemoOption"),
    settingsPlexLogin: document.querySelector("#settingsPlexLogin"),
    settingsPlexRetry: document.querySelector("#settingsPlexRetry"),
    settingsPlexStatus: document.querySelector("#settingsPlexStatus"),
    plexImportLoad: document.querySelector("#plexImportLoad"),
    plexImportStatus: document.querySelector("#plexImportStatus"),
    plexImportList: document.querySelector("#plexImportList"),
    plexImportFooter: document.querySelector("#plexImportFooter"),
    plexImportAll: document.querySelector("#plexImportAll"),
    plexImportSave: document.querySelector("#plexImportSave"),
    plexUsersLoad: document.querySelector("#plexUsersLoad"),
    plexDemoUsers: document.querySelector("#plexDemoUsers"),
    plexDemoToggle: document.querySelector("#plexDemoToggle"),
    plexManagedUsers: document.querySelector("#plexManagedUsers"),
    accountName: document.querySelector("#accountName"),
    accountEmail: document.querySelector("#accountEmail"),
    accountAvatar: document.querySelector("#accountAvatar"),
    googleButton: document.querySelector("#googleButton"),
    googleAccountSection: document.querySelector("#googleAccountSection"),
    googleStatus: document.querySelector("#googleStatus"),
    signOutGoogle: document.querySelector("#signOutGoogle"),
    syncNowGoogle: document.querySelector("#syncNowGoogle"),
    businessName: document.querySelector("#businessName"),
    yourName: document.querySelector("#yourName"),
    businessContact: document.querySelector("#businessContact"),
    bankName: document.querySelector("#bankName"),
    accountNumber: document.querySelector("#accountNumber"),
    sortCode: document.querySelector("#sortCode"),
    currency: document.querySelector("#currency"),
    moneyOwedCurrency: document.querySelector("#moneyOwedCurrency"),
    currencySymbols: document.querySelectorAll("[data-currency-symbol]"),
    defaultRate: document.querySelector("#defaultRate"),
    dailyRate: document.querySelector("#dailyRate"),
    defaultWork: document.querySelector("#defaultWork"),
    newCompanyName: document.querySelector("#newCompanyName"),
    addCompany: document.querySelector("#addCompany"),
    companiesList: document.querySelector("#companiesList"),
    nextInvoiceNumber: document.querySelector("#nextInvoiceNumber"),
    darkMode: document.querySelector("#darkMode"),
    plexpointNotice: document.querySelector("#plexpointNotice"),
    plexOpening: document.querySelector("#plexOpening"),
    plexRetry: document.querySelector("#plexRetry"),
    plexSigninPanel: document.querySelector("#plexSigninPanel"),
    plexSigninButton: document.querySelector("#plexSigninButton"),
    plexLiveContent: document.querySelector("#plexLiveContent"),
    plexMonthlyRevenue: document.querySelector("#plexMonthlyRevenue"),
    plexActiveCustomers: document.querySelector("#plexActiveCustomers"),
    plexDueSoonTotal: document.querySelector("#plexDueSoonTotal"),
    plexOverdueTotal: document.querySelector("#plexOverdueTotal"),
    plexSearch: document.querySelector("#plexSearch"),
    plexPaymentTable: document.querySelector("#plexPaymentTable"),
    plexUserRows: document.querySelector("#plexUserRows"),
    plexEmptyUsers: document.querySelector("#plexEmptyUsers"),
    newShift: document.querySelector("#newShift"),
    shiftDialog: document.querySelector("#shiftDialog"),
    editRate: document.querySelector("#editRate"),
    deleteShift: document.querySelector("#deleteShift"),
    newInvoice: document.querySelector("#newInvoice"),
    invoiceDialog: document.querySelector("#invoiceDialog"),
    cancelInvoice: document.querySelector("#cancelInvoice"),
    invoiceFilter: document.querySelector("#invoiceFilter"),
    invoiceRate: document.querySelector("#invoiceRate"),
    invoiceTotal: document.querySelector("#invoiceTotal"),
    logSelectedDate: document.querySelector("#logSelectedDate"),
    memberFilter: document.querySelector("#memberFilter"),
    memberCount: document.querySelector("#memberCount"),
    closeMember: document.querySelector("#closeMember"),
    resetMembers: document.querySelector("#resetMembers"),
    refreshMembers: document.querySelector("#refreshMembers"),
    plexMonthsLabel: document.querySelector("#plexMonthsLabel"),
    plexDetail: document.querySelector("#plexDetail"),
    plexCustomerName: document.querySelector("#plexCustomerName"),
    plexCustomerEmail: document.querySelector("#plexCustomerEmail"),
    plexCustomerStatus: document.querySelector("#plexCustomerStatus"),
    plexArrears: document.querySelector("#plexArrears"),
    plexTierPicker: document.querySelector("#plexTierPicker"),
    plexAccessPicker: document.querySelector("#plexAccessPicker"),
    plexPlanForm: document.querySelector("#plexPlanForm"),
    plexTier: document.querySelector("#plexTier"),
    plexAccess: document.querySelector("#plexAccess"),
    plexStartsOn: document.querySelector("#plexStartsOn"),
    plexNextDueOn: document.querySelector("#plexNextDueOn"),
    plexPaymentForm: document.querySelector("#plexPaymentForm"),
    plexPaymentFormTitle: document.querySelector("#plexPaymentFormTitle"),
    plexPaymentSubmitText: document.querySelector("#plexPaymentSubmitText"),
    plexCancelPaymentEdit: document.querySelector("#plexCancelPaymentEdit"),
    plexAmount: document.querySelector("#plexAmount"),
    plexMonths: document.querySelector("#plexMonths"),
    plexMethodPicker: document.querySelector("#plexMethodPicker"),
    plexMethod: document.querySelector("#plexMethod"),
    plexReceivedOn: document.querySelector("#plexReceivedOn"),
    plexReference: document.querySelector("#plexReference"),
    plexPaymentHistory: document.querySelector("#plexPaymentHistory"),
    toast: document.querySelector("#toast"),
  };

  function loadState() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (stored && typeof stored === "object") {
        // First visits saved the old defaults without a modification timestamp.
        const settings = stored.settings;
        if (stored.updatedAt === "" && !stored.account && !localStorage.getItem(OLD_STORAGE_KEY)
          && [stored.entries, stored.invoices, stored.plexPayments, stored.moneyOwed].every((items) => Array.isArray(items) && !items.length)
          && settings?.businessName && settings.yourName && settings.yourName === settings.bankName
          && settings.accountNumber && settings.sortCode && settings.nextInvoiceNumber === "14") {
          return structuredClone(defaultState);
        }
        return normalizeState(stored);
      }
    } catch (error) {
      // Fall through to migration/default.
    }

    try {
      const old = JSON.parse(localStorage.getItem(OLD_STORAGE_KEY));
      if (old && typeof old === "object") {
        return migrateOldState(old);
      }
    } catch (error) {
      // Fall through to default.
    }

    return structuredClone(defaultState);
  }

  function normalizeState(stored) {
    const settings = normalizeSettings(stored.settings || {});
    const entries = Array.isArray(stored.entries) ? stored.entries.map((entry) => normalizeEntry(entry, settings)) : [];
    const invoices = Array.isArray(stored.invoices) ? stored.invoices.map((invoice) => normalizeInvoice(invoice, settings)) : [];
    const plexPayments = Array.isArray(stored.plexPayments)
      ? stored.plexPayments.map(normalizePlexPayment).filter(Boolean)
      : Array.isArray(stored.plexSubscriptions)
        ? stored.plexSubscriptions.map(subscriptionToPayment).filter(Boolean)
      : [];
    const moneyOwed = Array.isArray(stored.moneyOwed) ? stored.moneyOwed.map(normalizeMoneyOwed).filter(Boolean) : [];
    const invoiceDraft = { ...defaultState.invoiceDraft, ...(stored.invoiceDraft || {}) };
    invoiceDraft.company = companyChoice(invoiceDraft.company || settings.defaultCompany, invoiceCompanyOptionsFromEntries(entries, settings));

    return {
      ...structuredClone(defaultState),
      ...stored,
      entries,
      invoices,
      plexPayments,
      moneyOwed,
      invoiceDraft,
      settings,
      account: stored.account || null,
      updatedAt: stored.updatedAt || "",
    };
  }

  function normalizeEntry(entry, settings = defaultState.settings) {
    const source = entry && typeof entry === "object" ? entry : {};
    const fixedAmount = roundMoney(source.fixedAmount ?? source.amount);
    const chargeType = source.chargeType === "fixed" || (fixedAmount > 0 && asNumber(source.hours) <= 0) ? "fixed" : "hours";

    return {
      ...source,
      company: companyFromList(source.company || source.companyName || settings.defaultCompany, settings.companies),
      chargeType,
      hours: chargeType === "fixed" ? 0 : asNumber(source.hours),
      fixedAmount: chargeType === "fixed" ? fixedAmount : 0,
    };
  }

  function normalizeInvoice(invoice, settings = defaultState.settings) {
    const source = invoice && typeof invoice === "object" ? invoice : {};
    const paidAt = source.paidAt ? String(source.paidAt).slice(0, 10) : "";
    const entries = Array.isArray(source.entries) ? source.entries.map((entry) => normalizeEntry(entry, settings)) : [];
    return {
      ...source,
      entries,
      company: normalizeCompanyName(source.company) || invoiceCompanyNameFromEntries(entries, settings),
      status: source.status || (paidAt ? "paid" : "unpaid"),
      paidAt,
    };
  }

  function normalizePlexPayment(payment) {
    const source = payment && typeof payment === "object" ? payment : {};
    const user = String(source.user || "").trim();
    const plan = String(source.plan || "").trim();
    const amount = roundMoney(source.amount);
    if (!user || !plan || amount <= 0) return null;
    return {
      id: String(source.id || uid()),
      user,
      plan,
      amount,
      status: source.status === "paid" ? "paid" : "due",
      dueDate: String(source.dueDate || "").slice(0, 10),
    };
  }

  function normalizeMoneyOwed(item) {
    const source = item && typeof item === "object" ? item : {};
    const person = String(source.person || "").trim();
    const amount = roundMoney(source.amount);
    const fallbackReason = String(source.reason || "").trim().slice(0, 160);
    const sourceItems = Array.isArray(source.items) && source.items.length
      ? source.items
      : [{ id: source.id, amount, reason: fallbackReason, createdDate: source.createdDate }];
    const items = sourceItems.map((entry) => ({
      id: String(entry?.id || uid()),
      amount: roundMoney(entry?.amount),
      reason: String(entry?.reason || "").trim().slice(0, 160),
      ...owedItemDateFields(entry),
      ...(entry?.split?.id ? { split: entry.split } : {}),
    })).filter((entry) => entry.amount > 0);
    if (!person || !items.length || amount <= 0) return null;
    const payments = Array.isArray(source.payments) ? source.payments.map((payment) => ({
      id: String(payment?.id || uid()), amount: roundMoney(payment?.amount), date: String(payment?.date || "").slice(0, 10),
      itemId: String(payment?.itemId || ""),
      ...(payment?.transactionId ? { transactionId: String(payment.transactionId) } : {}),
    })).filter((payment) => payment.amount > 0) : [];
    const remainingByItem = new Map(items.map((entry) => [entry.id, entry.amount]));
    payments.forEach((payment) => {
      if (!remainingByItem.has(payment.itemId)) {
        payment.itemId = items.find((entry) => (remainingByItem.get(entry.id) || 0) > 0)?.id || items[0].id;
      }
      remainingByItem.set(payment.itemId, roundMoney((remainingByItem.get(payment.itemId) || 0) - payment.amount));
    });
    return {
      id: String(source.id || uid()), person,
      amount: roundMoney(items.reduce((total, entry) => total + entry.amount, 0)),
      reason: fallbackReason,
      createdDate: normalizeOwedCreatedDate(source.createdDate),
      items,
      payments,
      paymentChanges: Array.isArray(source.paymentChanges) ? source.paymentChanges : [],
    };
  }

  function subscriptionToPayment(subscription) {
    const source = subscription && typeof subscription === "object" ? subscription : {};
    return normalizePlexPayment({
      id: source.id,
      user: source.name,
      plan: source.cycle === "yearly" ? "Yearly plan" : "Monthly plan",
      amount: source.price,
      status: "due",
    });
  }

  function migrateOldState(old) {
    const oldSettings = old.settings || {};
    const oldBill = old.bill || {};
    const migrated = structuredClone(defaultState);
    migrated.settings = normalizeSettings({
      ...oldSettings,
      nextInvoiceNumber: incrementInvoiceNumber(oldBill.invoiceNumber || oldSettings.nextInvoiceNumber || "13"),
    });
    migrated.invoiceDraft = {
      invoiceDate: oldBill.invoiceDate || todayIso(),
      billNote: oldBill.billNote || defaultState.invoiceDraft.billNote,
      company: migrated.settings.defaultCompany,
    };
    migrated.account = old.account || null;
    return migrated;
  }

  function normalizeSettings(settings) {
    const companies = normalizeCompanies(settings.companies);
    const defaultCompany = companyChoice(settings.defaultCompany || companies[0], companies);
    const companyColors = normalizeCompanyColors(settings.companyColors, companies);

    return {
      ...defaultState.settings,
      ...settings,
      companies,
      companyColors,
      defaultCompany,
      nextInvoiceNumber: String(settings.nextInvoiceNumber || defaultState.settings.nextInvoiceNumber),
      moneyOwedCurrency: ["GBP", "USD", "EUR", "CAD", "AUD"].includes(settings.moneyOwedCurrency)
        ? settings.moneyOwedCurrency
        : (settings.currency || defaultState.settings.moneyOwedCurrency),
      googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
      darkMode: Boolean(settings.darkMode),
    };
  }

  // Keep the last successfully written snapshot in memory for retryable form submissions.
  let savedSnapshot = JSON.stringify(state);
  function saveState(options = {}) {
    const { touch = true, queueSync = true, syncDelay = 0 } = options;
    if (touch) state.updatedAt = new Date().toISOString();
    const snapshot = JSON.stringify(state);
    try {
      localStorage.setItem(STORAGE_KEY, snapshot);
      savedSnapshot = snapshot;
    } catch {
      if (touch && savedSnapshot) state = JSON.parse(savedSnapshot);
      const host = document.activeElement?.closest("dialog[open]") || document.querySelector("dialog[open]") || document.body;
      let warning = host.querySelector(".save-warning");
      if (!warning) {
        warning = document.createElement("div");
        warning.className = "save-warning";
        warning.setAttribute("role", "alert");
        host.prepend(warning);
      }
      warning.textContent = "Not saved. Check browser storage, then try again.";
      warning.scrollIntoView({ block: "nearest" });
      return false;
    }
    document.querySelectorAll(".save-warning").forEach(node => node.remove());
    if (touch && !applyingCloudState && !dotsSyncPaused) updateGoogleStatus(state.account ? "Saved locally. Waiting for sync." : "Saved locally on this device.");
    if (queueSync && !applyingCloudState) queueCloudSync(syncDelay);
    return true;
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function asNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function roundMoney(value) {
    return Math.round((asNumber(value) + Number.EPSILON) * 100) / 100;
  }

  function entryIsFixed(entry) {
    return entry?.chargeType === "fixed";
  }

  function entryHours(entry) {
    return entryIsFixed(entry) ? 0 : asNumber(entry?.hours);
  }

  function entryAmount(entry, rate = hourlyRate()) {
    if (entryIsFixed(entry)) return roundMoney(entry.fixedAmount);
    const unitRate = asNumber(entry?.hourlyRate) || rate;
    if (entry?.timing) return Math.round(entry.timing.minutes * Math.round(unitRate * 100) / 60) / 100;
    return roundMoney(entryHours(entry) * unitRate);
  }

  function entryQuantityLabel(entry) {
    return entryIsFixed(entry) ? "Fixed" : `${formatHours(entryHours(entry))} hrs`;
  }

  function entriesNeedHourlyRate(entries) {
    return entries.some((entry) => !entryIsFixed(entry) && !asNumber(entry.hourlyRate));
  }

  function entriesHours(entries) {
    return entries.reduce((total, entry) => total + entryHours(entry), 0);
  }

  function entriesTotal(entries, rate = hourlyRate()) {
    return roundMoney(entries.reduce((total, entry) => total + entryAmount(entry, rate), 0));
  }

  function entriesFixedTotal(entries) {
    return roundMoney(entries.filter(entryIsFixed).reduce((total, entry) => total + entryAmount(entry), 0));
  }

  function billingSummary(entries, currency = state.settings.currency || "GBP", rate = hourlyRate()) {
    const hours = entriesHours(entries);
    const fixedTotal = entriesFixedTotal(entries);
    if (hours > 0 && fixedTotal > 0) return `${formatHours(hours)} hrs + ${money(fixedTotal, currency)} fixed`;
    if (hours > 0) return `${formatHours(hours)} hrs`;
    if (fixedTotal > 0) return `${money(fixedTotal, currency)} fixed`;
    return "0 hrs";
  }

  function dailyWage(rate = hourlyRate()) {
    return roundMoney(asNumber(state.settings.dailyRate) || asNumber(rate) * 8);
  }

  function invoiceDailyWage(invoice) {
    return asNumber(invoice.dailyRate) || dailyWage(invoice.rate);
  }

  function invoiceWorkDaysLabel(invoice) {
    const entries = invoice.entries || [];
    const workDays = new Set(entries.filter((entry) => entryHours(entry) > 0).map((entry) => entry.date).filter(Boolean)).size;
    const fixedMinor = Math.round(entriesFixedTotal(entries) * 100);
    const dailyMinor = Math.round(invoiceDailyWage(invoice) * 100);
    if (fixedMinor > 0 && dailyMinor <= 0) return "";
    const extraDays = fixedMinor > 0 ? Math.floor(fixedMinor / dailyMinor) + (fixedMinor % dailyMinor > 0 ? 0.5 : 0) : 0;
    const days = workDays + extraDays;
    return `${days} ${days === 1 ? "work day" : "work days"}`;
  }

  function invoiceHasDailyWage(invoice) {
    if (entriesFixedTotal(invoice.entries || []) <= 0 || invoiceDailyWage(invoice) > 0) return true;
    showToast("Set your daily wage in Settings to calculate work days.");
    openSettings();
    return false;
  }

  function currentHours() {
    return entriesHours(state.entries);
  }

  function hourlyRate() {
    return asNumber(state.settings.defaultRate);
  }

  function currentTotal() {
    return entriesTotal(state.entries);
  }

  function formatHours(value) {
    return asNumber(value).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }

  function money(value, currency = state.settings.currency || "GBP") {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(asNumber(value));
  }

  function owedMoney(value) {
    return money(value, state.settings.moneyOwedCurrency || "GBP");
  }

  function currencySymbol(currency = state.settings.currency || "GBP") {
    try {
      const parts = new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).formatToParts(0);
      return parts.find((part) => part.type === "currency")?.value || currency;
    } catch (error) {
      return currency;
    }
  }

  function plainMoney(value, currency = state.settings.currency || "GBP") {
    return money(value, currency).replace(/\s/g, "");
  }

  function parseIsoDate(isoDate) {
    const [year, month, day] = String(isoDate || todayIso())
      .split("-")
      .map(Number);
    return new Date(year, month - 1, day);
  }

  function ordinalDay(day) {
    if (day > 3 && day < 21) return `${day}th`;
    const suffix = { 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th";
    return `${day}${suffix}`;
  }

  function formatInvoiceDate(isoDate) {
    const date = parseIsoDate(isoDate);
    const day = ordinalDay(date.getDate());
    const month = new Intl.DateTimeFormat(undefined, { month: "long" }).format(date);
    return `${day} ${month} ${date.getFullYear()}`;
  }

  function formatShortDate(isoDate) {
    return new Intl.DateTimeFormat(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(parseIsoDate(isoDate));
  }

  function formatWorkDate(isoDate) {
    const date = parseIsoDate(isoDate);
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(date);
    const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
    return `${weekday} the ${ordinalDay(date.getDate())} ${month} ${date.getFullYear()}`;
  }

  function startOfMonthDate(isoDate) {
    const date = parseIsoDate(isoDate);
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function addMonths(date, amount) {
    return new Date(date.getFullYear(), date.getMonth() + amount, 1);
  }

  function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }

  function formatCalendarMonth(date) {
    return new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
    }).format(date);
  }

  function shortWeekday(date) {
    return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
  }

  function formatSyncTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "just now";
    return new Intl.DateTimeFormat(undefined, {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function sanitizeFileName(value) {
    return String(value || "invoice")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 80);
  }

  function incrementInvoiceNumber(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(.*?)(\d+)$/);
    if (!match) return text ? `${text}-2` : "1";

    const [, prefix, number] = match;
    return `${prefix}${String(Number(number) + 1).padStart(number.length, "0")}`;
  }

  function normalizeCompanyName(value) {
    return String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 80);
  }

  function uniqueCompanyNames(values) {
    const source = Array.isArray(values) ? values : String(values || "").split(/\r?\n/);
    const seen = new Set();
    const companies = [];

    source.forEach((value) => {
      const company = normalizeCompanyName(value);
      const key = company.toLocaleLowerCase();
      if (!company || seen.has(key)) return;
      seen.add(key);
      companies.push(company);
    });

    return companies;
  }

  function normalizeCompanies(values) {
    const companies = uniqueCompanyNames(values);
    return companies.length ? companies : [DEFAULT_COMPANY];
  }

  function sameCompanyName(first, second) {
    return normalizeCompanyName(first).toLocaleLowerCase() === normalizeCompanyName(second).toLocaleLowerCase();
  }

  function companyFromList(value, companies = [DEFAULT_COMPANY]) {
    const choices = normalizeCompanies(companies);
    const company = normalizeCompanyName(value);
    return choices.find((choice) => sameCompanyName(choice, company)) || company || choices[0] || DEFAULT_COMPANY;
  }

  function companyChoice(value, companies = [DEFAULT_COMPANY]) {
    const choices = normalizeCompanies(companies);
    const company = normalizeCompanyName(value);
    return choices.find((choice) => sameCompanyName(choice, company)) || choices[0] || DEFAULT_COMPANY;
  }

  function validCompanyColor(value) {
    const color = String(value || "").trim().toLocaleLowerCase();
    return COMPANY_COLORS.some((option) => option.value === color) ? color : "";
  }

  function automaticCompanyColor(company) {
    const name = normalizeCompanyName(company) || DEFAULT_COMPANY;
    let hash = 0;

    for (let index = 0; index < name.length; index += 1) {
      hash = (hash * 31 + name.charCodeAt(index)) % 2147483647;
    }

    return COMPANY_COLORS[Math.abs(hash) % COMPANY_COLORS.length].value;
  }

  function normalizeCompanyColors(colors = {}, companies = [DEFAULT_COMPANY]) {
    const source = colors && typeof colors === "object" ? colors : {};
    const normalized = {};

    normalizeCompanies(companies).forEach((company) => {
      const storedKey = Object.keys(source).find((key) => sameCompanyName(key, company));
      normalized[company] = validCompanyColor(source[storedKey]) || automaticCompanyColor(company);
    });

    return normalized;
  }

  function invoiceCompanyOptionsFromEntries(entries, settings = defaultState.settings) {
    const companies = uniqueCompanyNames((entries || []).map((entry) => entry.company || entry.companyName));
    return companies.length ? companies : settings.companies;
  }

  function invoiceCompanyNameFromEntries(entries, settings = defaultState.settings) {
    const companies = uniqueCompanyNames((entries || []).map((entry) => entry.company || entry.companyName || settings.defaultCompany));
    if (companies.length > 1) return "Multiple companies";
    return companies[0] || settings.defaultCompany || DEFAULT_COMPANY;
  }

  function entryCompanyName(entry) {
    return companyFromList(entry?.company || entry?.companyName || state.settings.defaultCompany, [
      ...state.settings.companies,
      entry?.company,
      entry?.companyName,
    ]);
  }

  function invoiceCompanyName(invoice) {
    return normalizeCompanyName(invoice?.company) || invoiceCompanyNameFromEntries(invoice?.entries || [], state.settings);
  }

  function invoiceHasMultipleCompanies(invoice) {
    return uniqueCompanyNames((invoice?.entries || []).map((entry) => entryCompanyName(entry))).length > 1;
  }

  function invoiceWorkDescription(entry, invoice) {
    const work = entry.work || "Manual Labour";
    if (!invoiceHasMultipleCompanies(invoice)) return work;
    return `${work} (${entryCompanyName(entry)})`;
  }

  function invoiceCompanyOptions() {
    return invoiceCompanyOptionsFromEntries(state.entries, state.settings);
  }

  function selectedInvoiceCompany() {
    return companyChoice(els.invoiceCompany.value || state.invoiceDraft.company || state.settings.defaultCompany, invoiceCompanyOptions());
  }

  function entriesForCompany(company) {
    return state.entries.filter((entry) => sameCompanyName(entryCompanyName(entry), company));
  }

  function companyColor(company) {
    const name = normalizeCompanyName(company) || DEFAULT_COMPANY;
    const colorKey = Object.keys(state.settings.companyColors || {}).find((key) => sameCompanyName(key, name));
    return validCompanyColor(state.settings.companyColors?.[colorKey]) || automaticCompanyColor(name);
  }

  function companyColorStyle(company) {
    return `--company-color: ${companyColor(company)};`;
  }

  function renderCompanyControls() {
    const entrySelection = state.settings.companies.some((company) => sameCompanyName(company, els.entryCompany.value))
      ? els.entryCompany.value
      : state.settings.defaultCompany;
    const invoiceChoices = invoiceCompanyOptions();
    const invoiceSelection = invoiceChoices.some((company) => sameCompanyName(company, els.invoiceCompany.value))
      ? els.invoiceCompany.value
      : companyChoice(state.invoiceDraft.company || state.settings.defaultCompany, invoiceChoices);

    renderCompanySelect(els.entryCompany, state.settings.companies, entrySelection);
    renderCompanySelect(els.invoiceCompany, invoiceChoices, invoiceSelection);
    renderCompaniesList();
  }

  function renderCompanySelect(select, companies, selected) {
    const choices = normalizeCompanies(companies);
    const selectedCompany = normalizeCompanyName(selected);

    if (selectedCompany && !choices.some((company) => sameCompanyName(company, selectedCompany))) {
      choices.push(selectedCompany);
    }

    const value = companyFromList(selectedCompany, choices);
    select.innerHTML = choices
      .map((company) => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`)
      .join("");
    select.value = value;
    return value;
  }

  function renderCompanyColorOptions(selectedColor) {
    const selected = validCompanyColor(selectedColor) || COMPANY_COLORS[0].value;
    return COMPANY_COLORS.map(
      (option) => `<option value="${option.value}" ${option.value === selected ? "selected" : ""}>${escapeHtml(option.name)}</option>`
    ).join("");
  }

  function renderCompaniesList() {
    els.companiesList.innerHTML = state.settings.companies
      .map(
        (company) => `
          <div class="company-pill" style="${companyColorStyle(company)}">
            <div class="company-pill-main">
              <span class="company-color-swatch" aria-hidden="true"></span>
              <strong>${escapeHtml(company)}</strong>
            </div>
            <label class="company-color-control">
              <span class="sr-only">Colour for ${escapeHtml(company)}</span>
              <select data-action="set-company-color" data-company="${escapeHtml(company)}">
                ${renderCompanyColorOptions(companyColor(company))}
              </select>
            </label>
            <button class="icon-only ghost" type="button" data-action="remove-company" data-company="${escapeHtml(company)}" title="Remove company" aria-label="Remove ${escapeHtml(company)}" ${
          state.settings.companies.length <= 1 ? "disabled" : ""
        }>
              <i data-lucide="x" aria-hidden="true"></i>
            </button>
          </div>
        `
      )
      .join("");
  }

  function setCompanyColor(company, color) {
    const name = companyFromList(company, state.settings.companies);
    const selectedColor = validCompanyColor(color);
    if (!selectedColor) return;

    state.settings.companyColors = normalizeCompanyColors(
      {
        ...(state.settings.companyColors || {}),
        [name]: selectedColor,
      },
      state.settings.companies
    );
    if (!saveState()) return;
    render();
    showToast(`${name} colour updated.`);
  }

  function addCompany() {
    const company = normalizeCompanyName(els.newCompanyName.value);
    if (!company) {
      showToast("Enter a company name.");
      return;
    }

    const existing = state.settings.companies.find((item) => sameCompanyName(item, company));
    if (existing) {
      state.settings.defaultCompany = existing;
      els.newCompanyName.value = "";
      els.entryCompany.value = existing;
      saveState();
      render();
      showToast("Company already exists.");
      return;
    }

    state.settings.companies = normalizeCompanies([...state.settings.companies, company]);
    state.settings.companyColors = normalizeCompanyColors(
      {
        ...(state.settings.companyColors || {}),
        [company]: automaticCompanyColor(company),
      },
      state.settings.companies
    );
    state.settings.defaultCompany = company;
    els.newCompanyName.value = "";
    els.entryCompany.value = company;
    if (!saveState()) return;
    render();
    showToast("Company added.");
  }

  function removeCompany(company) {
    if (state.settings.companies.length <= 1) {
      showToast("Keep at least one company.");
      return;
    }

    state.settings.companies = normalizeCompanies(state.settings.companies.filter((item) => !sameCompanyName(item, company)));
    state.settings.companyColors = normalizeCompanyColors(state.settings.companyColors, state.settings.companies);
    if (sameCompanyName(state.settings.defaultCompany, company)) {
      state.settings.defaultCompany = state.settings.companies[0];
    }

    if (!saveState()) return;
    render();
    showToast("Company removed.");
  }

  function syncFormsFromState() {
    els.workDate.value = todayIso();
    els.workDescription.value = state.settings.defaultWork || "Manual Labour";
    els.chargeType.value = "hours";
    els.hoursWorked.value = "";
    els.fixedAmount.value = "";
    els.invoiceDate.value = state.invoiceDraft.invoiceDate || todayIso();
    els.billNote.value = state.invoiceDraft.billNote || defaultState.invoiceDraft.billNote;
    els.invoiceNumber.value = state.settings.nextInvoiceNumber || "1";
    renderCompanyControls();
    updateChargeTypeControls();

    Object.entries(state.settings).forEach(([key, value]) => {
      if (!els[key]) return;
      if (els[key].type === "checkbox") {
        els[key].checked = Boolean(value);
      } else {
        els[key].value = Array.isArray(value) ? value.join("\n") : value;
      }
    });
  }

  function updateChargeTypeControls() {
    const fixed = els.chargeType.value === "fixed";
    const clock = els.chargeType.value === "clock";
    field("shiftTimes").hidden = !clock;
    field("shiftPricing").hidden = fixed;
    for (const input of field("shiftTimes").querySelectorAll("input")) input.disabled = !clock;
    field("shiftRate").disabled = fixed;
    els.hoursWorkedLabel.classList.toggle("hidden", fixed || clock);
    els.fixedAmountLabel.classList.toggle("hidden", !fixed);
    els.hoursWorked.disabled = fixed || clock;
    els.fixedAmount.disabled = !fixed;
    els.hoursWorked.required = !fixed;
    els.fixedAmount.required = fixed;
    previewShift();
  }

  function syncSettingsFromForm(event) {
    // Each product shares this form. Preserve values on the other, hidden pages.
    const field = event.target;
    const key = field.id;
    if (!Object.hasOwn(defaultState.settings, key) || field !== els[key]) return;
    const value = field.value.trim() || defaultState.settings[key];
    if (state.settings[key] === value) return;
    if (key === "defaultWork" && (!els.workDescription.value || els.workDescription.value === state.settings.defaultWork)) {
      els.workDescription.value = value;
    }
    if (key === "nextInvoiceNumber") els.invoiceNumber.value = value;
    state.settings[key] = value;
    saveState();
    render();
  }

  function syncInvoiceDraftFromForm(event) {
    if (event && ![els.invoiceCompany, els.invoiceDate, els.billNote].includes(event.target)) return;
    state.invoiceDraft = {
      company: selectedInvoiceCompany(),
      invoiceDate: els.invoiceDate.value || todayIso(),
      billNote: els.billNote.value.trim() || defaultState.invoiceDraft.billNote,
    };
    saveState();
    renderSummary();
  }

  function weekDates(iso) {
    const monday = parseIsoDate(iso);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(date.getDate() + index);
      return toIsoDate(date);
    });
  }

  function shiftDates() {
    return [els.workDate.value, ...Array.from(field("weekDays").querySelectorAll("input:checked"), box => box.value)];
  }

  function updateShiftDates() {
    field("multiShift").hidden = Boolean(els.entryId.value);
    field("weekDays").innerHTML = els.entryId.value ? "" : weekDates(els.workDate.value)
      .filter(date => date !== els.workDate.value)
      .map(date => `<label><input type="checkbox" value="${date}">${shortWeekday(parseIsoDate(date))} · ${formatShortDate(date)}</label>`).join("");
    previewShift();
  }

  function setShiftRate(entry) {
    const preset = state.settings.companyRates?.find(item => sameCompanyName(item.company, els.entryCompany.value));
    field("shiftRate").value = entry?.hourlyRate || (entry ? hourlyRate() : preset?.rate || hourlyRate()) || "";
    field("rememberRate").checked = false;
  }

  function prepareShift(entry) {
    const timing = entry?.timing;
    field("shiftStart").value = timing?.start || "";
    field("shiftEnd").value = timing?.end || "";
    field("overnight").checked = Boolean(timing?.overnight);
    field("breakMinutes").value = timing?.unpaid || "";
    if (timing) els.chargeType.value = "clock";
    setShiftRate(entry);
    field("multiShift").open = false;
    updateShiftDates();
    updateChargeTypeControls();
  }

  function previewShift() {
    const preview = field("shiftPreview");
    const fail = text => {
      preview.textContent = text;
      els.saveEntry.disabled = true;
      return null;
    };
    const fixed = els.chargeType.value === "fixed";
    let timing, hours = fixed ? 0 : asNumber(els.hoursWorked.value);
    if (els.chargeType.value === "clock") {
      const start = field("shiftStart").value, end = field("shiftEnd").value;
      const overnight = field("overnight").checked, unpaid = asNumber(field("breakMinutes").value);
      if (!start || !end) return fail("Enter start and end times.");
      const duration = (field("shiftEnd").valueAsNumber - field("shiftStart").valueAsNumber) / 60000;
      if (duration <= 0 && !overnight) return fail("Confirm that the shift ends the following day.");
      if (duration > 0 && overnight) return fail("Check the dates. Enter shifts over 24 hours separately.");
      const minutes = duration + (overnight ? 1440 : 0) - unpaid;
      if (!Number.isInteger(unpaid) || unpaid < 0 || minutes <= 0) return fail("Check the unpaid break.");
      timing = { start, end, overnight, unpaid, minutes };
      hours = minutes / 60;
    }
    const fixedAmount = fixed ? roundMoney(els.fixedAmount.value) : 0;
    if (fixed ? fixedAmount <= 0 : hours <= 0) return fail(fixed ? "Enter a fixed charge." : "Enter billable hours.");
    if (!fixed && (!field("shiftRate").validity.valid || (!field("shiftRate").value && (hourlyRate() || field("rememberRate").checked))))
      return fail("Enter the hourly rate for this work.");
    const rate = fixed ? 0 : roundMoney(field("shiftRate").value);
    const values = { chargeType: fixed ? "fixed" : "hours", fixedAmount, hours, timing, hourlyRate: rate || undefined };
    const count = shiftDates().length;
    const time = timing ? `${Math.floor(timing.minutes / 60)}h ${timing.minutes % 60}m` : entryQuantityLabel(values);
    const total = fixed || rate ? money(entryAmount(values) * count) : "Rate needed before invoicing";
    preview.textContent = `${count > 1 ? count + " shifts × " : ""}${time} · ${total}`;
    els.saveEntry.disabled = false;
    return values;
  }

  function submitEntry(event) {
    event.preventDefault();

    if (!els.shiftDialog.open) return;
    const values = previewShift();
    if (!values) return;
    const dates = shiftDates();
    const editing = Boolean(els.entryId.value);
    const entry = {
      id: els.entryId.value || uid(),
      date: els.workDate.value || todayIso(),
      company: companyFromList(els.entryCompany.value, state.settings.companies),
      work: els.workDescription.value.trim() || state.settings.defaultWork || "Manual Labour",
      ...values,
      createdAt: new Date().toISOString(),
    };
    if (entry.hourlyRate && field("rememberRate").checked) {
      state.settings.companyRates = (state.settings.companyRates || []).filter(item => !sameCompanyName(item.company, entry.company));
      state.settings.companyRates.push({ company: entry.company, rate: entry.hourlyRate });
    }
    state.settings.defaultCompany = entry.company;
    selectedCalendarDate = entry.date;
    calendarMonthDate = startOfMonthDate(entry.date);

    if (els.entryId.value) {
      const existing = state.entries.find((item) => item.id === entry.id);
      entry.createdAt = existing?.createdAt || entry.createdAt;
      state.entries = state.entries.map((item) => (item.id === entry.id ? entry : item));
    } else {
      for (const date of dates) state.entries.push({ ...entry, id: uid(), date });
    }
    if (!saveState()) return;
    showToast(editing ? "Shift updated locally." : dates.length === 1 ? "Shift saved locally." : `${dates.length} shifts saved locally.`);
    els.shiftDialog.close();
    if (document.querySelector('[data-work-view="history"]').getAttribute("aria-pressed") === "true") selectWorkView("log");
    resetEntryForm();
    render();
  }

  function resetEntryForm() {
    els.entryId.value = "";
    els.workDate.value = todayIso();
    renderCompanySelect(els.entryCompany, state.settings.companies, state.settings.defaultCompany);
    els.workDescription.value = state.settings.defaultWork || "Manual Labour";
    els.chargeType.value = "hours";
    els.hoursWorked.value = "";
    els.fixedAmount.value = "";
    updateChargeTypeControls();
    els.entryFormTitle.textContent = "Log shift";
    els.saveEntry.textContent = "Add to log";
    els.deleteShift.classList.add("hidden");
  }

  function editEntry(id) {
    const entry = state.entries.find((item) => item.id === id);
    if (!entry) return;

    field("repeatShift").hidden = true;
    els.entryId.value = entry.id;
    els.workDate.value = entry.date;
    renderCompanySelect(els.entryCompany, [...state.settings.companies, entryCompanyName(entry)], entryCompanyName(entry));
    els.workDescription.value = entry.work || state.settings.defaultWork || "Manual Labour";
    els.chargeType.value = entryIsFixed(entry) ? "fixed" : "hours";
    els.hoursWorked.value = entryIsFixed(entry) ? "" : entryHours(entry);
    els.fixedAmount.value = entryIsFixed(entry) ? entry.fixedAmount : "";
    prepareShift(entry);
    els.entryFormTitle.textContent = "Edit shift";
    els.saveEntry.textContent = "Save changes";
    els.deleteShift.classList.remove("hidden");
    els.shiftDialog.showModal();
    (entry.timing ? field("shiftStart") : entryIsFixed(entry) ? els.fixedAmount : els.hoursWorked).focus();
  }

  async function deleteEntry(id) {
    const entry = state.entries.find(item => item.id === id);
    if (!entry || !await askAction("Delete shift?", `This removes the entry for ${entryCompanyName(entry)} on ${formatShortDate(entry.date)} from your work log.`, "Delete shift")) return;
    if (!state.entries.includes(entry)) return;
    state.entries = state.entries.filter((entry) => entry.id !== id);
    if (!saveState()) return;
    els.shiftDialog.close();
    resetEntryForm();
    render();
    showToast("Work day deleted.");
  }

  async function clearLog() {
    if (!state.entries.length) return;
    const entries = state.entries;
    const count = state.entries.length;
    const confirmed = await askAction(
      "Clear work log?",
      `This removes ${count} unbilled ${count === 1 ? "entry" : "entries"} (${money(currentTotal())}). Your invoice history will stay saved.`,
      "Clear log"
    );
    if (!confirmed || state.entries !== entries) return;

    state.entries = [];
    if (!saveState()) return;
    resetEntryForm();
    render();
    showToast("Current log cleared.");
  }

  let invoiceCandidates = [];
  const excludedShifts = new Set();

  function shiftAmountLabel(entry) {
    return !entryIsFixed(entry) && !entry.hourlyRate && !hourlyRate() ? "Rate needed" : money(entryAmount(entry));
  }

  function showInvoiceChoices(reset = false) {
    if (reset) excludedShifts.clear();
    const from = field("billFrom").value, to = field("billTo").value;
    invoiceCandidates = sortedEntries(entriesForCompany(selectedInvoiceCompany()))
      .filter(entry => (!from || entry.date >= from) && (!to || entry.date <= to));
    field("billShifts").innerHTML = invoiceCandidates.map((entry, index) =>
      `<label><input type="checkbox" value="${index}" ${excludedShifts.has(entry) ? "" : "checked"}>
        <span>${escapeHtml(formatShortDate(entry.date))} · ${escapeHtml(entry.work)}<br>
        ${escapeHtml(entryQuantityLabel(entry))} · ${escapeHtml(shiftAmountLabel(entry))}</span></label>`).join("");
    renderSummary();
  }

  function selectedShifts() {
    return invoiceCandidates.filter(entry => !excludedShifts.has(entry));
  }

  function createInvoice() {
    if (!els.invoiceDialog.open) return;
    const selected = new Set(selectedShifts());
    if (invoiceCandidates.some(entry => !state.entries.includes(entry) ||
        !sameCompanyName(entryCompanyName(entry), selectedInvoiceCompany()))) {
      showInvoiceChoices(true);
      els.invoiceHelp.textContent = "The log changed. Review the selection again.";
      return;
    }
    state.invoiceDraft.invoiceDate = els.invoiceDate.value;
    state.invoiceDraft.billNote = els.billNote.value.trim();

    const company = selectedInvoiceCompany();
    const entries = [...selected].map((entry) => ({ ...entry, company: entryCompanyName(entry) }));

    if (!entries.length) {
      showToast(`Add work days for ${company} before creating an invoice.`);
      return;
    }
    if (entriesNeedHourlyRate(entries) && hourlyRate() <= 0) {
      showToast("Set your hourly rate in Settings first.");
      openSettings();
      return;
    }

    if (!invoiceHasDailyWage({ entries, rate: hourlyRate() })) return;

    const hours = entriesHours(entries);
    const rate = hourlyRate();
    const total = entriesTotal(entries, rate);
    const number = String(state.settings.nextInvoiceNumber || "1").trim();
    const invoice = {
      id: uid(),
      number,
      date: state.invoiceDraft.invoiceDate || todayIso(),
      note: state.invoiceDraft.billNote || defaultState.invoiceDraft.billNote,
      company,
      entries,
      hours,
      rate,
      dailyRate: dailyWage(rate),
      total,
      currency: state.settings.currency,
      status: "unpaid",
      receivedMinor: 0,
      paidAt: "",
      createdAt: new Date().toISOString(),
      periodStart: entries[0]?.date || todayIso(),
      periodEnd: entries[entries.length - 1]?.date || todayIso(),
      details: {
        businessName: state.settings.businessName,
        yourName: state.settings.yourName,
        businessContact: state.settings.businessContact,
        bankName: state.settings.bankName,
        accountNumber: state.settings.accountNumber,
        sortCode: state.settings.sortCode,
      },
    };

    state.invoices.unshift(invoice);
    state.entries = state.entries.filter(entry => !selected.has(entry));
    state.settings.nextInvoiceNumber = incrementInvoiceNumber(number);
    state.invoiceDraft.invoiceDate = todayIso();
    state.invoiceDraft.company = invoiceCompanyOptions()[0] || state.settings.defaultCompany;
    if (!saveState()) {
      // Restore references without changing the user's exceptions on retry.
      const checked = invoiceCandidates.map(entry => selected.has(entry));
      showInvoiceChoices(true);
      invoiceCandidates.forEach((entry, i) => { if (!checked[i]) excludedShifts.add(entry); });
      showInvoiceChoices();
      return;
    }
    els.invoiceDialog.close();
    els.invoiceFilter.value = "all";
    selectWorkView("history");
    resetEntryForm();
    syncFormsFromState();
    render();
    showToast(`Invoice ${invoice.number} created for ${company}.`);
  }

  function sortedEntries(entries) {
    return [...entries].sort((a, b) => `${a.date}${a.createdAt}`.localeCompare(`${b.date}${b.createdAt}`));
  }

  function calendarWorkItems() {
    const currentItems = state.entries.map((entry) => ({
      ...entry,
      company: entryCompanyName(entry),
      source: "Current log",
      billed: false,
    }));
    const invoiceItems = state.invoices.flatMap((invoice) =>
      (invoice.entries || []).map((entry) => ({
        ...entry,
        company: companyFromList(entry.company || entry.companyName || invoice.company || state.settings.defaultCompany, [
          ...state.settings.companies,
          entry.company,
          entry.companyName,
          invoice.company,
        ]),
        source: `Invoice ${invoice.number}`,
        billed: true,
        invoiceNumber: invoice.number,
        paid: invoiceIsPaid(invoice),
      }))
    );

    return [...currentItems, ...invoiceItems].filter((entry) => entry.date);
  }

  function calendarDayMap(items = calendarWorkItems()) {
    const map = new Map();
    items.forEach((entry) => {
      const date = String(entry.date || "").slice(0, 10);
      if (!date) return;

      const day = map.get(date) || {
        date,
        hours: 0,
        fixedTotal: 0,
        companies: new Set(),
        items: [],
      };
      day.hours += entryHours(entry);
      if (entryIsFixed(entry)) day.fixedTotal += entryAmount(entry);
      day.companies.add(entry.company || state.settings.defaultCompany);
      day.items.push(entry);
      map.set(date, day);
    });
    return map;
  }

  function calendarMonthDates(monthDate) {
    const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const lastDay = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
    const leadingDays = (firstDay.getDay() + 6) % 7;
    const startDate = new Date(firstDay);
    startDate.setDate(firstDay.getDate() - leadingDays);

    const dates = [];
    const totalCells = Math.ceil((leadingDays + lastDay.getDate()) / 7) * 7;
    for (let index = 0; index < totalCells; index += 1) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + index);
      dates.push(date);
    }
    return dates;
  }

  function calendarDayBillingLabel(day) {
    if (!day) return "";
    const hoursText = day.hours > 0 ? `${formatHours(day.hours)}h` : "";
    const fixedText = day.fixedTotal > 0 ? money(day.fixedTotal) : "";
    return [hoursText, fixedText].filter(Boolean).join(" + ");
  }

  function renderCompanyDots(companies) {
    return companies
      .map((company) => `<span class="company-dot" style="${companyColorStyle(company)}" title="${escapeHtml(company)}"></span>`)
      .join("");
  }

  function renderCalendarLegend(days) {
    const companies = uniqueCompanyNames(days.flatMap((day) => [...day.companies]));

    els.calendarLegend.classList.toggle("hidden", companies.length === 0);
    els.calendarLegend.innerHTML = companies
      .map(
        (company) => `
          <span class="calendar-legend-item">
            <span class="company-dot" style="${companyColorStyle(company)}"></span>
            <span>${escapeHtml(company)}</span>
          </span>
        `
      )
      .join("");
  }

  function renderCalendar() {
    const days = calendarMonthDates(calendarMonthDate);
    const workByDate = calendarDayMap();
    const month = monthKey(calendarMonthDate);
    const monthWork = [...workByDate.values()].filter((day) => monthKey(parseIsoDate(day.date)) === month);
    const workedDays = monthWork.length;
    const workedHours = monthWork.reduce((total, day) => total + day.hours, 0);
    const workedFixedTotal = monthWork.reduce((total, day) => total + day.fixedTotal, 0);
    const selectedDay = workByDate.get(selectedCalendarDate);

    els.calendarMonthTitle.textContent = formatCalendarMonth(calendarMonthDate);
    els.logSelectedDate.textContent = "Log a shift on " + formatShortDate(selectedCalendarDate);
    els.calendarSummary.textContent = workedDays
      ? `${workedDays} ${workedDays === 1 ? "worked day" : "worked days"} - ${[workedHours > 0 ? `${formatHours(workedHours)} hrs` : "", workedFixedTotal > 0 ? `${money(workedFixedTotal)} fixed` : ""].filter(Boolean).join(" + ")}`
      : "No worked days this month";
    renderCalendarLegend(monthWork);

    els.workCalendar.innerHTML = days
      .map((date) => {
        const isoDate = toIsoDate(date);
        const day = workByDate.get(isoDate);
        const inMonth = date.getMonth() === calendarMonthDate.getMonth();
        const isToday = isoDate === todayIso();
        const isSelected = isoDate === selectedCalendarDate;
        const dayCompanies = day ? [...day.companies] : [];
        const companies = dayCompanies.join(", ");
        const dayBilling = calendarDayBillingLabel(day);
        const title = day
          ? `${formatWorkDate(isoDate)} - ${dayBilling} - ${companies}`
          : formatWorkDate(isoDate);
        const style = dayCompanies.length ? ` style="${companyColorStyle(dayCompanies[0])}"` : "";

        return `
          <button class="calendar-day ${inMonth ? "" : "outside-month"} ${day ? "has-work" : ""} ${isToday ? "today" : ""} ${
          isSelected ? "selected" : ""
        }" type="button" data-date="${isoDate}" title="${escapeHtml(title)}" aria-pressed="${isSelected ? "true" : "false"}"${style}>
            <span class="calendar-day-number">${date.getDate()}</span>
            ${
              day
                ? `<div class="calendar-company-dots">${renderCompanyDots(dayCompanies)}</div><strong>${escapeHtml(dayBilling)}</strong><small>${escapeHtml(companies)}</small>`
                : ""
            }
          </button>
        `;
      })
      .join("");

    renderCalendarDayDetails(selectedDay);
  }

  function renderCalendarDayDetails(day) {
    if (!day) {
      els.calendarDayDetails.classList.add("hidden");
      els.calendarDayDetails.innerHTML = "";
      return;
    }

    const items = sortedEntries(day.items);
    els.calendarDayDetails.classList.remove("hidden");
    els.calendarDayDetails.innerHTML = `
      <div class="calendar-detail-heading">
        <strong>${escapeHtml(formatWorkDate(day.date))}</strong>
        <span>${escapeHtml(calendarDayBillingLabel(day))} total</span>
      </div>
      <div class="calendar-detail-list">
        ${items
          .map(
            (item) => `
              <div class="calendar-detail-item" style="${companyColorStyle(item.company || state.settings.defaultCompany)}">
                <div>
                  <strong>${escapeHtml(item.company || state.settings.defaultCompany)}</strong>
                  <span>${escapeHtml(item.work || "Manual Labour")}</span>
                </div>
                <div>
                  <span>${entryIsFixed(item) ? money(entryAmount(item)) : `${formatHours(entryHours(item))} hrs`}</span>
                  <small>${escapeHtml(item.source)}</small>
                </div>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }

  function showCalendarMonth(amount) {
    calendarMonthDate = addMonths(calendarMonthDate, amount);
    selectedCalendarDate = toIsoDate(calendarMonthDate);
    renderCalendar();
    refreshIcons();
  }

  function showCurrentCalendarMonth() {
    selectedCalendarDate = todayIso();
    calendarMonthDate = startOfMonthDate(selectedCalendarDate);
    renderCalendar();
    refreshIcons();
  }

  function selectCalendarDay(date) {
    selectedCalendarDate = String(date || todayIso()).slice(0, 10);
    calendarMonthDate = startOfMonthDate(selectedCalendarDate);
    renderCalendar();
    refreshIcons();
  }

  function render() {
    applyTheme();
    renderCurrencySymbols();
    els.dailyRate.placeholder = hourlyRate() > 0 ? roundMoney(hourlyRate() * 8).toFixed(2) : "Hourly rate × 8";
    renderCompanyControls();
    renderSummary();
    renderLog();
    renderWeek();
    renderHistory();
    renderCalendar();
    renderAccount();
    renderMoneyOwed();
    if (shouldPrepareGoogleSignIn()) scheduleGoogleSignIn();
    refreshIcons();
  }

  function owedBalance(item) {
    return roundMoney(item.amount - item.payments.reduce((total, payment) => total + payment.amount, 0));
  }

  function owedItemBalance(debt, itemId) {
    return owedItemAvailableBalance(debt, itemId);
  }

  function owedItemAvailableBalance(debt, itemId, ignoredPaymentId = "") {
    const item = debt.items.find((entry) => entry.id === itemId);
    if (!item) return 0;
    return roundMoney(item.amount - debt.payments.filter((payment) => payment.itemId === itemId && payment.id !== ignoredPaymentId).reduce((total, payment) => total + payment.amount, 0));
  }

  function owedPersonKey(person) {
    return String(person || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  }

  function normalizeOwedCreatedDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && !value.startsWith("0000") ? value : "";
  }

  function owedItemDateFields(entry) {
    // Pre-date versions embedded Date.now() in each item's uid. Only use the
    // original stored ID, never an ID generated during normalization.
    if (entry?.createdDate !== undefined) {
      const createdDate = normalizeOwedCreatedDate(entry.createdDate);
      return { createdDate, dateEstimated: Boolean(createdDate && entry.dateEstimated) };
    }
    const match = /^([a-z0-9]{8})-[a-z0-9]{7}$/.exec(entry?.id || "");
    const time = match && parseInt(match[1], 36);
    if (time >= Date.UTC(2026, 9, 9) && time <= Date.now()) {
      return { createdDate: toIsoDate(new Date(time)), dateEstimated: true };
    }
    return { createdDate: "", dateEstimated: false };
  }

  function owedItemDateLabel(item) {
    if (!item?.createdDate) return "Date unknown";
    return (item.dateEstimated ? "Est. " : "") + formatShortDate(item.createdDate);
  }

  const owedUI = (id) => document.getElementById(id);
  let showSettled = false;
  let matchedOwedId = null;

  function selectedDebt() {
    return state.moneyOwed.find((debt) => debt.id === selectedOwedId);
  }

  function owedSearchKey(value) {
    return owedPersonKey(value).normalize("NFD").replace(/\p{M}/gu, "");
  }

  function owedAvatar(person) {
    const words = person.split(/\s+/);
    const initials = (Array.from(words[0])[0] + (words.length > 1 ? Array.from(words.at(-1))[0] : "")).toUpperCase();
    const tone = Array.from(person).reduce((sum, letter) => sum + letter.codePointAt(0), 0) % 6;
    return `<span aria-hidden="true" class="owed-avatar tone-${tone}">${escapeHtml(initials)}</span>`;
  }

  function renderOwedList() {
    const query = owedSearchKey(owedUI("owedSearch").value);
    const sort = owedUI("owedSort").value;
    const people = [];
    for (const debt of state.moneyOwed) {
      const balance = owedBalance(debt);
      if ((balance <= 0) !== showSettled) continue;
      const nameMatches = owedSearchKey(debt.person).includes(query);
      const items = debt.items.filter(item =>
        (showSettled || owedItemBalance(debt, item.id) > 0) &&
        (nameMatches || owedSearchKey(item.reason).includes(query)));
      if (!items.length) continue;
      const latest = items.reduce((a, b) => b.createdDate > a.createdDate ? b : a);
      people.push({ debt, balance, items, latest });
    }
    people.sort((a, b) => {
      if (sort === "new" || sort === "old") {
        if (Boolean(a.latest.createdDate) !== Boolean(b.latest.createdDate)) return a.latest.createdDate ? -1 : 1;
        const order = a.latest.createdDate.localeCompare(b.latest.createdDate);
        if (order) return sort === "old" ? order : -order;
      }
      return (sort === "balance" && b.balance - a.balance) || a.debt.person.localeCompare(b.debt.person);
    });
    els.moneyOwedList.innerHTML = people.map(({ debt, balance, items }) => {
      const summary = items.map(item => item.reason).filter(Boolean).join(" · ") || (items.length > 1 ? `${items.length} items` : "");
      const row = `<button class="money-owed-row" type="button" data-owed-id="${escapeHtml(debt.id)}" aria-haspopup="dialog">
        ${owedAvatar(debt.person)}
        <span class="owed-name"><strong>${escapeHtml(debt.person)}</strong>${summary ? `<small>${escapeHtml(summary)}</small>` : ""}</span>
        <span class="owed-value">${showSettled ? "Settled" : escapeHtml(owedMoney(balance))}</span>
        <span class="owed-chevron" aria-hidden="true"></span>
      </button>`;
      if (showSettled || !field("quickDebtPayments").checked) return row;
      return `<div class="person-row">${row}
        <button type="button" class="owed-link" data-log-for="${escapeHtml(debt.id)}" aria-label="Log payment for ${escapeHtml(debt.person)}">Log payment</button>
      </div>`;
    }).join("");
    els.moneyOwedEmpty.classList.toggle("hidden", Boolean(people.length));
    if (people.length) return;
    const empty = query ? ["search", "No matches", "Try another name or reason."]
      : showSettled ? ["history", "No settled debts", "Fully paid records will appear here."]
      : state.moneyOwed.length ? ["circle-check", "All settled", "Nobody owes you money right now."]
      : ["hand-coins", "No outstanding debts", "Choose Add debt to start tracking what someone owes you."];
    els.moneyOwedEmpty.innerHTML = `<i data-lucide="${empty[0]}" aria-hidden="true"></i><h2>${empty[1]}</h2><p>${empty[2]}</p>`;
    refreshIcons();
  }

  function setOwedView(settled) {
    showSettled = settled;
    owedUI("owedOpen").setAttribute("aria-pressed", String(!settled));
    owedUI("owedSettled").setAttribute("aria-pressed", String(settled));
    owedUI("owedSearch").value = "";
    const sort = owedUI("owedSort");
    sort.options[0].disabled = settled;
    if (settled && sort.value === "balance") sort.value = "name";
    if (!settled) sort.value = "balance";
    renderOwedList();
  }

  function renderMoneyOwed() {
    field("openEvents").hidden = !state.moneyOwed.some(debt => debt.items.some(item => item.split));
    const open = state.moneyOwed.filter(debt => owedBalance(debt) > 0);
    els.owedTotal.textContent = owedMoney(roundMoney(open.reduce((sum, debt) => sum + owedBalance(debt), 0)));
    els.owedPeople.textContent = open.length ? `From ${open.length} ${open.length === 1 ? "person" : "people"}` : "Nothing outstanding";
    renderOwedList();
    const detail = owedUI("moneyOwedDetail");
    if (detail.open) {
      const debt = selectedDebt();
      if (debt && (owedBalance(debt) <= 0) === showSettled) renderOwedDetail(debt);
      else {
        owedUI("owedEditor").close();
        detail.close();
        owedUI(showSettled ? "owedSettled" : "owedOpen").focus({ preventScroll: true });
      }
    }
  }

  function owedLine(kind, entry, title, note, amount) {
    const label = kind === "payment" ? "payment" : "amount";
    const attributes = `data-owed-${kind}-id="${escapeHtml(entry.id)}"`;
    return `<div class="owed-line">
      <span><strong>${escapeHtml(title)}</strong>
        ${kind === "item" ? `<small class="owed-item-date">${escapeHtml(owedItemDateLabel(entry))}</small>` : ""}
        ${note ? `<small>${escapeHtml(note)}</small>` : ""}</span>
      <strong>${escapeHtml(owedMoney(amount))}</strong>
      <button class="owed-icon" type="button" ${attributes} data-owed-${kind}-action="edit" title="Edit ${label}" aria-label="Edit ${label} for ${escapeHtml(title)}"><i data-lucide="pencil" aria-hidden="true"></i></button>
      <button class="owed-icon" type="button" ${attributes} data-owed-${kind}-action="remove" title="Remove ${label}" aria-label="Remove ${label} for ${escapeHtml(title)}"><i data-lucide="trash-2" aria-hidden="true"></i></button>
    </div>`;
  }

  function owedItemName(debt, entry) {
    return entry.reason || `Item ${debt.items.indexOf(entry) + 1}`;
  }

  function renderOwedDetail(debt) {
    const balance = owedBalance(debt);
    owedUI("owedAvatar").innerHTML = owedAvatar(debt.person);
    els.owedDetailPerson.textContent = debt.person;
    owedUI("owedDateLabel").textContent = debt.createdDate ? `Record started ${formatShortDate(debt.createdDate)}` : "Set record start date";
    owedUI("owedBalanceLabel").textContent = balance > 0 ? "Still owed" : "Settled";
    owedUI("owedBalance").textContent = balance > 0 ? owedMoney(balance) : "Paid in full";
    owedUI("openOwedPayment").classList.toggle("hidden", balance <= 0);
    const outstanding = [], paid = [];
    debt.items.forEach(entry => {
      const left = owedItemBalance(debt, entry.id);
      const progress = left > 0 && left < entry.amount ? `Originally ${owedMoney(entry.amount)}` : "";
      (left > 0 ? outstanding : paid).push(owedLine("item", entry, owedItemName(debt, entry), progress, left > 0 ? left : entry.amount));
    });
    els.owedItemBreakdown.innerHTML = outstanding.join("");
    owedUI("owedItems").querySelector("h3").classList.toggle("hidden", !outstanding.length);
    owedUI("owedPaid").classList.toggle("hidden", !paid.length);
    owedUI("owedPaidItems").innerHTML = paid.join("");
    field("moneyOwedDetail").querySelector(".copy-status").textContent = "";
    field("statementText").hidden = true;
    field("statementText").value = "";
    const groups = new Map();
    for (const payment of debt.payments) {
      const key = payment.transactionId || payment.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(payment);
    }
    const paymentRow = payment => {
      const item = debt.items.find(entry => entry.id === payment.itemId);
      const date = normalizeOwedCreatedDate(payment.date) ? formatShortDate(payment.date) : "Date unknown";
      return owedLine("payment", payment, item ? owedItemName(debt, item) : "Payment", date, payment.amount);
    };
    els.owedPaymentHistory.innerHTML = [...groups.values()].reverse().map(parts => {
      const total = roundMoney(parts.reduce((sum, part) => sum + part.amount, 0));
      const rows = parts.map(paymentRow).join("");
      return parts.length === 1 ? rows : `<section class="receipt"><strong>${escapeHtml(owedMoney(total))} · ${parts.length} allocations</strong>${rows}</section>`;
    }).join("") || "<p>No payments recorded yet.</p>";
    const describe = p => {
      const item = debt.items.find(i => i.id === p.itemId);
      return [owedMoney(p.amount), p.date, item?.reason || p.itemId].join(" · ");
    };
    field("corrections").textContent = (debt.paymentChanges || []).slice().reverse().map(change =>
      `${change.at.slice(0, 10)} · ${describe(change.before)} → ${change.after ? describe(change.after) : "Reversed"}`).join("\n");
    refreshIcons();
  }

  function openOwedDetail(id) {
    selectedOwedId = id;
    const debt = selectedDebt();
    if (!debt) return;
    field("statementFrom").value = field("statementTo").value = "";
    owedUI("statementOptions").open = owedUI("owedPaid").open = owedUI("owedHistory").open = false;
    owedUI("owedDetailStatus").textContent = "";
    renderOwedDetail(debt);
    owedUI("moneyOwedDetail").showModal();
    owedUI("moneyOwedDetail").scrollTop = 0;
  }

  function openOwedEditor(form, title, focus) {
    for (const candidate of owedUI("owedEditor").querySelectorAll("form")) {
      candidate.classList.toggle("hidden", candidate !== form);
    }
    for (const prefix of owedUI("owedEditor").querySelectorAll(".owed-amount b")) {
      prefix.textContent = currencySymbol(state.settings.moneyOwedCurrency);
    }
    owedUI("owedEditorTitle").textContent = title;
    owedUI("owedEditorPerson").textContent = selectedDebt()?.person || "";
    owedUI("owedEditor").showModal();
    focus.focus();
  }

  // A single inserted, omitted, substituted or transposed letter is only a suggestion.
  function nearOwedName(a, b) {
    if (a.length < 3 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a.length !== b.length) return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
    return a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }

  function owedMatchRank(name, query) {
    const key = owedSearchKey(name);
    if (key === query) return 0;
    if (key.startsWith(query)) return 1;
    if (key.includes(" " + query)) return 2;
    if (query.length >= 2 && key.includes(query)) return 3;
    return [key, ...key.split(" ")].some(part => nearOwedName(query, part)) ? 4 : -1;
  }

  function hideOwedMatches() {
    els.owedPeopleOptions.classList.add("hidden");
    els.owedPerson.setAttribute("aria-expanded", "false");
    els.owedPerson.removeAttribute("aria-activedescendant");
  }

  function updateOwedMatches() {
    hideOwedMatches();
    matchedOwedId = null;
    els.owedPerson.setCustomValidity("");
    const query = owedSearchKey(els.owedPerson.value);
    const matches = query ? state.moneyOwed.map(debt => ({ debt, rank: owedMatchRank(debt.person, query) }))
      .filter(match => match.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.debt.person.localeCompare(b.debt.person)).slice(0, 5) : [];
    const exact = state.moneyOwed.find(debt => owedPersonKey(debt.person) === owedPersonKey(els.owedPerson.value));
    owedUI("owedNameHint").textContent = exact ? `Adds to ${exact.person}’s existing record. Use a different name for a new person.` : "";
    owedUI("owedSubmit").textContent = exact ? "Add to existing record" : "Add debt";
    els.owedPeopleOptions.innerHTML = matches.map(({ debt }, i) => {
      const amount = owedBalance(debt);
      return `<li role="option" aria-selected="false" id="owedMatch${i}" data-match-id="${escapeHtml(debt.id)}">
        ${owedAvatar(debt.person)}<strong>${escapeHtml(debt.person)}</strong>
        <small>${amount > 0 ? escapeHtml(owedMoney(amount)) + " owed" : "Settled"}</small></li>`;
    }).join("");
    if (matches.length) {
      els.owedPeopleOptions.classList.remove("hidden");
      els.owedPerson.setAttribute("aria-expanded", "true");
      els.owedPeopleOptions.scrollTop = 0;
    }
  }

  function chooseOwedMatch(option) {
    const debt = state.moneyOwed.find(item => item.id === option.dataset.matchId);
    if (!debt) return;
    els.owedPerson.value = debt.person;
    matchedOwedId = debt.id;
    els.owedPerson.setCustomValidity("");
    hideOwedMatches();
    owedUI("owedNameHint").textContent = `Adding to ${debt.person}’s existing record.`;
    owedUI("owedSubmit").textContent = "Add to existing record";
    els.owedAmount.focus();
  }

  function navigateOwedMatches(event) {
    if (event.isComposing) return;
    const list = els.owedPeopleOptions;
    if (list.classList.contains("hidden") && ["ArrowDown", "ArrowUp"].includes(event.key)) updateOwedMatches();
    if (list.classList.contains("hidden")) return;
    const current = list.querySelector('[aria-selected="true"]');
    if (event.key === "Escape") {
      event.preventDefault();
      hideOwedMatches();
    } else if (event.key === "Enter" && current) {
      event.preventDefault();
      chooseOwedMatch(current);
    } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const options = Array.from(list.children);
      const start = current ? options.indexOf(current) : event.key === "ArrowDown" ? -1 : 0;
      const next = options[(start + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length];
      current?.setAttribute("aria-selected", "false");
      next.setAttribute("aria-selected", "true");
      els.owedPerson.setAttribute("aria-activedescendant", next.id);
      next.scrollIntoView({ block: "nearest" });
    }
  }

  function openOwedItem(item = null) {
    editingOwedItemId = item?.id || null;
    els.moneyOwedForm.reset();
    els.owedAmount.setCustomValidity("");
    const debt = selectedDebt();
    owedUI("owedNameField").classList.toggle("hidden", Boolean(debt));
    els.owedPerson.disabled = Boolean(debt);
    updateOwedMatches();
    els.owedItemDate.value = item ? item.createdDate : todayIso();
    els.owedItemDate.required = !item || Boolean(item.createdDate);
    owedUI("owedDateHint").textContent = item?.dateEstimated ? "Estimated from when this item was added. You can correct it here." : "";
    if (item) {
      els.owedAmount.value = item.amount.toFixed(2);
      els.owedReason.value = item.reason;
    }
    const title = item ? "Edit amount" : debt ? "Add amount" : "Add debt";
    owedUI("owedSubmit").textContent = item ? "Save changes" : title;
    openOwedEditor(els.moneyOwedForm, title, debt ? els.owedAmount : els.owedPerson);
  }

  function owedFeedback(message) {
    if (!owedUI("moneyOwedDetail").open) return showToast(message);
    const status = owedUI("owedDetailStatus");
    status.textContent = message;
    status.scrollIntoView({ block: "nearest" });
  }

  function finishOwedChange(message, newlyOutstanding = false) {
    if (!saveState()) return;
    owedUI("owedEditor").close();
    if (showSettled && newlyOutstanding) {
      owedUI("moneyOwedDetail").close();
      setOwedView(false);
    }
    renderMoneyOwed();
    owedFeedback(message);
  }

  function owedError(field, message) {
    field.setCustomValidity(message);
    field.reportValidity();
  }

  function addMoneyOwed(event) {
    event.preventDefault();
    if (!field("owedEditor").open) return;
    const amount = roundMoney(els.owedAmount.value);
    const reason = els.owedReason.value.trim();
    const createdDate = normalizeOwedCreatedDate(els.owedItemDate.value);
    if (!createdDate && els.owedItemDate.required) return;
    if (amount <= 0) return;
    let debt = selectedDebt();
    if (!els.owedPerson.disabled) {
      const person = els.owedPerson.value.trim().replace(/\s+/g, " ");
      if (!person) return owedError(els.owedPerson, "Enter a name.");
      const exact = state.moneyOwed.filter(entry => owedPersonKey(entry.person) === owedPersonKey(person));
      debt = matchedOwedId ? exact.find(entry => entry.id === matchedOwedId) : exact[0];
      if ((matchedOwedId && !debt) || (!matchedOwedId && exact.length > 1)) {
        return owedError(els.owedPerson, "Choose the correct existing person or use a different name.");
      }
      if (!debt) {
        debt = { id: uid(), person, reason, createdDate, items: [], payments: [] };
        state.moneyOwed.push(debt);
      }
    }
    if (!debt) return;
    const editing = debt.items.find(entry => entry.id === editingOwedItemId);
    if (editingOwedItemId && !editing) return owedError(els.owedAmount, "This item has been removed. Close the form to refresh.");
    if (editing) {
      const paid = roundMoney(editing.amount - owedItemBalance(debt, editing.id));
      if (amount < paid) return owedError(els.owedAmount, `Already paid ${owedMoney(paid)}. Enter at least that much.`);
      const dateEstimated = editing.dateEstimated && editing.createdDate === createdDate;
      Object.assign(editing, { amount, reason, createdDate, dateEstimated });
    } else {
      debt.items.push({ id: uid(), amount, reason, createdDate });
    }
    debt.amount = roundMoney(debt.items.reduce((total, item) => total + item.amount, 0));
    if (!selectedOwedId) {
      owedUI("owedSearch").value = "";
    }
    finishOwedChange(editing ? "Amount updated." : `Added ${owedMoney(amount)} for ${debt.person}.`, owedBalance(debt) > 0);
  }

  function updateOwedCreatedDate(event) {
    event.preventDefault();
    const debt = selectedDebt();
    const createdDate = normalizeOwedCreatedDate(els.owedCreatedDate.value);
    if (!debt || !createdDate) return;
    debt.createdDate = createdDate;
    finishOwedChange("Creation date updated.");
  }

  function owedPaymentLimit(debt, itemId) {
    return itemId ? owedItemAvailableBalance(debt, itemId, editingOwedPaymentId) : owedBalance(debt);
  }

  function previewOwedPayment() {
    const preview = owedUI("owedPaymentPreview");
    const debt = selectedDebt();
    const amount = els.owedPaymentAmount.valueAsNumber;
    preview.textContent = "";
    if (!debt) return;
    if (els.owedPaymentAmount.validity.rangeOverflow) {
      preview.textContent = "Above the balance. Choose Pay in full or reduce the amount. No credit will be created.";
      return;
    }
    if (els.owedPaymentItem.value) {
      return;
    }
    if (!amount) {
      preview.textContent = "We’ll clear an exact match first. Otherwise we’ll pay the smallest balances first.";
      return;
    }
    if (!els.owedPaymentAmount.validity.valid) return;
    preview.textContent = allocatePayment(debt, amount).map(part => {
      const item = debt.items.find(entry => entry.id === part.itemId);
      return `${owedMoney(part.amount)} towards ${owedItemName(debt, item)} · ${owedItemDateLabel(item)}`;
    }).join("\n");
  }

  function updateOwedPaymentLimit() {
    const remaining = owedPaymentLimit(selectedDebt(), els.owedPaymentItem.value);
    els.owedPaymentAmount.setCustomValidity("");
    els.owedPaymentAmount.max = remaining.toFixed(2);
    owedUI("owedPayFull").textContent = `Pay in full · ${owedMoney(remaining)}`;
    previewOwedPayment();
  }

  function openOwedPayment(payment = null) {
    const debt = selectedDebt();
    editingOwedPaymentId = payment?.id || null;
    els.moneyPaymentForm.reset();
    const items = debt.items.filter(entry => owedItemAvailableBalance(debt, entry.id, editingOwedPaymentId) > 0);
    els.owedPaymentItem.replaceChildren();
    if (!payment && items.length > 1) els.owedPaymentItem.add(new Option("Automatic", ""));
    items.forEach(entry => {
      const left = owedItemAvailableBalance(debt, entry.id, editingOwedPaymentId);
      const name = owedItemName(debt, entry) + " · " + owedItemDateLabel(entry);
      els.owedPaymentItem.add(new Option(items.length === 1 ? name : `${name} · ${owedMoney(left)} left`, entry.id));
    });
    if (payment) {
      els.owedPaymentItem.value = payment.itemId;
      els.owedPaymentAmount.value = payment.amount.toFixed(2);
    }
    els.owedPaymentDate.value = payment?.date || todayIso();
    els.owedPaymentSubmitText.textContent = payment ? "Save changes" : "Record payment";
    updateOwedPaymentLimit();
    openOwedEditor(els.moneyPaymentForm, payment ? "Edit payment" : "Record payment", els.owedPaymentAmount);
  }

  function recordOwedPayment(event) {
    event.preventDefault();
    if (!owedUI("owedEditor").open) return;
    const debt = selectedDebt();
    const amount = roundMoney(els.owedPaymentAmount.value);
    const itemId = els.owedPaymentItem.value;
    if (!debt || amount <= 0) return;
    const editing = debt.payments.find(payment => payment.id === editingOwedPaymentId);
    if (editingOwedPaymentId && !editing) return owedError(els.owedPaymentAmount, "This payment was removed. Close the form to refresh.");
    const remaining = owedPaymentLimit(debt, itemId);
    if (amount > remaining) return owedError(els.owedPaymentAmount, `Only ${owedMoney(remaining)} left to pay.`);
    const date = els.owedPaymentDate.value;
    if (editing) {
      if (!itemId) return owedError(els.owedPaymentItem, "Choose an item for this payment.");
      const before = { ...editing };
      Object.assign(editing, { itemId, amount, date });
      (debt.paymentChanges ??= []).push({ at: new Date().toISOString(), before, after: { ...editing } });
    } else {
      const parts = itemId ? [{ itemId, amount }] : allocatePayment(debt, amount);
      if (!parts.length) return owedError(els.owedPaymentAmount, "Check the outstanding balances and try again.");
      const transactionId = uid();
      for (const part of parts) debt.payments.push({ id: uid(), transactionId, ...part, date });
    }
    finishOwedChange(owedBalance(debt) <= 0 ? `${debt.person} is all settled.` : editing ? "Payment updated." : "Payment recorded.");
  }

  async function handleOwedPaymentAction(event) {
    const button = event.target.closest("[data-owed-payment-action]");
    if (!button) return;
    const debt = selectedDebt();
    const payment = debt.payments.find(entry => entry.id === button.dataset.owedPaymentId);
    if (!payment) return;
    if (button.dataset.owedPaymentAction === "edit") return openOwedPayment(payment);
    if (!await askAction("Remove payment?", `${owedMoney(payment.amount)} will be added back to ${debt.person}’s balance.`, "Remove")) return;
    if (selectedDebt() !== debt) return;
    (debt.paymentChanges ??= []).push({ at: new Date().toISOString(), before: payment });
    debt.payments = debt.payments.filter(entry => entry.id !== payment.id);
    finishOwedChange("Payment removed.");
  }

  async function handleOwedItemAction(event) {
    const button = event.target.closest("[data-owed-item-action]");
    if (!button) return;
    const debt = selectedDebt();
    const item = debt.items.find(entry => entry.id === button.dataset.owedItemId);
    if (!item) return;
    if (button.dataset.owedItemAction === "edit") return openOwedItem(item);
    if (debt.payments.some(payment => payment.itemId === item.id)) {
      return owedFeedback("Remove this item’s payments before deleting it.");
    }
    if (!await askAction("Remove amount?", `Remove ${owedMoney(item.amount)} for ${owedItemName(debt, item)} from ${debt.person}’s record?`, "Remove")) return;
    if (selectedDebt() !== debt) return;
    debt.items = debt.items.filter(entry => entry.id !== item.id);
    if (!debt.items.length) state.moneyOwed = state.moneyOwed.filter(entry => entry.id !== debt.id);
    else debt.amount = roundMoney(debt.items.reduce((total, entry) => total + entry.amount, 0));
    finishOwedChange("Amount removed.");
  }

  async function removeMoneyOwed() {
    const debt = selectedDebt();
    if (!debt || !await askAction("Delete entire record?", `All items and payments for ${debt.person} will be deleted. This cannot be undone.`, "Delete record")) return;
    if (selectedDebt() !== debt) return;
    state.moneyOwed = state.moneyOwed.filter(item => item.id !== debt.id);
    finishOwedChange("Record deleted.");
  }

  let splitId, splitSource;
  function openSplit() {
    splitSource = state;
    splitId = uid();
    field("splitForm").reset();
    field("splitPeople").innerHTML = state.moneyOwed.map(debt =>
      `<label><input type="checkbox" value="${escapeHtml(debt.id)}">${escapeHtml(debt.person)} · ${owedBalance(debt) > 0 ? escapeHtml(owedMoney(owedBalance(debt))) : "Settled"}</label>`).join("");
    previewSplit();
    field("splitSheet").showModal();
  }

  function previewSplit() {
    const preview = field("splitPreview");
    const fail = message => {
      preview.textContent = message;
      field("splitSave").disabled = true;
      return null;
    };
    const people = new Map();
    for (const box of field("splitPeople").querySelectorAll("input:checked")) {
      const debt = state.moneyOwed.find(d => d.id === box.value);
      if (!debt) return fail("Contacts changed. Reopen the split.");
      people.set(debt.id, debt);
    }
    for (const value of field("splitNames").value.split(",")) {
      const person = value.trim().replace(/\s+/g, " ");
      if (!person) continue;
      if (person.length > 80) return fail("Use names up to 80 characters.");
      const matches = state.moneyOwed.filter(d => owedPersonKey(d.person) === owedPersonKey(person));
      if (matches.length > 1) return fail("Choose the matching contact above instead.");
      const existing = matches[0];
      people.set(existing?.id || "new:" + owedPersonKey(person), existing || { person });
    }
    const total = Math.round(field("splitTotal").valueAsNumber * 100);
    const count = people.size + 1;
    if (!people.size || !Number.isSafeInteger(total) || !field("splitTotal").validity.valid)
      return fail("Enter the total and at least one other person. Your share is included automatically.");
    if (total < count) return fail("Allow at least one penny per person.");
    const base = Math.floor(total / count);
    const shares = [...people.values(), { person: "You (paid)" }].map((person, index) =>
      ({ person, pennies: base + Number(index < total % count) }));
    const payer = shares.pop();
    preview.textContent = [`${count} shares · ${owedMoney((total - payer.pennies) / 100)} owed to you`,
      ...[payer, ...shares].map(({person, pennies}) => `${person.person} · ${owedMoney(pennies / 100)}${pennies > base ? " (+1p)" : ""}`)].join("\n");
    field("splitSave").disabled = !field("splitLabel").value.trim();
    return shares;
  }

  function saveSplit(event) {
    event.preventDefault();
    if (splitSource !== state) {
      splitSource = state;
      previewSplit();
      field("splitPreview").prepend("Records changed. Review the split again.\n");
      return;
    }
    const reason = field("splitLabel").value.trim();
    if (!splitId || !reason || !field("splitSheet").open) return;
    const shares = previewSplit();
    if (!shares || state.moneyOwed.some(d => d.items.some(i => i.split?.id === splitId))) return;
    const createdDate = todayIso();
    const split = { id: splitId, label: reason, date: createdDate };
    for (const {person, pennies} of shares) {
      const debt = person.id ? person : { id: uid(), person: person.person, reason, createdDate, amount: 0, items: [], payments: [] };
      if (!person.id) state.moneyOwed.push(debt);
      debt.items.push({ id: uid(), reason, createdDate, amount: pennies / 100, split });
      debt.amount = (Math.round(debt.amount * 100) + pennies) / 100;
    }
    if (!saveState()) {
      splitSource = state;
      return;
    }
    splitId = splitSource = null;
    field("splitSheet").close();
    field("owedEditor").close();
    field("owedSearch").value = "";
    setOwedView(false);
    renderMoneyOwed();
    showToast("Split saved locally.");
  }

  function renderEvent() {
    field("eventSheet").querySelector(".copy-status").textContent = "";
    field("draftBox").hidden = true;
    field("privateDraft").value = "";
    const list = field("eventPeople");
    list.replaceChildren();
    for (const debt of state.moneyOwed) {
      const item = debt.items.find(i => i.split?.id === field("eventChoice").value);
      if (!item) continue;
      const left = owedItemBalance(debt, item.id);
      const row = document.createElement("div");
      row.className = "review";
      row.textContent = `${debt.person} · ${owedMoney(item.amount)}\n${owedMoney(roundMoney(item.amount - left))} paid · ${owedMoney(left)} left`;
      if (left > 0) {
        const button = document.createElement("button");
        button.className = "owed-link";
        button.textContent = "Draft reminder";
        button.onclick = () => {
          field("eventSheet").querySelector(".copy-status").textContent = "";
          field("draftBox").hidden = false;
          field("privateDraft").value = `Hi ${debt.person}, a quick reminder about ${item.split.label} on ${item.split.date}. You have ${owedMoney(left)} left of ${owedMoney(item.amount)}. Thanks!`;
          field("privateDraft").focus();
        };
        row.append(button);
      }
      list.append(row);
    }
  }

  async function copyPrivate(area) {
    area.hidden = false;
    area.select();
    try {
      await navigator.clipboard.writeText(area.value);
      area.closest("dialog").querySelector(".copy-status").textContent = "Copied";
    } catch {
      area.closest("dialog").querySelector(".copy-status").textContent = "Select the text and copy it manually.";
    }
  }

  function bindOwedEvents() {
    const quickPayments = field("quickDebtPayments");
    const key = "simplyPay.quickDebtPayments";
    quickPayments.checked = localStorage.getItem(key) === "true";
    quickPayments.onchange = () => {
      try {
        localStorage.setItem(key, String(quickPayments.checked));
      } catch {
        showToast("Quick payment preference will last until you reload.");
      }
      renderOwedList();
    };
    field("splitSheet").onclose = () => { splitId = splitSource = null; };
    field("openSplit").onclick = openSplit;
    field("splitForm").oninput = previewSplit;
    field("splitFind").oninput = () => {
      for (const label of field("splitPeople").children)
        label.hidden = !owedSearchKey(label.textContent).includes(owedSearchKey(field("splitFind").value));
    };
    field("splitForm").onsubmit = saveSplit;
    field("openEvents").onclick = () => {
      const events = new Map();
      for (const debt of state.moneyOwed) for (const {split} of debt.items)
        if (split) events.set(split.id, new Option(`${split.label} · ${split.date}`, split.id));
      field("eventChoice").replaceChildren(...[...events.values()].reverse());
      renderEvent();
      field("eventSheet").showModal();
    };
    field("eventChoice").onchange = renderEvent;
    field("copyDraft").onclick = () => copyPrivate(field("privateDraft"));
    field("copyStatement").onclick = () => {
      const debt = selectedDebt();
      const from = field("statementFrom").value, to = field("statementTo").value;
      if (from && to && from > to) return owedFeedback("Choose a start date before the end date.");
      const lines = [...debt.items.map(i => [i.createdDate, owedItemName(debt, i), i.amount]),
        ...debt.payments.map(p => [p.date, "Paid", -p.amount])]
        .filter(([date]) => (!from || date >= from) && (!to || (date && date <= to)))
        .sort(([date], [other]) => date.localeCompare(other));
      field("statementText").value = [`${debt.person} · ${from || "Start"} to ${to || "now"}`,
        ...lines.map(([date, label, amount]) => `${date || "Undated"} · ${label} · ${owedMoney(amount)}`),
        `Current balance (all dates) · ${owedMoney(owedBalance(debt))}`].join("\n");
      copyPrivate(field("statementText"));
    };
    owedUI("owedOpen").addEventListener("click", () => setOwedView(false));
    owedUI("owedSettled").addEventListener("click", () => setOwedView(true));
    owedUI("owedSearch").addEventListener("input", renderOwedList);
    owedUI("owedSort").addEventListener("change", renderOwedList);
    els.moneyOwedList.addEventListener("click", event => {
      const pay = event.target.closest("[data-log-for]");
      if (pay) {
        selectedOwedId = pay.dataset.logFor;
        if (selectedDebt()) openOwedPayment();
        return;
      }
      const id = event.target.closest("[data-owed-id]")?.dataset.owedId;
      if (id) openOwedDetail(id);
    });
    els.moneyOwedContent.querySelectorAll("[data-dismiss]").forEach(button =>
      button.addEventListener("click", () => button.closest("dialog").close()));
    owedUI("moneyOwedDetail").addEventListener("close", () => {
      if (owedUI("moneyOwedDetail").open) return;
      const row = Array.from(els.moneyOwedList.querySelectorAll("[data-owed-id]")).find(button => button.dataset.owedId === selectedOwedId);
      row?.focus({ preventScroll: true });
      selectedOwedId = null;
    });
    owedUI("openOwedForm").addEventListener("click", () => {
      selectedOwedId = null;
      openOwedItem();
    });
    els.owedPerson.addEventListener("input", updateOwedMatches);
    els.owedPerson.addEventListener("focus", () => {
      if (!matchedOwedId && els.owedPerson.value) updateOwedMatches();
    });
    els.owedPerson.addEventListener("keydown", navigateOwedMatches);
    els.owedPerson.addEventListener("blur", hideOwedMatches);
    els.owedPeopleOptions.addEventListener("mousedown", event => event.preventDefault());
    els.owedPeopleOptions.addEventListener("click", event => {
      const option = event.target.closest("[data-match-id]");
      if (option) chooseOwedMatch(option);
    });
    owedUI("openOwedItem").addEventListener("click", () => openOwedItem());
    owedUI("openOwedPayment").addEventListener("click", () => openOwedPayment());
    owedUI("owedChangeDate").addEventListener("click", () => {
      els.owedCreatedDate.value = selectedDebt().createdDate;
      openOwedEditor(els.owedCreatedDateForm, "Edit record start date", els.owedCreatedDate);
    });
    [els.owedAmount, els.owedPaymentAmount].forEach(field =>
      field.addEventListener("input", () => field.setCustomValidity("")));
    els.owedPaymentAmount.addEventListener("input", previewOwedPayment);
    els.owedPaymentItem.addEventListener("change", updateOwedPaymentLimit);
    owedUI("owedPayFull").addEventListener("click", () => {
      els.owedPaymentAmount.value = els.owedPaymentAmount.max;
      els.owedPaymentAmount.setCustomValidity("");
      previewOwedPayment();
    });
    els.moneyOwedForm.addEventListener("submit", addMoneyOwed);
    els.owedCreatedDateForm.addEventListener("submit", updateOwedCreatedDate);
    owedUI("owedItems").addEventListener("click", handleOwedItemAction);
    els.moneyPaymentForm.addEventListener("submit", recordOwedPayment);
    els.owedPaymentHistory.addEventListener("click", handleOwedPaymentAction);
    els.deleteOwedDebt.addEventListener("click", removeMoneyOwed);
  }

  function renderCurrencySymbols() {
    const symbol = currencySymbol();
    els.currencySymbols.forEach((element) => {
      element.textContent = symbol;
    });
  }

  function selectWorkView(view) {
    document.querySelectorAll("[data-work-view]").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.workView === view)));
    document.querySelectorAll("[data-work-panel]").forEach(panel =>
      panel.classList.toggle("hidden", panel.dataset.workPanel !== view));
  }

  const field = id => document.getElementById(id);

  function lastShift() {
    return [...state.entries, ...state.invoices.flatMap(invoice => invoice.entries)]
      .reduce((last, entry) => !last || (entry.createdAt || entry.date) >= (last.createdAt || last.date) ? entry : last, null);
  }

  function repeatShift() {
    const last = lastShift();
    if (!last || els.entryId.value) return;
    els.workDate.value = todayIso();
    renderCompanySelect(els.entryCompany, [...state.settings.companies, entryCompanyName(last)], entryCompanyName(last));
    els.workDescription.value = last.work;
    els.chargeType.value = last.chargeType;
    els.hoursWorked.value = entryIsFixed(last) ? "" : entryHours(last);
    els.fixedAmount.value = entryIsFixed(last) ? last.fixedAmount : "";
    prepareShift(last);
    (last.timing ? field("shiftStart") : entryIsFixed(last) ? els.fixedAmount : els.hoursWorked).focus();
  }

  function startShift(date = todayIso()) {
    resetEntryForm();
    els.workDate.value = date;
    const recent = lastShift();
    field("repeatShift").hidden = !recent;
    if (recent?.work && sameCompanyName(entryCompanyName(recent), els.entryCompany.value)) els.workDescription.value = recent.work;
    prepareShift();
    els.shiftDialog.showModal();
    els.hoursWorked.focus();
  }

  function openRateSettings() {
    const daily = els.invoiceDialog.open && !entriesNeedHourlyRate(selectedShifts());
    els.invoiceDialog.close();
    openSettings();
    const field = daily ? els.dailyRate : els.defaultRate;
    field.focus();
    field.scrollIntoView({ block: "center" });
  }

  function renderSummary() {
    const companyEntries = selectedShifts();
    field("selectionCount").textContent = `${companyEntries.length} of ${invoiceCandidates.length} shifts selected`;
    const { businessName, yourName, businessContact } = state.settings;
    field("businessPreview").textContent = [businessName, yourName, businessContact].filter(Boolean).join("\n") || "No business details set. Add them in Settings → Invoices.";
    const needsRate = entriesNeedHourlyRate(companyEntries) && hourlyRate() <= 0;
    const needsDaily = entriesFixedTotal(companyEntries) > 0 && dailyWage() <= 0;
    els.summaryHours.textContent = formatHours(currentHours()) + " hrs";
    els.summaryRate.textContent = hourlyRate() > 0 ? `Default ${money(hourlyRate())}/hr`
      : entriesNeedHourlyRate(state.entries) ? "Set hourly rate" : "Rate settings";
    const missingRate = !hourlyRate() && entriesNeedHourlyRate(state.entries);
    els.summaryTotal.textContent = missingRate ? "Rate needed" : money(currentTotal());
    els.summaryInvoices.textContent = state.invoices.length;
    els.newInvoice.disabled = !state.entries.length;
    els.createInvoice.disabled = !companyEntries.length || needsRate || needsDaily;
    els.invoiceTotal.textContent = needsRate ? "Rate needed" : money(entriesTotal(companyEntries));
    els.invoiceRate.classList.toggle("hidden", !needsRate && !needsDaily);
    els.invoiceHelp.textContent = needsRate ? "Set an hourly rate to bill these hours."
      : needsDaily ? "Set a daily wage or hourly rate to bill fixed charges."
      : companyEntries.length ? billingSummary(companyEntries) + " · " + invoiceWorkDaysLabel({ entries: companyEntries, rate: hourlyRate() })
      : invoiceCandidates.length ? "Select at least one shift to invoice."
      : field("billFrom").value && field("billTo").value && field("billFrom").value > field("billTo").value ? "Enter the earlier date first."
      : field("billFrom").value || field("billTo").value ? "No unbilled shifts in this date range."
      : "No unbilled shifts for this company.";
    els.invoiceNumber.value = state.settings.nextInvoiceNumber || "1";
  }

  function renderWeek() {
    const dates = weekDates(todayIso());
    const work = calendarWorkItems().filter(entry => dates.includes(entry.date));
    field("weekSummary").textContent = `${work.length} shifts · ${billingSummary(work)} · ${work.filter(entry => !entry.billed).length} unbilled`;
    field("weekList").innerHTML = dates.map(date => {
      const day = work.filter(entry => entry.date === date);
      const label = day.map(entry => `${entry.company} · ${entryQuantityLabel(entry)} · ${entry.billed ? entry.source : "Unbilled"}`).join("\n");
      return `<button type="button" data-week-day="${date}"><span>${shortWeekday(parseIsoDate(date))} · ${formatShortDate(date)}
        <small>${escapeHtml(label)}</small></span>Log shift</button>`;
    }).join("");
  }

  function renderLog() {
    const entries = sortedEntries(state.entries).reverse();
    els.logCount.textContent = entries.length + (entries.length === 1 ? " entry" : " entries");
    els.logCount.parentElement.classList.toggle("hidden", !entries.length);
    els.emptyLog.classList.toggle("hidden", entries.length > 0);
    els.logList.innerHTML = entries.map(entry => {
      const date = parseIsoDate(entry.date);
      const month = date.toLocaleDateString(undefined, { month: "short" });
      const day = date.toLocaleDateString(undefined, { weekday: "short" }) + (date.getFullYear() === new Date().getFullYear() ? "" : " " + date.getFullYear());
      const company = entryCompanyName(entry);
      const amount = shiftAmountLabel(entry);
      return `<button class="shift-row" type="button" data-action="edit-entry" data-id="${escapeHtml(entry.id)}" aria-haspopup="dialog">
        <span class="shift-date"><small>${escapeHtml(month)}</small>${date.getDate()}</span>
        <span class="shift-copy"><strong>${escapeHtml(entry.work || "Manual Labour")}</strong>
          <small><i class="company-dot" style="${companyColorStyle(company)}"></i>${escapeHtml(company)} · ${escapeHtml(day)}</small>
        </span>
        <span class="shift-amount"><strong>${escapeHtml(amount)}</strong><small>${escapeHtml(entryQuantityLabel(entry))}</small></span>
        <i data-lucide="pencil" aria-hidden="true"></i><span class="sr-only">Edit shift</span>
      </button>`;
    }).join("");
  }

  function renderHistory() {
    const filter = els.invoiceFilter.value;
    const invoices = state.invoices.filter(invoice => filter === "all" || invoiceReceipt(invoice).status === filter);
    els.historyCount.textContent = invoices.length + (invoices.length === 1 ? " invoice" : " invoices");
    els.emptyHistory.classList.toggle("hidden", invoices.length > 0);
    els.emptyHistory.querySelector("h2").textContent = filter === "all" ? "No invoices yet" : "No " + filter + " invoices";
    els.emptyHistory.querySelector("p").textContent = filter === "all" ? "Invoices you create will appear here." : "Choose All invoices to see your history.";
    els.historyList.innerHTML = invoices.map(invoice => {
      const { label, balance, received, status } = invoiceReceipt(invoice);
      const paid = status === "paid";
      const id = escapeHtml(invoice.id);
      const period = formatShortDate(invoice.periodStart) + (invoice.periodEnd !== invoice.periodStart ? " – " + formatShortDate(invoice.periodEnd) : "");
      return `<details class="invoice-row">
        <summary>
          <span class="invoice-symbol"><i data-lucide="file-text" aria-hidden="true"></i></span>
          <span class="shift-copy"><strong>${escapeHtml(invoiceCompanyName(invoice))}</strong>
            <small>Invoice ${escapeHtml(invoice.number)} · ${escapeHtml(formatShortDate(invoice.date))}</small>
          </span>
          <span class="shift-amount"><strong>${money(invoice.total, invoice.currency)}</strong>
            <span class="status-badge ${paid ? "paid" : "unpaid"}">${label}</span>
            ${status === "part-paid" ? `<small>${escapeHtml(money(balance / 100, invoice.currency))} left</small>` : ""}
          </span>
          <i data-lucide="chevron-down" aria-hidden="true"></i>
        </summary>
        <p>${escapeHtml(period)} · ${escapeHtml(billingSummary(invoice.entries || [], invoice.currency, invoice.rate))}${paid && invoice.paidAt ? " · Paid " + escapeHtml(formatShortDate(invoice.paidAt)) : ""}</p>
        <p>${escapeHtml(money(received / 100, invoice.currency))} received · ${escapeHtml(money(balance / 100, invoice.currency))} remaining</p>
        <div class="invoice-actions">
          <button class="icon-button ghost" type="button" data-action="receipt" data-id="${id}">Amount received</button>
          <button class="icon-button paid-toggle ${paid ? "is-paid" : "is-unpaid"}" type="button" data-action="${paid ? "mark-unpaid" : "mark-paid"}" data-id="${id}">
            <i data-lucide="${paid ? "rotate-ccw" : "circle-check"}"></i>${paid ? "Undo paid" : "Mark paid"}</button>
          <button class="icon-button ghost" type="button" data-action="download-pdf" data-id="${id}"><i data-lucide="file-down"></i>PDF</button>
          <button class="icon-button ghost" type="button" data-action="download-word" data-id="${id}"><i data-lucide="file-text"></i>Word</button>
          <button class="quiet-action" type="button" data-action="return-invoice" data-id="${id}"><i data-lucide="undo-2"></i>Return to log</button>
        </div>
      </details>`;
    }).join("");
  }

  function renderPlexPayments() {
    const payments = [...state.plexPayments].sort((left, right) => left.user.localeCompare(right.user));
    const received = payments.filter((payment) => payment.status === "paid").reduce((total, payment) => total + payment.amount, 0);
    const outstanding = payments.filter((payment) => payment.status === "due").reduce((total, payment) => total + payment.amount, 0);

    els.paymentUserCount.textContent = String(new Set(payments.map((payment) => payment.user.toLowerCase())).size);
    els.paymentReceivedTotal.textContent = money(received);
    els.paymentOutstandingTotal.textContent = money(outstanding);
    els.paymentListCount.textContent = `${payments.length} saved`;
    els.emptyPayments.classList.toggle("hidden", payments.length > 0);
    els.paymentList.innerHTML = payments
      .map((payment) => {
        const dueDate = payment.dueDate ? `Due ${formatShortDate(payment.dueDate)}` : "No due date";
        const statusText = payment.status === "paid" ? "Paid" : "Due";
        return `
          <article class="subscription-row">
            <div class="subscription-mark">${escapeHtml(payment.user.charAt(0).toUpperCase())}</div>
            <div class="subscription-details">
              <strong>${escapeHtml(payment.user)}</strong>
              <span>${escapeHtml(payment.plan)} · ${escapeHtml(dueDate)}</span>
            </div>
            <div class="subscription-cost"><strong>${money(payment.amount)}</strong><span class="status-badge ${payment.status === "paid" ? "paid" : "unpaid"}">${statusText}</span></div>
            <button class="icon-only ghost" type="button" data-payment-action="remove" data-payment-id="${escapeHtml(payment.id)}" title="Remove ${escapeHtml(payment.user)}'s payment">
              <i data-lucide="trash-2"></i><span class="sr-only">Remove ${escapeHtml(payment.user)}'s payment</span>
            </button>
          </article>`;
      })
      .join("");
  }

  function submitPayment(event) {
    event.preventDefault();
    const user = els.paymentUser.value.trim();
    const plan = els.paymentPlan.value.trim();
    const amount = roundMoney(els.paymentAmount.value);
    if (!user || !plan || amount <= 0) {
      showToast("Add a user, plan, and amount.");
      return;
    }

    state.plexPayments.push({
      id: uid(),
      user,
      plan,
      amount,
      status: els.paymentStatus.value === "paid" ? "paid" : "due",
      dueDate: els.paymentDueDate.value,
    });
    els.paymentForm.reset();
    saveState();
    renderPlexPayments();
    refreshIcons();
    showToast(`Payment for ${user} saved.`);
  }

  function handlePaymentAction(event) {
    const button = event.target.closest("[data-payment-action]");
    if (!button || button.dataset.paymentAction !== "remove") return;
    const payment = state.plexPayments.find((item) => item.id === button.dataset.paymentId);
    if (!payment) return;
    state.plexPayments = state.plexPayments.filter((item) => item.id !== payment.id);
    saveState();
    renderPlexPayments();
    refreshIcons();
    showToast(`${payment.user}'s payment removed.`);
  }

  const plexToday = () => new Date().toISOString().slice(0, 10);
  const plexMoney = (minor, currency = "GBP") => new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(Number(minor || 0) / 100);
  const plexDate = (value) => value ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) : "—";
  const plexDateInput = (value) => value ? new Date(value).toISOString().slice(0, 10) : "";
  const plexTierSlug = (name) => String(name || "none").toLowerCase().replace(/\s+tier$/, "").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "") || "none";
  const plexTierIcons = { bronze: "user-round", silver: "shield-check", gold: "crown", diamond: "gem", ruby: "gem", platinum: "zap", vip: "star", none: "gem" };
  const plexAccessIcons = { enabled: "shield-check", pending: "clock-3", suspended: "shield-alert", cancelled: "shield-x" };
  const plexMethodIcons = { bank_transfer: "landmark", cash: "banknote", card: "credit-card", paypal: "wallet-cards", other: "ellipsis" };
  const plexStatusClass = (status) => {
    const normalized = String(status || "").toLowerCase().replace(/\s+/g, "_");
    if (["paid", "enabled"].includes(normalized)) return "paid";
    if (["pending", "awaiting_payment"].includes(normalized)) return "pending";
    if (["due", "due_soon", "unpaid"].includes(normalized)) return "due";
    if (["overdue", "suspended", "cancelled", "disabled"].includes(normalized)) return "overdue";
    return "neutral";
  };
  const plexInitial = (name) => String(name || "?").trim().charAt(0).toUpperCase() || "?";

  function plexPickerIcon(type, value) {
    if (type === "tier") return plexTierIcons[plexTierSlug(value)] || "gem";
    if (type === "access") return plexAccessIcons[value] || "shield";
    return plexMethodIcons[value] || "wallet";
  }

  function renderPlexCustomPicker(picker, select) {
    const type = picker.dataset.picker;
    const selected = select.selectedOptions[0];
    const trigger = picker.querySelector(".plex-picker-trigger");
    const menu = picker.querySelector(".plex-picker-menu");
    const icon = option => plexPickerIcon(type, option.dataset.tier || option.value);
    if (picker.classList.contains("is-open")) closePlexPicker(picker);
    trigger.disabled = !selected;
    if (type === "tier") {
      picker.dataset.tier = selected?.dataset.tier || "none";
      els.plexPlanForm.querySelector("[type=submit]").disabled = !selected;
    }
    trigger.innerHTML = selected
      ? `<i class="plex-picker-icon" data-lucide="${icon(selected)}" aria-hidden="true"></i><span id="${select.id}Value">${escapeHtml(selected.textContent)}</span><i class="plex-picker-chevron" data-lucide="chevron-down" aria-hidden="true"></i>`
      : `<span id="${select.id}Value">Unavailable</span>`;
    menu.innerHTML = Array.from(select.options).map(option => `
      <button type="button" role="option" tabindex="-1" aria-selected="${option.selected}" data-picker-type="${type}" data-picker-value="${escapeHtml(option.value)}" data-tier="${escapeHtml(option.dataset.tier || "")}">
        <i class="plex-picker-icon" data-lucide="${icon(option)}" aria-hidden="true"></i>
        <span>${escapeHtml(option.textContent)}</span>
      </button>`).join("");
  }

  function closePlexPicker(picker, restoreFocus = false) {
    if (!picker) return;
    const trigger = picker.querySelector(".plex-picker-trigger");
    trigger.setAttribute("aria-expanded", "false");
    picker.classList.remove("is-open", "opens-up");
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function openPlexPicker(picker) {
    const trigger = picker.querySelector(".plex-picker-trigger");
    if (trigger.disabled) return;
    closePlexPicker(document.querySelector(".plex-custom-picker.is-open"));
    trigger.setAttribute("aria-expanded", "true");
    picker.classList.add("is-open");
    const menu = picker.querySelector(".plex-picker-menu");
    const { top, bottom } = trigger.getBoundingClientRect();
    const below = window.innerHeight - bottom;
    const above = top > below && below < Math.min(284, menu.scrollHeight) + 18;
    picker.classList.toggle("opens-up", above);
    menu.style.maxHeight = Math.max(88, Math.min(284, (above ? top : below) - 18)) + "px";
    const current = menu.querySelector('[aria-selected="true"]');
    current.focus({ preventScroll: true });
    current.scrollIntoView({ block: "nearest" });
  }

  function handlePickerKeys(event) {
    const picker = event.target.closest(".plex-custom-picker");
    if (!picker) return;
    if (!picker.classList.contains("is-open")) {
      if (["ArrowDown", "ArrowUp"].includes(event.key)) {
        event.preventDefault();
        openPlexPicker(picker);
      }
      return;
    }
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      closePlexPicker(picker, true);
    } else {
      moveMenuFocus(event, picker.querySelectorAll('[role="option"]'));
    }
  }

  function renderPlexCustomPickers() {
    renderPlexCustomPicker(els.plexTierPicker, els.plexTier);
    renderPlexCustomPicker(els.plexAccessPicker, els.plexAccess);
    renderPlexCustomPicker(els.plexMethodPicker, els.plexMethod);
  }

  function updatePlexAccessPicker() {
    els.plexAccessPicker.dataset.access = els.plexAccess.value;
    renderPlexCustomPicker(els.plexAccessPicker, els.plexAccess);
  }

  function updatePlexMethodPicker() {
    els.plexMethodPicker.dataset.method = els.plexMethod.value;
    renderPlexCustomPicker(els.plexMethodPicker, els.plexMethod);
  }

  function plexMessage(message = "", error = false) {
    els.plexpointNotice.textContent = message;
    els.plexpointNotice.classList.toggle("hidden", !message);
    els.plexpointNotice.classList.toggle("error", error);
  }

  function savedPlexManagerSession() {
    const session = localStorage.getItem(PLEX_MANAGER_SESSION_KEY) || sessionStorage.getItem(PLEX_MANAGER_SESSION_KEY);
    if (session && !localStorage.getItem(PLEX_MANAGER_SESSION_KEY)) localStorage.setItem(PLEX_MANAGER_SESSION_KEY, session);
    return session;
  }

  async function plexRequest(path, body) {
    const managerSession = savedPlexManagerSession();
    const response = await fetch(`${PLEXPOINT_API}${path}`, {
      method: body ? "POST" : "GET", credentials: "include", cache: "no-store",
      signal: path === "users" && !body ? AbortSignal.timeout?.(15000) : undefined,
      headers: { ...(body ? { "Content-Type": "application/json", "X-PlexPoint-Request": "1" } : {}), ...(managerSession ? { "X-PlexPoint-Manager-Session": managerSession } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.message || "PlexPoint billing is unavailable."), { status: response.status });
    return data;
  }

  function plexSettingsMessage(target, message = "", error = false) {
    target.textContent = message;
    target.classList.toggle("error", error);
  }

  function updatePlexSelection() {
    const inputs = els.plexImportList.querySelectorAll("input");
    const count = els.plexImportList.querySelectorAll("input:checked").length;
    els.plexImportAll.checked = count > 0 && count === inputs.length;
    els.plexImportAll.indeterminate = count > 0 && count < inputs.length;
    els.plexImportSave.textContent = count ? `Import (${count})` : "Import";
    els.plexImportSave.disabled = !count || plexImport.busy;
  }

  function plexSettingsAvatar(user, url) {
    const avatar = url
      ? `<img src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
      : escapeHtml(plexInitial(user.displayName));
    return `<span class="plexpoint-import-avatar" aria-hidden="true">${avatar}</span>`;
  }

  function renderPlexImportUsers() {
    const available = plexImport.users.filter(user => user.status === "available");
    els.plexImportList.innerHTML = available.map(user => `
      <label class="plexpoint-import-user">
        <input type="checkbox" value="${escapeHtml(user.overseerrId)}" data-plex-import-user />
        ${plexSettingsAvatar(user, user.avatarUrl)}
        <span><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml([user.username, user.email].filter(Boolean).join(" · "))}</small></span>
      </label>`).join("");
    els.plexImportList.classList.toggle("hidden", !available.length);
    els.plexImportFooter.classList.toggle("hidden", !available.length);
    els.plexImportLoad.className = available.length ? "icon-only ghost" : "secondary-button";
    els.plexImportLoad.querySelector("span").classList.toggle("sr-only", Boolean(available.length));
    els.plexImportLoad.title = available.length ? "Refresh users" : "Load users";
    updatePlexSelection();
  }

  function renderManagedPlexUsers() {
    const query = els.plexManagedSearch.value.trim().toLowerCase();
    const users = plexManager.users.filter(user => !query ||
      [user.displayName, user.plexUsername, user.email].some(value => value?.toLowerCase().includes(query)));
    els.plexManagedUsers.innerHTML = users.map(user => `
      <article class="plexpoint-managed-user">
        ${plexSettingsAvatar(user, user.plexProfileAvatarUrl)}
        <span><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml(user.plexUsername || user.email || "")}</small></span>
        <div>
          <button class="icon-only ghost" type="button" data-plex-user-action="rename" data-plex-user-id="${escapeHtml(user.id)}" aria-label="Rename ${escapeHtml(user.displayName)}" title="Rename member"><i data-lucide="pencil" aria-hidden="true"></i></button>
          <button class="icon-only ghost danger" type="button" data-plex-user-action="remove" data-plex-user-id="${escapeHtml(user.id)}" aria-label="Remove ${escapeHtml(user.displayName)}" title="Remove member"><i data-lucide="trash-2" aria-hidden="true"></i></button>
        </div>
      </article>`).join("") || `<p class="settings-note">${query ? "No matching members." : "No members yet. Choose Import to add members from Overseerr."}</p>`;
    refreshIcons();
  }

  async function loadManagedPlexUsers() {
    if (plexImport.busy) return;
    setPlexImportBusy(true);
    plexSettingsMessage(els.plexManageStatus, "Loading members…");
    try {
      const loaded = await loadPlexManager({ listOnly: true });
      if (loaded) plexSettingsMessage(els.plexManageStatus);
    } finally {
      setPlexImportBusy(false);
    }
  }

  async function managePlexUser(event) {
    const button = event.target.closest("[data-plex-user-action]");
    if (!button || plexImport.busy) return;
    const user = plexManager.users.find(item => String(item.id) === button.dataset.plexUserId);
    if (!user) return;
    const rename = button.dataset.plexUserAction === "rename";
    const result = rename
      ? await askAction("Rename member", "Change the name shown in PlexPoint billing.", "Save name", { value: user.displayName, danger: false })
      : await askAction("Remove member?", `Remove ${user.displayName} from billing? Their payment history will be kept.`, "Remove");
    if (!result || result === user.displayName || !plexManager.users.includes(user)) return;
    setPlexImportBusy(true);
    const status = els.plexManageStatus;
    plexSettingsMessage(status, rename ? "Saving name…" : "Removing member…");
    try {
      const changes = rename ? { action: "rename_user", displayName: result } : { action: "remove_user" };
      await plexRequest("billing", { ...changes, userId: user.id });
      if (plexManager.selectedId === user.id) {
        if (!rename) {
          ++plexSelectionVersion;
          plexManager.selectedId = null;
          plexManager.detail = null;
          renderPlexDetail();
        } else if (plexManager.detail) {
          plexManager.detail.account.displayName = result;
          els.plexCustomerName.textContent = result;
        }
      }
      if (await loadPlexManager({ listOnly: true })) {
        plexSettingsMessage(status, rename ? "Member renamed." : "Member removed from billing.");
      }
    } catch (error) {
      plexSettingsMessage(status, error.message || "Could not update this member.", true);
    } finally {
      setPlexImportBusy(false);
      if (status.offsetWidth) {
        els.settingsContent.scrollTop = 0;
        els.plexManagedSearch.focus({ preventScroll: true });
      }
    }
  }

  function setPlexImportBusy(busy) {
    plexImport.busy = busy;
    els.plexpointSettings.setAttribute("aria-busy", String(busy));
    for (const control of [els.plexUsersLoad, els.plexImportLoad, els.plexImportAll, els.plexDemoUsers, els.plexDemoToggle]) control.disabled = busy;
    els.plexManagedUsers.inert = busy;
    for (const control of els.plexImportList.querySelectorAll("input")) control.disabled = busy;
    updatePlexSelection();
  }

  function renderPlexDemoToggle() {
    const added = Number(plexDemoStatus.total || 0) > 0;
    els.plexDemoToggle.checked = Boolean(plexDemoStatus.active);
    els.plexDemoToggle.disabled = !added || plexImport.busy;
    els.plexDemoUsers.classList.toggle("hidden", added);
    els.plexDemoOption.classList.toggle("hidden", !added);
  }

  async function loadPlexDemoStatus() {
    els.plexDemoUsers.classList.add("hidden");
    els.plexDemoOption.classList.add("hidden");
    plexSettingsMessage(els.plexDemoStatus, "Checking demo members…");
    try {
      plexDemoStatus = await plexRequest("billing", { action: "demo_users_status" });
      renderPlexDemoToggle();
      plexSettingsMessage(els.plexDemoStatus);
    } catch (error) {
      plexSettingsMessage(els.plexDemoStatus, error.message || "Could not load the demo member setting.", true);
    }
  }

  async function createPlexDemoUsers() {
    if (plexImport.busy) return;
    setPlexImportBusy(true);
    plexSettingsMessage(els.plexDemoStatus, "Adding 48 demo members…");
    try {
      const result = await plexRequest("billing", { action: "create_demo_users" });
      await loadPlexManager({ listOnly: true });
      await loadPlexDemoStatus();
      if (!els.plexDemoStatus.classList.contains("error")) {
        const count = Number(result.created || 0);
        plexSettingsMessage(els.plexDemoStatus, count
          ? `${count} demo members added at ${plexMoney(result.monthlyTotalMinor)} per month in total.`
          : "Demo members have already been added.");
      }
    } catch (error) {
      plexSettingsMessage(els.plexDemoStatus, error.message || "Could not add demo members.", true);
    } finally {
      setPlexImportBusy(false);
    }
  }

  async function setPlexDemoUsersEnabled() {
    if (plexImport.busy || !Number(plexDemoStatus.total || 0)) return;
    const enabled = els.plexDemoToggle.checked;
    setPlexImportBusy(true);
    plexSettingsMessage(els.plexDemoStatus, enabled ? "Showing demo members…" : "Hiding demo members…");
    try {
      plexDemoStatus = await plexRequest("billing", { action: "set_demo_users_enabled", enabled });
      await loadPlexManager({ listOnly: true });
      plexSettingsMessage(els.plexDemoStatus, enabled ? "Demo members are now visible." : "Demo members are now hidden.");
    } catch (error) {
      plexSettingsMessage(els.plexDemoStatus, error.message || "Could not update the demo member setting.", true);
    } finally {
      setPlexImportBusy(false);
      renderPlexDemoToggle();
    }
  }

  async function loadPlexImportUsers() {
    if (plexImport.busy) return;
    setPlexImportBusy(true);
    plexSettingsMessage(els.plexImportStatus, "Loading Overseerr users…");
    try {
      const data = await plexRequest("overseerr-users");
      if (!Array.isArray(data.users)) throw new Error("Overseerr returned an unexpected user list.");
      plexImport.users = data.users;
      renderPlexImportUsers();
      const count = data.users.filter((user) => user.status === "available").length;
      plexSettingsMessage(els.plexImportStatus, count ? `${count} user${count === 1 ? "" : "s"} available to import.` : "Everyone available is already in PlexPoint billing.");
    } catch (error) { plexSettingsMessage(els.plexImportStatus, error.message || "Could not load Overseerr users.", true); }
    finally { setPlexImportBusy(false); refreshIcons(); }
  }

  async function importPlexUsers() {
    if (plexImport.busy) return;
    const userIds = [...els.plexImportList.querySelectorAll("input[data-plex-import-user]:checked")].map((input) => Number(input.value));
    if (!userIds.length) { plexSettingsMessage(els.plexImportStatus, "Choose at least one user to import.", true); return; }
    setPlexImportBusy(true);
    plexSettingsMessage(els.plexImportStatus, "Importing selected users…");
    try {
      const result = await plexRequest("overseerr-users", { action: "import_users", userIds });
      const imported = Array.isArray(result.imported) ? result.imported.length : 0;
      plexSettingsMessage(els.plexImportStatus, imported ? `${imported} user${imported === 1 ? "" : "s"} imported into the payment manager.` : "No new users were imported.");
      const importedIds = new Set((result.imported || []).map((user) => user.overseerrId));
      plexImport.users = plexImport.users.map((user) => importedIds.has(user.overseerrId) ? { ...user, status: "imported" } : user);
      renderPlexImportUsers();
      await loadPlexManager({ listOnly: true });
    } catch (error) { plexSettingsMessage(els.plexImportStatus, error.message || "Could not import those users.", true); }
    finally { setPlexImportBusy(false); }
  }

  async function plexAuth(action, body = {}) {
    const response = await fetch(`${PLEXPOINT_PLEX_API}${action}`, {
      method: "POST", credentials: "include", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-PlexPoint-Request": "1" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 202) throw new Error(data.message || "Unable to sign in with Plex.");
    return data;
  }

  function memberGroup(user) {
    const [status, tone] = plexSimpleStatus(user);
    if (tone === "due_soon") return "soon";
    if (tone === "none" || status === "No payment needed") return "other";
    return tone;
  }

  function renderPlexSummary() {
    const members = plexManager.users.filter(user => user.accountStatus === "enabled");
    const active = members.filter(user => user.subscription?.status === "enabled" && !specialPlan(user.subscription, user.billing));
    const dueSoon = members.filter(user => memberGroup(user) === "soon");
    const overdue = members.filter(user => memberGroup(user) === "overdue");
    const revenueMinor = active.reduce((total, user) => total + Number(user.subscription?.monthlyPriceMinor || 0), 0);
    const currency = active.find((user) => user.subscription?.currency)?.subscription?.currency || "GBP";
    els.plexMonthlyRevenue.textContent = plexMoney(revenueMinor, currency);
    els.plexActiveCustomers.textContent = active.length + (active.length === 1 ? " monthly member" : " monthly members");
    els.plexDueSoonTotal.textContent = String(dueSoon.length);
    els.plexOverdueTotal.textContent = String(overdue.length);
  }


  const plexUI = id => document.getElementById(id);
  let quickPayment = null, plexSelectionVersion = 0;

  function plexAddMonths(value, months = 1, renewalDay) {
    const date = new Date(value);
    const y = date.getUTCFullYear(), m = date.getUTCMonth() + months;
    return Date.UTC(y, m, Math.min(renewalDay ?? date.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()));
  }

  function specialPlan(sub, billing) {
    if (billing?.demo || sub?.demo) return "Demo";
    const type = String(sub?.billingInterval || sub?.billingCycle || billing?.interval || "").toLowerCase();
    if (sub?.comped || billing?.comped || billing?.status === "comped") return "Comped";
    if (["annual", "yearly", "year"].includes(type) || sub?.annual || billing?.annual) return "Annual";
    return "";
  }

  function pendingPayment(billing) {
    return [billing?.status, billing?.paymentStatus].some(value => ["awaiting_confirmation", "pending"].includes(value))
      || Number(billing?.pendingMinor) > 0;
  }

  function plexSimpleStatus(user, today = plexToday()) {
    const sub = user.subscription, billing = user.billing || {};
    if (!sub?.tier) return ["No plan", "none", 4];
    if (sub.status === "suspended" || sub.status === "cancelled") return [sub.status === "suspended" ? "Suspended" : "Cancelled", "none", 4];
    if (pendingPayment(billing)) return ["Pending payment", "unpaid", 2];
    const plan = specialPlan(sub, billing);
    if (plan && plan !== "Annual") return [plan, "none", 4];
    if (Number(sub.monthlyPriceMinor) === 0) return [plan || "No payment needed", "none", 4];
    const due = billing.nextDueAt ? plexDateInput(billing.nextDueAt) : "";
    if (plan && !due) return [plan, "none", 4];
    if (due && due < today) return ["Overdue", "overdue", 0];
    if (due === today) return ["Due today", "due_soon", 1];
    if (due && Date.parse(due) - Date.parse(today) <= 7 * 86400000) return ["Due soon", "due_soon", 2];
    if (sub.status === "pending") return ["Pending access", "none", 4];
    if (plan) return [plan, "none", 4];
    if (billing.status !== "paid" && (billing.outstandingMinor == null || !Number.isFinite(Number(billing.outstandingMinor))))
      return ["Check balance", "none", 4];
    return Number(billing.outstandingMinor) > 0 ? ["Unpaid", "unpaid", 2] : ["Paid", "paid", 3];
  }

  function plexQuickButton(user) {
    if (!["enabled", "pending"].includes(user.subscription?.status) || !(user.subscription.monthlyPriceMinor > 0) ||
        !user.billing || pendingPayment(user.billing) || specialPlan(user.subscription, user.billing) || memberGroup(user) === "other") return "";
    const name = escapeHtml(user.displayName);
    const label = memberGroup(user) === "paid" ? "Log next month" : "Mark paid";
    return '<button type="button" class="secondary-button plex-mark-paid" data-quick-member="' +
      name + '" aria-label="' + label + ': ' + name + '">' + label + '</button>';
  }

  function plexQuickQuote(detail) {
    const p = detail.billing?.currentPeriod, sub = detail.billing?.subscription;
    const monthly = Number(p?.monthlyPriceMinor), owed = Number(p?.outstandingMinor), confirmed = Number(p?.confirmedMinor);
    if (!p?.id || !Number.isInteger(p.renewalDay) || p.renewalDay < 1 || p.renewalDay > 31 ||
        specialPlan(sub, detail.billing) || pendingPayment(p) || pendingPayment(detail.billing) ||
        !p.startsAt || !p.endsAt || !p.currency || p.outstandingMinor == null || p.confirmedMinor == null || !["enabled","pending"].includes(sub?.accessStatus) || p.status === "void" ||
        Number(p.pendingMinor) > 0 || !Number.isSafeInteger(monthly) || monthly <= 0 ||
        !Number.isSafeInteger(owed) || owed < 0 || !Number.isSafeInteger(confirmed) || confirmed < 0) return null;
    const day = p.renewalDay, cycles = Math.floor(confirmed / monthly);
    const start = owed > 0 ? (cycles ? plexAddMonths(p.startsAt, cycles, day) : Number(p.startsAt)) : Number(p.endsAt);
    const end = plexAddMonths(start, 1, day);
    if (!Number.isFinite(end)) return null;
    const amount = owed > 0 ? Math.min(owed, monthly - confirmed % monthly) : monthly;
    const logDate = plexToday();
    return {start, end, amount, logDate, remaining: Math.max(0, owed - amount), currency: p.currency,
      ref: "SP-" + p.id + "-" + start, key: JSON.stringify([p.id, p.endsAt, start, end, day, monthly, owed, confirmed, p.currency, sub.tierId, sub.accessStatus, logDate])};
  }

  function renderQuickPayment(detail) {
    const q = quickPayment.quote = plexQuickQuote(detail);
    plexUI("plexQuickMember").textContent = detail.account.displayName;
    const preview = plexUI("plexQuickPreview");
    preview.replaceChildren();
    for (const [el, line] of q ? [
      ["strong", plexMoney(q.amount, q.currency)],
      ["span", "Covers " + plexDate(q.start) + " to " + plexDate(q.end)],
      ["span", plexMoney(q.remaining, q.currency) + " left · Next due " + plexDate(q.end)],
      ["span", "Log date " + plexDate(q.logDate) + " · Actual receipt date unspecified."]
    ] : [["span", "Check the member’s plan or pending payment in More options."]]) {
      const node = document.createElement(el);
      node.textContent = line;
      preview.append(node);
    }
    plexUI("plexQuickConfirm").disabled = !q;
  }

  async function openPlexQuick(button, id) {
    const dialog = plexUI("plexQuickDialog");
    if (dialog.open) return;
    const op = quickPayment = {id, button, session: savedPlexManagerSession(), quote: null, busy: false};
    plexUI("plexQuickTitle").textContent = button.textContent;
    plexUI("plexQuickMember").textContent = button.dataset.quickMember;
    plexUI("plexQuickPreview").textContent = "";
    plexUI("plexQuickStatus").textContent = "Checking latest balance…";
    plexUI("plexQuickConfirm").disabled = true;
    dialog.showModal();
    try {
      const detail = await plexRequest("billing?userId=" + encodeURIComponent(id));
      if (quickPayment !== op || op.session !== savedPlexManagerSession() || detail.account?.id !== id) return;
      plexUI("plexQuickStatus").textContent = "";
      renderQuickPayment(detail);
    } catch (error) {
      if (quickPayment === op) plexUI("plexQuickStatus").textContent = error.message;
    }
  }

  async function confirmPlexQuick(event) {
    event.preventDefault();
    const op = quickPayment;
    if (!op?.quote || op.busy || op.session !== savedPlexManagerSession()) return;
    const q = op.quote, status = plexUI("plexQuickStatus"), controls = ["plexQuickConfirm","plexQuickCancel","plexQuickMore"].map(plexUI);
    op.busy = true;
    controls.forEach(x => x.disabled = true);
    status.textContent = "Checking and saving…";
    try {
      const fresh = await plexRequest("billing?userId=" + encodeURIComponent(op.id));
      if (quickPayment !== op || op.session !== savedPlexManagerSession() || fresh.account?.id !== op.id) return;
      if (plexQuickQuote(fresh)?.key !== q.key) {
        renderQuickPayment(fresh);
        status.textContent = "Balance changed. Check the new amount before confirming.";
        return;
      }
      const detail = await plexRequest("billing", {action: "record_payment", userId: op.id,
        amountMinor: q.amount, quickMark: true, coverageMonths: 1, method: "other", receivedOn: q.logDate, reference: q.ref,
        note: "Mark paid: this is the log date; actual receipt date and payment method were not supplied."});
      if (quickPayment !== op || op.session !== savedPlexManagerSession()) return;
      if (detail.account?.id !== op.id || !detail.billing?.currentPeriod || pendingPayment(detail.billing.currentPeriod) || pendingPayment(detail.billing)) {
        op.quote = null;
        status.textContent = "Payment not confirmed. Check the member’s history before trying again.";
        await loadPlexManager();
        return;
      }
      if (plexManager.selectedId === op.id) plexManager.detail = detail;
      await loadPlexManager();
      plexUI("plexQuickDialog").close();
      const bal = Number(detail.billing?.currentPeriod?.outstandingMinor), next = detail.billing?.subscription?.endsAt;
      const message = "Payment recorded. " + (bal > 0 ? plexMoney(bal, q.currency) + " still outstanding." :
        next ? "Next due " + plexDate(next) + "." : "");
      plexMessage(message);
      showToast(message);
    } catch (error) {
      if (quickPayment === op) status.textContent = error.status === 409 ?
        "This may already be logged. Reopen to check the current balance and history." : error.message;
    } finally {
      op.busy = false;
      if (quickPayment === op) { controls.forEach(x => x.disabled = false); controls[0].disabled = !op.quote; }
    }
  }

  function handlePlexMemberClick(event) {
    const row = event.target.closest("[data-plex-user-id]");
    if (!row) return;
    const button = event.target.closest("[data-quick-member]");
    if (button) void openPlexQuick(button, row.dataset.plexUserId);
    else void selectPlexUser(row.dataset.plexUserId, true);
  }

  function showMemberView(id) {
    document.querySelectorAll("[data-member-view]").forEach(button => {
      const active = button.dataset.memberView === id;
      button.setAttribute("aria-pressed", String(active));
      plexUI(button.dataset.memberView).classList.toggle("hidden", !active);
    });
  }

  function closeMember() {
    const id = plexManager.selectedId;
    ++plexSelectionVersion;
    plexManager.detail = null;
    plexManager.selectedId = null;
    renderPlexDetail();
    renderPlexUsers();
    const row = Array.from(document.querySelectorAll("[data-plex-user-id]"))
      .find(element => element.dataset.plexUserId === id && element.offsetWidth);
    (row?.querySelector(".plex-member-name") || els.plexSearch).focus();
  }

  function renderPlexUsers() {
    const filter = els.plexSearch.value.trim().toLowerCase();
    const group = els.memberFilter.value;
    document.querySelectorAll(".member-filters button").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.group === group)));
    document.querySelectorAll("[data-plex-filter]").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.plexFilter === group)));
    const users = plexManager.users.filter(user => user.accountStatus === "enabled" &&
      (group === "all" || group === memberGroup(user)) &&
      (!filter || [user.displayName, user.email, user.plexUsername].some(value => value?.toLowerCase().includes(filter)))
    ).map((user, index) => ({ user, index }));
    els.memberCount.textContent = String(users.length);
    els.resetMembers.classList.toggle("hidden", group === "all" && !filter);
    els.plexEmptyUsers.querySelector("h2").textContent = group === "all" && !filter ? "No members yet" : "No matching members";
    if (!plexSort.column) users.sort((a,b) => plexSimpleStatus(a.user)[2] - plexSimpleStatus(b.user)[2] || plexSortValue(a.user,"due") - plexSortValue(b.user,"due") || a.index-b.index);
    if (plexSort.column) {
      users.sort((left, right) => {
        const a = plexSortValue(left.user, plexSort.column);
        const b = plexSortValue(right.user, plexSort.column);
        const comparison = typeof a === "string" ? a.localeCompare(b) : a - b;
        return comparison ? comparison * (plexSort.direction === "asc" ? 1 : -1) : left.index - right.index;
      });
    }
    renderPlexSortHeaders();

    plexUI("plexMemberCards").innerHTML = users.map(({user}) => {
      const [status, tone, rank] = plexSimpleStatus(user);
      const annual = specialPlan(user.subscription, user.billing) === "Annual";
      const date = user.billing?.nextDueAt && (rank < 4 || annual) ? " · " + (rank === 0 ? "Due since " : "Due ") + plexDate(user.billing.nextDueAt) : "";
      const balance = Number(user.billing?.outstandingMinor) > 0 ? " · " + plexMoney(user.billing.outstandingMinor, user.billing.currency) + " owed" : "";
      return '<li class="' + (user.id === plexManager.selectedId ? "selected" : "") + '" data-plex-user-id="' + escapeHtml(user.id) + '"><div class="plex-mobile-member">' +
        '<button type="button" class="plex-member-name">' + escapeHtml(user.displayName) + '</button><span class="status-badge ' +
        plexStatusClass(tone) + '">' + status + '</span></div><div class="plex-mobile-meta"><span>' +
        escapeHtml((user.subscription?.tier || "No plan") + (annual && status !== "Annual" ? " · Annual" : "") + date + balance) + '</span>' + plexQuickButton(user) + '</div></li>';
    }).join("");
    els.plexUserRows.innerHTML = users.map(({ user }) => {
      const billing = user.billing;
      const [status, tone] = plexSimpleStatus(user);
      const tier = (user.subscription?.tier || "No plan") + (specialPlan(user.subscription, billing) === "Annual" && status !== "Annual" ? " · Annual" : "");
      const avatar = user.plexProfileAvatarUrl
        ? `<img class="plex-avatar" src="${escapeHtml(user.plexProfileAvatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
        : `<span class="plex-avatar plex-avatar-fallback" aria-hidden="true">${escapeHtml(plexInitial(user.displayName))}</span>`;
      const outstanding = billing?.outstandingMinor != null ? plexMoney(billing.outstandingMinor, billing.currency) : "—";
      const outstandingLabel = `<strong>${escapeHtml(outstanding)}</strong>`;
      return `<tr class="${user.id === plexManager.selectedId ? "selected" : ""}" data-plex-user-id="${escapeHtml(user.id)}"><td><div class="plex-customer-cell">${avatar}<div><button type="button" class="plex-member-name">${escapeHtml(user.displayName)}</button><span>${escapeHtml(user.plexUsername || user.email)}</span></div></div></td><td><span class="plex-tier-label" data-tier="${escapeHtml(plexTierSlug(tier))}"><i class="plex-tier-icon" data-lucide="${plexPickerIcon("tier", tier)}"></i>${escapeHtml(tier)}</span></td><td><span class="status-badge ${plexStatusClass(tone)}">${status}</span></td><td>${billing?.nextDueAt ? escapeHtml(plexDate(billing.nextDueAt)) : "—"}</td><td class="plex-outstanding-cell">${outstandingLabel}</td><td>${plexQuickButton(user)}</td></tr>`;
    }).join("");
    els.plexEmptyUsers.classList.toggle("hidden", users.length > 0);
    refreshIcons();
  }

  function plexSortValue(user, column) {
    const billing = user.billing || {};
    if (column === "customer") return (user.displayName || "").toLocaleLowerCase();
    if (column === "plan") {
      const tiers = { "bronze tier": 1, "silver tier": 2, "gold tier": 3, "diamond tier": 4, "ruby tier": 5, "platinum tier": 6, vip: 7 };
      return tiers[(user.subscription?.tier || "").toLocaleLowerCase()] || 0;
    }
    if (column === "status") return plexSimpleStatus(user)[0].toLocaleLowerCase();
    if (column === "due") return billing.nextDueAt ? new Date(billing.nextDueAt).getTime() : Number.MAX_SAFE_INTEGER;
    return Number(billing.outstandingMinor || 0);
  }

  function renderPlexSortHeaders() {
    els.plexPaymentTable.querySelectorAll("[data-plex-sort]").forEach((button) => {
      const active = button.dataset.plexSort === plexSort.column;
      const direction = active ? plexSort.direction : "none";
      button.parentElement.setAttribute("aria-sort", direction === "none" ? "none" : direction === "asc" ? "ascending" : "descending");
      button.querySelector("span").textContent = active ? (direction === "asc" ? "↑" : "↓") : "↕";
    });
  }

  function sortPlexUsers(column) {
    plexSort = plexSort.column === column
      ? { column, direction: plexSort.direction === "asc" ? "desc" : "asc" }
      : { column, direction: column === "plan" ? "desc" : "asc" };
    renderPlexUsers();
  }

  function receiptCoverage(payment) {
    const start = payment.coverageStartsAt || Number(/^SP-.+-(\d{12,13})$/.exec(payment.reference || "")?.[1]);
    const end = payment.coverageEndsAt;
    if (start) return " · Covers from " + plexDate(start) + (end ? " to " + plexDate(end) : "");
    if (payment.coverageMonths > 0) return ` · ${payment.coverageMonths} month${Number(payment.coverageMonths) === 1 ? "" : "s"}`;
    return "";
  }

  function renderPlexDetail() {
    const detail = plexManager.detail;
    els.plexDetail.classList.toggle("hidden", !detail);
    if (!detail) { renderPlexSummary(); return; }
    const { account, billing, tiers } = detail;
    const subscription = billing.subscription;
    const period = billing.currentPeriod;
    els.plexCustomerName.textContent = account.displayName;
    els.plexCustomerEmail.textContent = account.email;
    const member = plexManager.users.find(user => user.id === account.id);
    const [label, tone] = plexSimpleStatus(member || {});
    els.plexCustomerStatus.textContent = label;
    els.plexCustomerStatus.className = "status-badge " + plexStatusClass(tone);
    const outstanding = Number(period?.outstandingMinor || 0);
    if (outstanding > 0) {
      const months = Number(period?.monthsDue || 1);
      els.plexArrears.textContent = `${plexMoney(outstanding, period.currency)} outstanding · ${months} month${months === 1 ? "" : "s"} unpaid`;
      els.plexArrears.classList.remove("hidden");
    } else {
      els.plexArrears.textContent = "";
      els.plexArrears.classList.add("hidden");
    }
    els.plexTier.innerHTML = (tiers || []).map((tier) => `<option value="${escapeHtml(tier.id)}" data-tier="${escapeHtml(plexTierSlug(tier.name))}" ${tier.id === subscription?.tierId ? "selected" : ""}>${escapeHtml(tier.name)} — ${escapeHtml(plexMoney(tier.monthlyPriceMinor, tier.currency))} / month</option>`).join("");
    els.plexAccess.value = subscription?.accessStatus || "enabled";
    updatePlexAccessPicker();
    els.plexStartsOn.value = plexDateInput(subscription?.startsAt) || plexToday();
    els.plexNextDueOn.value = plexDateInput(subscription?.endsAt) || plexDateInput(plexAddMonths(plexToday()));
    const payments = (billing.payments || []).filter((payment) => payment.status !== "void");
    els.plexPaymentHistory.innerHTML = payments.length ? payments.map((payment) => {
      const paymentTier = payment.tier || subscription?.tier || "Payment";
      return `<div class="plex-history-row"><div><strong class="plex-payment-tier plex-tier-label" data-tier="${escapeHtml(plexTierSlug(paymentTier))}"><i class="plex-tier-icon" data-lucide="${plexPickerIcon("tier", paymentTier)}" aria-hidden="true"></i>${escapeHtml(paymentTier)}</strong><span>${escapeHtml(plexDate(payment.receivedAt))} · ${escapeHtml(payment.reference?.startsWith("SP-") ? "Logged" : payment.method || "manual")}${escapeHtml(receiptCoverage(payment))}${pendingPayment(payment) ? " · Pending" : ""}${payment.reference && !payment.reference.startsWith("SP-") ? ` · ${escapeHtml(payment.reference)}` : ""}</span></div><div class="plex-payment-actions"><strong>${escapeHtml(plexMoney(payment.amountMinor, payment.currency))}</strong><button class="icon-only ghost" type="button" data-plex-payment-action="edit" data-payment-id="${escapeHtml(payment.id)}" title="Edit payment"><i data-lucide="pencil"></i></button><button class="icon-only ghost danger" type="button" data-plex-payment-action="remove" data-payment-id="${escapeHtml(payment.id)}" title="Remove payment"><i data-lucide="trash-2"></i></button></div></div>`;
    }).join("") : "<p>No payments recorded yet.</p>";
    renderPlexCustomPickers();
    refreshIcons();
    renderPlexSummary();
  }

  async function selectPlexUser(id, scroll = false) {
    const version = ++plexSelectionVersion, session = savedPlexManagerSession();
    plexManager.selectedId = id;
    resetPlexPaymentEditor();
    plexManager.detail = null;
    renderPlexUsers(); renderPlexDetail(); plexMessage("Loading customer billing…");
    try {
      const detail = await plexRequest("billing?userId=" + encodeURIComponent(id));
      if (version !== plexSelectionVersion || session !== savedPlexManagerSession() || detail.account?.id !== id) return;
      plexManager.detail = detail;
      const period = plexManager.detail.billing?.currentPeriod;
      const userIndex = plexManager.users.findIndex((user) => user.id === id);
      if (userIndex >= 0 && period) {
        const user = plexManager.users[userIndex];
        plexManager.users[userIndex] = {
          ...user,
          billing: {
            ...user.billing,
            status: period.paymentStatus ?? user.billing?.status,
            pendingMinor: period.pendingMinor,
            nextDueAt: period.endsAt,
            amountDueMinor: period.amountDueMinor,
            outstandingMinor: period.outstandingMinor,
            monthsDue: period.monthsDue,
            currency: period.currency,
          },
        };
      }
      plexMessage(); renderPlexUsers(); renderPlexDetail();
      showMemberView(scroll ? "plexPlanForm" : "plexPaymentForm");
      if (activeProduct === "plexpoint") {
        els.plexDetail.scrollIntoView({ block: "start" });
        els.plexDetail.focus({ preventScroll: true });
      }
    }
    catch (error) { if (version === plexSelectionVersion) plexMessage(error.message, true); }
  }

  async function loadPlexManager({ listOnly = false } = {}) {
    const loadVersion = ++plexManagerLoadVersion;
    const session = savedPlexManagerSession();
    const isCurrent = () => loadVersion === plexManagerLoadVersion && session === savedPlexManagerSession();
    els.plexRetry.classList.add("hidden");
    if (!plexManager.loaded) {
      els.plexOpening.classList.remove("hidden");
      els.plexSigninPanel.classList.add("hidden");
      plexSettingsMessage(els.settingsPlexStatus, "Loading members…");
      els.settingsPlexLogin.classList.add("hidden");
      els.settingsPlexRetry.classList.add("hidden");
    }
    plexMessage(plexManager.loaded ? "Refreshing members…" : "");
    try {
      const data = await plexRequest("users");
      if (!isCurrent()) return;
      plexManager.users = (data.users || []).filter((user) => user.accountStatus !== "disabled"); plexManager.loaded = true;
      els.plexSigninPanel.classList.add("hidden");
      els.plexLiveContent.classList.remove("hidden");
      renderPlexSummary();
      renderPlexUsers();
      if (!listOnly) renderPlexDetail();
      plexMessage();
      if (activeProduct === "plexpoint" && els.settingsOverlay.open) {
        if (els.settingsNav.classList.contains("hidden")) showSettingsSection("plexMembersSettings");
        renderManagedPlexUsers();
      }
      return true;
    } catch (error) {
      if (!isCurrent()) return;
      if (error.status === 401 || error.status === 403) {
        if (error.status === 401) {
          localStorage.removeItem(PLEX_MANAGER_SESSION_KEY);
          sessionStorage.removeItem(PLEX_MANAGER_SESSION_KEY);
        }
        plexManager.users = []; plexManager.detail = null; plexManager.loaded = false;
        plexImport.users = [];
        renderPlexImportUsers();
        els.plexManagedUsers.replaceChildren();
        plexSettingsMessage(els.plexImportStatus);
        plexSettingsMessage(els.plexManageStatus);
        plexSettingsMessage(els.settingsPlexStatus, error.status === 403
          ? error.message : "Sign in to manage members and import users from Overseerr.", error.status === 403);
        els.settingsPlexLogin.classList.remove("hidden");
        els.plexSigninPanel.classList.remove("hidden");
        els.plexLiveContent.classList.add("hidden");
        plexMessage(error.status === 403 ? error.message : "", error.status === 403);
      }
      else {
        plexMessage("Could not load members. Check your connection and try again.", true);
        if (!plexManager.loaded) {
          els.plexRetry.classList.remove("hidden");
          plexSettingsMessage(els.settingsPlexStatus, "Could not load members. Check your connection and try again.", true);
          els.settingsPlexRetry.classList.remove("hidden");
        }
      }
      if (activeProduct === "plexpoint" && els.settingsOverlay.open) {
        if (!plexManager.loaded) showSettingsSection("plexAccountSettings");
        else plexSettingsMessage(els.plexManageStatus, error.message || "Could not load members.", true);
      }
      return false;
    } finally {
      if (loadVersion === plexManagerLoadVersion) els.plexOpening.classList.add("hidden");
    }
  }

  async function startPlexSignin() {
    plexMessage("Opening Plex sign-in…");
    try {
      const returnTo = `${window.location.origin}${window.location.pathname}`;
      window.location.assign(`${PLEXPOINT_PLEX_API}start?returnTo=${encodeURIComponent(returnTo)}`);
    } catch (error) {
      plexMessage(error.message, true);
    }
  }

  async function finishPlexSignin() {
    selectProduct("plexpoint");
    plexMessage("Completing Plex sign-in…");
    try {
      const data = await plexAuth("complete");
      if (data.pending) {
        plexMessage("Waiting for Plex approval. Refresh after you finish signing in.");
        return;
      }
      await loadPlexManager();
    } catch (error) { plexMessage(error.message, true); }
  }

  // Ignore additional taps or member switches while a billing change is pending.
  async function saveMemberChange(event, handler) {
    event.preventDefault();
    const grid = els.plexDetail.parentElement;
    if (grid.inert || !plexManager.detail) return;
    grid.inert = true;
    grid.setAttribute("aria-busy", "true");
    try {
      await handler(event);
    } finally {
      if (els.plexpointNotice.textContent) {
        if (els.plexpointNotice.classList.contains("error")) els.plexpointNotice.scrollIntoView({block: "center"});
        else showToast(els.plexpointNotice.textContent);
      }
      grid.inert = false;
      grid.removeAttribute("aria-busy");
    }
  }

  async function submitPlexPlan() {
    const detail = plexManager.detail;
    const preview = [els.plexTier.selectedOptions[0]?.text, els.plexAccess.selectedOptions[0]?.text,
      `Starts ${els.plexStartsOn.value} · Next due ${els.plexNextDueOn.value}`].join("\n");
    if (!els.plexTier.value || els.plexNextDueOn.value <= els.plexStartsOn.value)
      return plexMessage("Choose a plan and a due date after the start date.", true);
    if (!await askAction(`Update ${detail.account.displayName}’s membership?`, preview, "Save membership", { danger: false }) ||
        plexManager.detail !== detail) return;
    plexMessage("Saving membership…");
    try {
      plexManager.detail = await plexRequest("billing", { action: "save_plan", userId: plexManager.detail.account.id, tierId: els.plexTier.value, accessStatus: els.plexAccess.value, startsOn: els.plexStartsOn.value, nextDueOn: els.plexNextDueOn.value });
      await loadPlexManager(); renderPlexDetail(); plexMessage("Membership saved.");
    } catch (error) { plexMessage(error.message, true); }
  }

  async function submitPlexPayment() {
    plexMessage("Recording payment…");
    try {
      const editing = plexManager.editingPaymentId;
      if (editing) {
        const detail = plexManager.detail;
        const original = detail.billing.payments.find(payment => payment.id === editing);
        if (!original) return plexMessage("Refresh the payment history before editing.", true);
        const preview = `${detail.account.displayName} · ${plexMoney(original.amountMinor, original.currency)} → ${plexMoney(Math.round(els.plexAmount.value * 100), original.currency)} · ${els.plexReceivedOn.value}\nThis updates the existing payment. No new payment is added.`;
        if (!await askAction("Correct payment?", preview, "Save correction", { danger: false }) || detail !== plexManager.detail)
          return plexMessage();
      }
      plexManager.detail = await plexRequest("billing", editing ? { action: "update_payment", userId: plexManager.detail.account.id, paymentId: editing, amountMinor: Math.round(Number(els.plexAmount.value) * 100), method: els.plexMethod.value, receivedOn: els.plexReceivedOn.value, reference: els.plexReference.value.trim() } : { action: "record_payment", userId: plexManager.detail.account.id, amountMinor: Math.round(Number(els.plexAmount.value) * 100), coverageMonths: Number(els.plexMonths.value), method: els.plexMethod.value, receivedOn: els.plexReceivedOn.value, reference: els.plexReference.value.trim() });
      resetPlexPaymentEditor();
      await loadPlexManager(); renderPlexDetail(); plexMessage(editing ? "Payment updated." : "Payment recorded.");
    } catch (error) { plexMessage(error.message, true); }
  }

  function resetPlexPaymentEditor() {
    plexManager.editingPaymentId = null;
    els.plexPaymentForm.reset();
    els.plexReference.readOnly = false;
    els.plexReceivedOn.value = plexToday();
    updatePlexMethodPicker();
    els.plexMonthsLabel.classList.remove("hidden");
    els.plexPaymentFormTitle.textContent = "Record payment";
    els.plexPaymentSubmitText.textContent = "Record payment";
    els.plexCancelPaymentEdit.classList.add("hidden");
  }

  async function handlePlexPaymentAction(event) {
    const button = event.target.closest("[data-plex-payment-action]");
    if (!button || !plexManager.detail) return;
    const payment = plexManager.detail.billing.payments.find((item) => item.id === button.dataset.paymentId);
    if (!payment) return;
    if (button.dataset.plexPaymentAction === "edit") {
      plexManager.editingPaymentId = payment.id;
      els.plexAmount.value = (Number(payment.amountMinor) / 100).toFixed(2);
      els.plexMethod.value = payment.method || "bank_transfer";
      els.plexReceivedOn.value = plexDateInput(payment.receivedAt);
      els.plexReference.value = payment.reference || "";
      els.plexReference.readOnly = Boolean(payment.reference?.startsWith("SP-"));
      updatePlexMethodPicker();
      showMemberView("plexPaymentForm");
      els.plexMonthsLabel.classList.add("hidden");
      els.plexPaymentFormTitle.textContent = "Edit payment";
      els.plexPaymentSubmitText.textContent = "Save changes";
      els.plexCancelPaymentEdit.classList.remove("hidden");
      els.plexAmount.focus();
      refreshIcons();
      return;
    }
    const member = plexManager.detail.account;
    if (!await askAction("Void payment?", `This voids ${plexMoney(payment.amountMinor, payment.currency)} and recalculates the balance for ${member.displayName}.`, "Void payment")) return;
    if (plexManager.detail?.account !== member) return;
    plexMessage("Removing payment…");
    try {
      plexManager.detail = await plexRequest("billing", { action: "void_payment", userId: plexManager.detail.account.id, paymentId: payment.id });
      await loadPlexManager(); renderPlexDetail(); plexMessage("Payment removed.");
    } catch (error) { plexMessage(error.message, true); }
  }

  function renderAccount() {
    const account = state.account;
    els.signOutGoogle.classList.toggle("hidden", !account);

    if (account) {
      els.accountName.textContent = account.name || "Google account";
      els.accountEmail.textContent = account.email || "Signed in with Google";
      els.accountAvatar.innerHTML = account.picture
        ? `<img src="${escapeHtml(account.picture)}" alt="" />`
        : '<i data-lucide="user"></i>';
      return;
    }

    els.accountName.textContent = "Google sync";
    els.accountEmail.textContent = "Not signed in · This device only";
    els.accountAvatar.innerHTML = '<i data-lucide="refresh-cw"></i>';
  }

  function handleLogAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "edit-entry") editEntry(button.dataset.id);
  }

  function handleCompanyAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "remove-company") {
      const index = [...els.companiesList.querySelectorAll("button")].indexOf(button);
      removeCompany(button.dataset.company);
      const buttons = els.companiesList.querySelectorAll("button:enabled");
      (buttons[index] || buttons[index - 1] || els.newCompanyName).focus();
    }
  }

  function handleCompanyChange(event) {
    const select = event.target.closest('select[data-action="set-company-color"]');
    if (!select) return;
    const index = [...els.companiesList.querySelectorAll("select")].indexOf(select);
    setCompanyColor(select.dataset.company, select.value);
    els.companiesList.querySelectorAll("select")[index]?.focus({ preventScroll: true });
  }

  function handleCalendarAction(event) {
    const button = event.target.closest("button[data-date]");
    if (!button) return;
    selectCalendarDay(button.dataset.date);
  }

  function handleHistoryAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const invoice = state.invoices.find((item) => item.id === button.dataset.id);
    if (!invoice) return;

    if (button.dataset.action === "download-pdf" || button.dataset.action === "download-word") {
      void downloadInvoice(invoice, button);
      return;
    }
    if (button.dataset.action === "receipt") openReceipt(invoice);
    if (button.dataset.action === "mark-paid") setReceived(invoice, invoiceReceipt(invoice).total);
    if (button.dataset.action === "mark-unpaid") setReceived(invoice, invoice.receiptChanges?.at(-1)?.before || 0);
    if (button.dataset.action === "return-invoice") returnInvoiceToLog(invoice);
  }

  function invoiceReceipt(invoice) {
    const total = Math.round(asNumber(invoice.total) * 100);
    const legacyPaid = invoice.status === "paid" || Boolean(invoice.paidAt);
    const received = Number.isSafeInteger(invoice.receivedMinor) && invoice.receivedMinor >= 0 && invoice.receivedMinor <= total
      ? invoice.receivedMinor : legacyPaid ? total : 0;
    const balance = total - received;
    const status = !balance && (total || legacyPaid) ? "paid" : received ? "part-paid" : "unpaid";
    const label = { paid: "Paid", "part-paid": "Part-paid", unpaid: "Unpaid" }[status];
    return { total, received, balance, label, status };
  }

  function invoiceIsPaid(invoice) {
    return invoiceReceipt(invoice).status === "paid";
  }

  function invoiceExportLabel(invoice) {
    const { received, balance } = invoiceReceipt(invoice);
    return received ? `INVOICE TOTAL   /   Received ${plainMoney(received / 100, invoice.currency)}   /   Due ${plainMoney(balance / 100, invoice.currency)}` : "TOTAL AMOUNT DUE";
  }

  let receiptInvoice;
  function openReceipt(invoice) {
    receiptInvoice = invoice;
    const { received, total } = invoiceReceipt(invoice);
    field("receiptInvoice").textContent = `Invoice ${invoice.number} · ${invoiceCompanyName(invoice)} · ${money(invoice.total, invoice.currency)}`;
    field("receivedTotal").max = (total / 100).toFixed(2);
    field("receivedTotal").value = (received / 100).toFixed(2);
    previewReceipt();
    field("receiptDialog").showModal();
    field("receivedTotal").select();
  }

  function previewReceipt() {
    const input = field("receivedTotal");
    const { total } = invoiceReceipt(receiptInvoice);
    const balance = total - Math.round(input.valueAsNumber * 100);
    field("remainingTotal").textContent = input.validity.valid
      ? `${money(balance / 100, receiptInvoice.currency)} remaining`
      : "Enter an amount from zero to the invoice total.";
  }

  function setReceived(invoice, amount) {
    const { received, total } = invoiceReceipt(invoice);
    if (!state.invoices.includes(invoice) || !Number.isSafeInteger(amount) || amount < 0 || amount > total) return;
    if (received === amount) return field("receiptDialog").close();
    invoice.receivedMinor = amount;
    invoice.status = invoiceReceipt(invoice).status;
    invoice.paidAt = invoice.status === "paid" ? todayIso() : "";
    (invoice.receiptChanges ??= []).push({ before: received, after: amount, at: new Date().toISOString() });
    if (!saveState()) {
      receiptInvoice = state.invoices.find(item => item.id === invoice.id);
      return;
    }
    field("receiptDialog").close();
    render();
    showToast(`Invoice ${invoice.number} · ${invoiceReceipt(invoice).label}`);
  }

  async function returnInvoiceToLog(invoice) {
    const paidWarning = invoiceIsPaid(invoice) ? "This invoice is marked paid. " :
      invoiceReceipt(invoice).received ? "This invoice is part-paid. " : "";
    const historyWarning = invoice.receiptChanges?.length ? " The recorded amounts and corrections will also be removed." : "";
    const confirmed = await askAction(
      `Return invoice ${invoice.number} to the log?`,
      `${paidWarning}This removes it from invoice history and restores its entries to your work log.${historyWarning}`,
      "Return to log", { danger: false }
    );
    if (!confirmed || !state.invoices.includes(invoice)) return;

    const restoredEntries = sortedEntries(invoice.entries).map((entry) => ({
      ...entry,
      id: uid(),
      hourlyRate: entryIsFixed(entry) ? undefined : entry.hourlyRate || invoice.rate,
      restoredFromInvoice: invoice.id,
      restoredAt: new Date().toISOString(),
    }));

    selectWorkView("log");
    state.entries = [...state.entries, ...restoredEntries];
    state.invoices = state.invoices.filter((item) => item.id !== invoice.id);

    if (String(state.settings.nextInvoiceNumber || "").trim() === incrementInvoiceNumber(invoice.number)) {
      state.settings.nextInvoiceNumber = String(invoice.number);
    }

    if (!saveState()) return;
    resetEntryForm();
    syncFormsFromState();
    render();
    showToast(`Invoice ${invoice.number} returned to the current log.`);
  }

  // Load only the format the user asks for, sharing one request across invoices.
  const invoiceTools = {
    "download-pdf": {
      url: "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
      ready: () => window.jspdf?.jsPDF, save: exportInvoicePdf, label: "PDF"
    },
    "download-word": {
      url: "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
      ready: () => window.JSZip, save: exportInvoiceWord, label: "Word"
    }
  };

  function requestInvoiceTool(tool) {
    const script = document.createElement("script");
    script.crossOrigin = "anonymous";
    script.src = tool.url;
    let timeout;
    return new Promise((resolve, reject) => {
      timeout = setTimeout(reject, 15000);
      script.onload = () => tool.ready() ? resolve() : reject();
      script.onerror = reject;
      document.head.append(script);
    }).finally(() => {
      clearTimeout(timeout);
      script.remove();
      tool.pending = null;
    });
  }

  async function downloadInvoice(invoice, button) {
    if (!invoiceHasDailyWage(invoice)) return;
    const tool = invoiceTools[button.dataset.action];
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      if (!tool.ready()) {
        showToast(`Preparing ${tool.label} download…`);
        tool.pending ??= requestInvoiceTool(tool);
        await tool.pending;
      }
      if (state.invoices.includes(invoice)) await tool.save(invoice);
    } catch {
      showToast(`Couldn’t download the ${tool.label} file. Check your connection and try again.`);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }

  function exportInvoicePdf(invoice) {
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    const margin = 54;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const details = invoice.details || {};
    const teal = [22, 117, 107];
    const tealDark = [13, 81, 74];
    const mint = [230, 245, 239];
    const line = [215, 226, 222];
    const ink = [23, 33, 31];
    const muted = [99, 113, 109];
    const contentWidth = pageWidth - margin * 2;
    const companyName = invoiceCompanyName(invoice);
    const paid = invoiceIsPaid(invoice);
    let y = 58;

    doc.setFillColor(...teal);
    doc.rect(0, 0, pageWidth, 12, "F");

    doc.setTextColor(...ink);
    doc.setFont("times", "bold");
    doc.setFontSize(25);
    const businessLines = doc.splitTextToSize(details.businessName || details.yourName || "", contentWidth - 180);
    doc.text(businessLines, margin, y);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(...tealDark);
    doc.text("INVOICE", pageWidth - margin, y, { align: "right" });
    doc.setFontSize(10);
    doc.setTextColor(...muted);
    doc.text(`No. ${invoice.number}`, pageWidth - margin, y + 18, { align: "right" });
    if (paid) {
      doc.setFillColor(...mint);
      doc.setDrawColor(...teal);
      doc.roundedRect(pageWidth - margin - 112, y + 30, 112, 24, 6, 6, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...tealDark);
      doc.text(invoice.paidAt ? `PAID ${formatShortDate(invoice.paidAt)}` : "PAID", pageWidth - margin - 56, y + 46, {
        align: "center",
      });
    }

    y += Math.max(54, businessLines.length * 24 + 20);
    doc.setDrawColor(...line);
    doc.line(margin, y, pageWidth - margin, y);
    y += 26;

    const cardGap = 10;
    const cardWidth = (contentWidth - cardGap * 2) / 3;
    drawPdfInfoCard(doc, margin, y, cardWidth, "Invoice Date", formatInvoiceDate(invoice.date), muted, ink);
    drawPdfInfoCard(doc, margin + cardWidth + cardGap, y, cardWidth, "Company", companyName, muted, ink);
    drawPdfInfoCard(doc, margin + (cardWidth + cardGap) * 2, y, cardWidth, "Work Period", `${formatShortDate(invoice.periodStart)} to ${formatShortDate(invoice.periodEnd)}`, muted, ink);
    y += 74;

    doc.setFillColor(...mint);
    doc.setDrawColor(182, 214, 206);
    doc.roundedRect(margin, y, contentWidth, 78, 8, 8, "FD");
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(invoiceExportLabel(invoice), margin + 18, y + 24, { maxWidth: contentWidth - 150 });
    doc.setTextColor(...tealDark);
    doc.setFontSize(25);
    doc.text(plainMoney(invoice.total, invoice.currency), margin + 18, y + 55);
    doc.setTextColor(...ink);
    doc.setFontSize(11);
    doc.text(invoiceWorkDaysLabel(invoice), pageWidth - margin - 18, y + 32, { align: "right" });
    doc.setTextColor(...muted);
    doc.text(companyName, pageWidth - margin - 18, y + 52, { align: "right" });
    y += 108;

    doc.setFillColor(249, 251, 251);
    doc.setDrawColor(...line);
    doc.roundedRect(margin, y, contentWidth, 84, 8, 8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...ink);
    doc.text("Payment Details", margin + 16, y + 24);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(...muted);
    doc.text(`Name: ${details.bankName || details.yourName || ""}`, margin + 16, y + 45);
    doc.text(`Account Number: ${details.accountNumber || ""}`, margin + 16, y + 63);
    doc.text(`Sort Code: ${details.sortCode || ""}`, margin + 260, y + 63);
    y += 114;
    if (y > pageHeight - 110) {
      doc.addPage();
      y = 72;
    }
    doc.setDrawColor(...line);
    doc.line(margin, y, pageWidth - margin, y);
    y += 26;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...ink);
    doc.text(invoice.note || "Thank you for your business", margin, y);
    y += 42;
    doc.text(details.yourName || details.bankName || "", margin, y);

    doc.save(`${invoiceFileName(invoice)}.pdf`);
    showToast(`Invoice ${invoice.number} PDF downloaded.`);
  }

  function drawPdfInfoCard(doc, x, y, width, label, value, muted, ink) {
    doc.setFillColor(249, 251, 251);
    doc.setDrawColor(215, 226, 222);
    doc.roundedRect(x, y, width, 56, 8, 8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text(label.toUpperCase(), x + 14, y + 20);
    doc.setFontSize(12);
    doc.setTextColor(...ink);
    doc.text(doc.splitTextToSize(value, width - 28).slice(0, 2), x + 14, y + 40);
  }

  async function exportInvoiceWord(invoice) {
    try {
      const blob = await createInvoiceDocx(invoice);
      downloadGeneratedBlob(`${invoiceFileName(invoice)}.docx`, blob);
      showToast(`Invoice ${invoice.number} Word document downloaded.`);
    } catch (error) {
      showToast("Could not create the Word document.");
    }
  }

  async function createInvoiceDocx(invoice) {
    const zip = new window.JSZip();

    zip.file("[Content_Types].xml", docxContentTypesXml());
    zip.folder("_rels").file(".rels", docxPackageRelationshipsXml());
    zip.folder("docProps").file("core.xml", docxCorePropertiesXml(invoice));
    zip.folder("docProps").file("app.xml", docxAppPropertiesXml());

    const word = zip.folder("word");
    word.file("document.xml", docxDocumentXml(invoice));
    word.file("styles.xml", docxStylesXml());
    word.folder("_rels").file("document.xml.rels", docxDocumentRelationshipsXml());

    return zip.generateAsync({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  }

  function docxDocumentXml(invoice) {
    const details = invoice.details || {};
    const paid = invoiceIsPaid(invoice);
    const companyName = invoiceCompanyName(invoice);
    const period = `${formatShortDate(invoice.periodStart)} to ${formatShortDate(invoice.periodEnd)}`;
    const paidText = paid ? `PAID${invoice.paidAt ? ` ${formatShortDate(invoice.paidAt)}` : ""}` : "";

    const body = [
      docxTable([
        [
          docxCell([docxParagraph(details.businessName || details.yourName || "", { bold: true, size: 54, font: "Cambria" })], 6500, { border: "none" }),
          docxCell(
            [
              docxParagraph("INVOICE", { align: "right", bold: true, color: "0D514A", size: 44 }),
              docxParagraph(`No. ${invoice.number}`, { align: "right", bold: true, color: "63716D", size: 20 }),
              paidText ? docxParagraph(paidText, { align: "right", bold: true, color: "0D514A", size: 20 }) : "",
            ],
            2900,
            { border: "none" }
          ),
        ],
      ]),
      docxParagraph("", { after: 160 }),
      docxTable([
        [
          docxCell(
            [docxParagraph("INVOICE DATE", { bold: true, color: "63716D", size: 18 }), docxParagraph(formatInvoiceDate(invoice.date), { bold: true, size: 24 })],
            3134,
            { shading: "F9FBFB" }
          ),
          docxCell(
            [docxParagraph("COMPANY", { bold: true, color: "63716D", size: 18 }), docxParagraph(companyName, { bold: true, size: 24 })],
            3133,
            { shading: "F9FBFB" }
          ),
          docxCell(
            [docxParagraph("WORK PERIOD", { bold: true, color: "63716D", size: 18 }), docxParagraph(period, { bold: true, size: 24 })],
            3133,
            { shading: "F9FBFB" }
          ),
        ],
      ]),
      docxParagraph("", { after: 180 }),
      docxTable([
        [
          docxCell(
            [docxParagraph(invoiceExportLabel(invoice), { bold: true, color: "63716D", size: 18 }), docxParagraph(plainMoney(invoice.total, invoice.currency), { bold: true, color: "0D514A", size: 48 })],
            4700,
            { shading: "E6F5EF", borderColor: "B6D6CE" }
          ),
          docxCell(
            [
              docxParagraph(invoiceWorkDaysLabel(invoice), { align: "right", bold: true, size: 22 }),
              docxParagraph(companyName, { align: "right", bold: true, size: 22 }),
            ],
            4700,
            { shading: "E6F5EF", borderColor: "B6D6CE" }
          ),
        ],
      ]),
      docxParagraph("", { after: 180 }),
      docxTable([
        [
          docxCell(
            [
              docxParagraph("PAYMENT DETAILS", { bold: true, color: "63716D", size: 18 }),
              docxParagraph(`Name: ${details.bankName || details.yourName || ""}`, { size: 21 }),
              docxParagraph(`Account Number: ${details.accountNumber || ""}`, { size: 21 }),
              docxParagraph(`Sort Code: ${details.sortCode || ""}`, { size: 21 }),
            ],
            9400,
            { shading: "F9FBFB" }
          ),
        ],
      ]),
      docxParagraph(invoice.note || "Thank you for your business", { bold: true, size: 22, before: 360, after: 320 }),
      docxParagraph(details.yourName || details.bankName || "", { bold: true, size: 22 }),
      docxSectionProperties(),
    ].join("");

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:body>${body}</w:body>
      </w:document>`;
  }

  function docxTable(rows) {
    return `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="9400" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="DFE7E4"/>
        </w:tblBorders>
      </w:tblPr>
      ${rows.map((row) => `<w:tr>${row.join("")}</w:tr>`).join("")}
    </w:tbl>`;
  }

  function docxCell(content, width, options = {}) {
    const borderColor = options.borderColor || "DFE7E4";
    const borders =
      options.border === "none"
        ? `<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>`
        : `<w:tcBorders><w:top w:val="single" w:sz="4" w:color="${borderColor}"/><w:left w:val="single" w:sz="4" w:color="${borderColor}"/><w:bottom w:val="single" w:sz="4" w:color="${borderColor}"/><w:right w:val="single" w:sz="4" w:color="${borderColor}"/></w:tcBorders>`;

    return `<w:tc>
      <w:tcPr>
        <w:tcW w:w="${width}" w:type="dxa"/>
        ${options.shading ? `<w:shd w:fill="${options.shading}"/>` : ""}
        ${borders}
        <w:tcMar><w:top w:w="120" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tcMar>
      </w:tcPr>
      ${content.filter(Boolean).join("")}
    </w:tc>`;
  }

  function docxParagraph(text, options = {}) {
    const paragraphProps = [
      options.align ? `<w:jc w:val="${options.align}"/>` : "",
      options.before || options.after ? `<w:spacing w:before="${options.before || 0}" w:after="${options.after || 0}"/>` : "",
    ]
      .filter(Boolean)
      .join("");
    const runProps = [
      options.bold ? "<w:b/>" : "",
      options.color ? `<w:color w:val="${options.color}"/>` : "",
      options.size ? `<w:sz w:val="${options.size}"/>` : "",
      options.font ? `<w:rFonts w:ascii="${xmlEscape(options.font)}" w:hAnsi="${xmlEscape(options.font)}"/>` : "",
    ]
      .filter(Boolean)
      .join("");

    return `<w:p>
      ${paragraphProps ? `<w:pPr>${paragraphProps}</w:pPr>` : ""}
      <w:r>${runProps ? `<w:rPr>${runProps}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>
    </w:p>`;
  }

  function docxSectionProperties() {
    return `<w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="980" w:right="980" w:bottom="980" w:left="980" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>`;
  }

  function docxContentTypesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
        <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
        <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
        <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
      </Types>`;
  }

  function docxPackageRelationshipsXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
        <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
      </Relationships>`;
  }

  function docxDocumentRelationshipsXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
      </Relationships>`;
  }

  function docxCorePropertiesXml(invoice) {
    const now = new Date().toISOString();
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
        <dc:title>${xmlEscape(invoiceFileName(invoice))}</dc:title>
        <dc:creator>Simply Pay</dc:creator>
        <cp:lastModifiedBy>Simply Pay</cp:lastModifiedBy>
        <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
        <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
      </cp:coreProperties>`;
  }

  function docxAppPropertiesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
        <Application>Simply Pay</Application>
      </Properties>`;
  }

  function docxStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:docDefaults>
          <w:rPrDefault>
            <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="17211F"/></w:rPr>
          </w:rPrDefault>
          <w:pPrDefault>
            <w:pPr><w:spacing w:after="80"/></w:pPr>
          </w:pPrDefault>
        </w:docDefaults>
      </w:styles>`;
  }

  function xmlEscape(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&apos;");
  }

  function invoiceFileName(invoice) {
    const name = invoice.details?.yourName || invoice.details?.bankName || "Invoice";
    return sanitizeFileName(`Invoice ${invoice.number} ${invoiceCompanyName(invoice)} ${name}`);
  }

  function downloadBlob(filename, content, type) {
    const blob = new Blob([content], { type });
    downloadGeneratedBlob(filename, blob);
  }

  function downloadGeneratedBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function shouldPrepareGoogleSignIn() {
    return activeProduct !== "plexpoint" && (!state.account || accountSyncReady === false);
  }

  function scheduleGoogleSignIn() {
    if (!shouldPrepareGoogleSignIn()) return;
    window.clearTimeout(googleRenderTimer);
    googleRenderTimer = window.setTimeout(renderGoogleSignIn, 80);
  }

  function googleButtonWidth() {
    return Math.max(200, Math.min(320, els.googleAccountSection.clientWidth || window.innerWidth - 56));
  }

  function renderGoogleSignIn() {
    const clientId = state.settings.googleClientId.trim();
    if (!clientId) {
      lastRenderedGoogleClientId = "";
      lastTokenClientId = "";
      googleTokenClient = null;
      els.googleButton.innerHTML = "";
      els.googleButton.classList.remove("hidden");
      els.syncNowGoogle.classList.add("hidden");
      els.googleStatus.textContent = "Google sign-in is ready once a Client ID is saved.";
      return;
    }

    if (!window.google?.accounts?.id) {
      els.googleStatus.textContent = document.readyState === "complete"
        ? "Google sign-in is unavailable. Check your connection and reload Simply Pay."
        : "Google sign-in is loading…";
      return;
    }

    setupGoogleTokenClient(clientId);
    const signedIn = Boolean(state.account) && accountSyncReady !== false;
    els.syncNowGoogle.classList.toggle("hidden", !signedIn);
    els.googleButton.classList.toggle("hidden", signedIn);

    if (signedIn) {
      els.googleButton.innerHTML = "";
      updateGoogleStatus();
      refreshGoogleDataOnArrival();
      return;
    }

    const width = googleButtonWidth();
    const refitting = lastRenderedGoogleClientId === clientId && els.googleButton.childElementCount > 0;
    if (refitting && lastGoogleButtonWidth === width) {
      updateGoogleStatus();
      refreshGoogleDataOnArrival();
      return;
    }

    try {
      els.googleButton.innerHTML = "";
      if (!refitting) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredential,
          auto_select: true,
        });
      }
      window.google.accounts.id.renderButton(els.googleButton, {
        theme: "outline",
        size: "large",
        type: "standard",
        shape: "pill",
        text: "signin_with",
        width,
      });
      lastRenderedGoogleClientId = clientId;
      lastGoogleButtonWidth = width;
      updateGoogleStatus();
      if (!refitting && state.account && accountSyncReady === false) window.google.accounts.id.prompt();
    } catch (error) {
      lastRenderedGoogleClientId = "";
      els.googleStatus.textContent = "Google sign-in could not start with that Client ID.";
    }
  }

  function refreshGoogleDataOnArrival() {
    if (activeProduct === "plexpoint" || !state.account || arrivalGoogleRefreshRequested) return;
    arrivalGoogleRefreshRequested = true;
    void pullAccountSave();
  }

  function updateGoogleStatus(message) {
    if (message) {
      els.googleStatus.textContent = message;
      return;
    }

    if (window.location.protocol === "file:") {
      els.googleStatus.textContent = "Google sync needs the app opened from http://localhost or HTTPS.";
      return;
    }

    if (dotsSyncPaused) {
      els.googleStatus.textContent = "Sync paused. Choose Sync now to review the debt conflict.";
      return;
    }
    if (state.account && accountSyncReady) {
      els.googleStatus.textContent = lastGoogleSyncAt
        ? `Automatic Google account sync is on. Last checked ${formatSyncTime(lastGoogleSyncAt)}.`
        : "Automatic Google account sync is on.";
      return;
    }

    els.googleStatus.textContent = state.account
      ? "Reconnect Google once to turn automatic sync back on."
      : "Sign in to sync across your devices.";
  }

  function setupGoogleTokenClient(clientId) {
    if (!window.google?.accounts?.oauth2 || lastTokenClientId === clientId) return Boolean(googleTokenClient);

    googleAccessToken = "";
    googleTokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: handleGoogleTokenResponse,
      error_callback: () => {
        if (googleTokenRequest) {
          googleTokenRequest.reject(new Error("Google permission was not completed."));
          googleTokenRequest = null;
        }
      },
    });
    lastTokenClientId = clientId;
    return true;
  }

  async function handleGoogleCredential(response) {
    try {
      googleIdCredential = response.credential || "";
      const profile = decodeJwtPayload(response.credential);
      state.account = {
        provider: "google",
        sub: profile.sub || "",
        name: profile.name || "",
        email: profile.email || "",
        picture: profile.picture || "",
        signedInAt: new Date().toISOString(),
      };

      if (!state.settings.yourName && state.account.name) {
        state.settings.yourName = state.account.name;
      }
      if (!state.settings.businessContact && state.account.email) {
        state.settings.businessContact = state.account.email;
      }

      saveState({ touch: false, queueSync: false });
      syncFormsFromState();
      await connectGoogleDriveSync(false);
      const pulled = await pullAccountSave();
      const synced = pulled === null ? await syncAccountSave() : pulled;
      render();
      if (activeProduct === "money-owed") updateDotsStatus();
      showToast(synced ? "Signed in. Automatic sync is on." : "Google signed in, but automatic sync could not start.");
    } catch (error) {
      showToast("Google sign-in could not be completed.");
    }
  }

  function handleGoogleTokenResponse(response) {
    if (response?.error) {
      if (googleTokenRequest) {
        googleTokenRequest.reject(new Error(response.error));
        googleTokenRequest = null;
      }
      return;
    }

    googleAccessToken = response.access_token || "";
    if (googleTokenRequest) {
      googleTokenRequest.resolve(googleAccessToken);
      googleTokenRequest = null;
    }
  }

  function requestGoogleDriveAccess(prompt = "") {
    const clientId = state.settings.googleClientId.trim();
    if (!clientId) return Promise.reject(new Error("Missing Google Client ID."));
    if (!setupGoogleTokenClient(clientId)) return Promise.reject(new Error("Google tools are still loading."));

    return new Promise((resolve, reject) => {
      googleTokenRequest = { resolve, reject };
      googleTokenClient.requestAccessToken({ prompt });
    });
  }

  async function connectGoogleDriveSync(interactive = false) {
    if (window.location.protocol === "file:") {
      updateGoogleStatus("Google sync needs the app opened from http://localhost or HTTPS.");
      return;
    }

    try {
      updateGoogleStatus("Connecting Google Drive sync...");
      await requestGoogleDriveAccess(interactive ? "consent" : "none");
      await pullThenPushGoogleSave();
      updateGoogleStatus();
      return true;
    } catch (error) {
      googleAccessToken = "";
      updateGoogleStatus("Google Drive sync could not connect. Check the Client ID origin and Drive API, then try Sync now.");
      return false;
    }
  }

  function queueCloudSync(delayMs = 0) {
    if (!state.account || applyingCloudState) return;

    window.clearTimeout(cloudSyncTimer);
    cloudSyncTimer = window.setTimeout(() => {
      syncGoogleAutomatically().catch(() => {
        updateGoogleStatus("Automatic sync is waiting for Google sign-in on this device.");
      });
    }, Math.max(0, delayMs));
  }

  async function syncGoogleAutomatically() {
    if (!state.account || applyingCloudState) return false;
    return syncAccountSave();
  }

  async function syncAccountSave(forceCredential = false) {
    if (!state.account || applyingCloudState || dotsSyncPaused) return false;
    if (accountSyncing) {
      accountSyncPending = true;
      return false;
    }

    accountSyncing = true;
    updateGoogleStatus("Syncing…");
    try {
      const headers = { "Content-Type": "application/json" };
      if (googleIdCredential && (forceCredential || !accountSyncReady)) headers.Authorization = `Bearer ${googleIdCredential}`;
      const body = JSON.stringify({ state, updatedAt: state.updatedAt });
      let response = await fetch("/api/sync", {
        method: "POST",
        credentials: "same-origin",
        headers,
        body,
      });

      if (response.status === 401 && !forceCredential && googleIdCredential) {
        response = await fetch("/api/sync", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${googleIdCredential}` },
          body,
        });
      }

      if (response.status === 401) {
        accountSyncReady = false;
        updateGoogleStatus();
        scheduleGoogleSignIn();
        return false;
      }
      if (!response.ok) throw new Error(`Automatic sync failed (${response.status}).`);

      const data = await response.json();
      if (!data.state) throw new Error("Missing sync acknowledgement.");
      const remoteState = normalizeRemoteState(data.state);
      if (remoteState.agentRevision && remoteState.agentRevision !== state.agentRevision &&
          Date.parse(state.updatedAt) >= Date.parse(remoteState.updatedAt)) {
        if (!await resolveDotsConflict(remoteState)) return false;
        accountSyncPending = true;
        return false;
      }
      if (shouldUseRemoteState(remoteState)) applyRemoteState(remoteState);
      accountSyncReady = true;
      if (accountSyncPending || state.updatedAt !== remoteState.updatedAt) {
        updateGoogleStatus("Waiting for sync confirmation.");
        return false;
      }
      lastGoogleSyncAt = new Date().toISOString();
      updateGoogleStatus();
      return true;
    } catch (error) {
      accountSyncReady = false;
      updateGoogleStatus("Automatic sync could not connect. It will retry when the app is active.");
      return false;
    } finally {
      accountSyncing = false;
      if (accountSyncPending) {
        accountSyncPending = false;
        queueCloudSync(100);
      }
    }
  }

  async function pullAccountSave() {
    if (!state.account || applyingCloudState) return false;
    try {
      const headers = {};
      if (googleIdCredential && !accountSyncReady) headers.Authorization = `Bearer ${googleIdCredential}`;
      const response = await fetch("/api/sync", {
        method: "GET",
        credentials: "same-origin",
        headers,
      });

      if (response.status === 401) {
        accountSyncReady = false;
        updateGoogleStatus();
        scheduleGoogleSignIn();
        return false;
      }
      if (!response.ok) throw new Error(`Automatic sync failed (${response.status}).`);

      const data = await response.json();
      accountSyncReady = true;
      if (!data.state) {
        updateGoogleStatus();
        return null;
      }

      const remoteState = normalizeRemoteState(data.state);
      if (shouldUseRemoteState(remoteState)) applyRemoteState(remoteState);
      lastGoogleSyncAt = new Date().toISOString();
      updateGoogleStatus();
      return true;
    } catch (error) {
      accountSyncReady = false;
      updateGoogleStatus("Automatic sync could not connect. It will retry when the app is active.");
      return false;
    }
  }

  async function ensureGoogleAccessToken() {
    if (googleAccessToken) return true;
    if (!state.account) return false;

    if (window.location.protocol === "file:") {
      updateGoogleStatus("Google sync needs the app opened from http://localhost or HTTPS.");
      return false;
    }

    if (!window.google?.accounts?.oauth2) {
      updateGoogleStatus("Google sync will start when Google finishes loading.");
      return false;
    }

    if (!cloudReconnectPromise) {
      cloudReconnectPromise = requestGoogleDriveAccess("none")
        .then(() => Boolean(googleAccessToken))
        .catch(() => {
          updateGoogleStatus("Google needs Drive permission again. Click Sync now.");
          return false;
        })
        .finally(() => {
          cloudReconnectPromise = null;
        });
    }

    return cloudReconnectPromise;
  }

  async function pushGoogleSaveWithReconnect(retry = true) {
    const hasAccess = await ensureGoogleAccessToken();
    if (!hasAccess) return;

    try {
      await pushGoogleSave();
    } catch (error) {
      if (retry && state.account && !googleAccessToken) {
        const refreshed = await ensureGoogleAccessToken();
        if (refreshed) {
          await pushGoogleSaveWithReconnect(false);
          return;
        }
      }
      throw error;
    }
  }

  async function pullThenPushGoogleSave() {
    const file = await findGoogleSaveFile();
    googleDriveFileId = file?.id || "";

    if (file?.id) {
      const remotePayload = await downloadGoogleSave(file.id);
      const remoteState = normalizeRemoteState(remotePayload);
      if (shouldUseRemoteState(remoteState)) {
        applyRemoteState(remoteState);
        lastGoogleSyncAt = new Date().toISOString();
        showToast("Loaded your Google save.");
        return;
      }
    }

    await pushGoogleSave();
  }

  async function pushGoogleSave() {
    if (!googleAccessToken || !state.account) return;
    if (cloudSyncing) {
      cloudSyncPending = true;
      return;
    }

    cloudSyncing = true;
    try {
      const fileId = googleDriveFileId || (await findGoogleSaveFile())?.id || "";
      if (fileId) {
        googleDriveFileId = fileId;
        await uploadGoogleSave(fileId);
      } else {
        const created = await createGoogleSave();
        googleDriveFileId = created.id || "";
      }
      lastGoogleSyncAt = new Date().toISOString();
      updateGoogleStatus();
    } finally {
      cloudSyncing = false;
      if (cloudSyncPending) {
        cloudSyncPending = false;
        queueCloudSync();
      }
    }
  }

  function normalizeRemoteState(payload) {
    const remote = payload?.state && typeof payload.state === "object" ? payload.state : payload;
    return normalizeState(remote || {});
  }

  function shouldUseRemoteState(remoteState) {
    const remoteTime = Date.parse(remoteState.updatedAt || "");
    const localTime = Date.parse(state.updatedAt || "");
    const remoteHasData = remoteState.entries.length || remoteState.invoices.length || remoteState.plexPayments.length || remoteState.moneyOwed.length;
    const localHasData = state.entries.length || state.invoices.length || state.plexPayments.length || state.moneyOwed.length;

    if (Number.isFinite(remoteTime) && Number.isFinite(localTime)) return remoteTime > localTime;
    if (remoteHasData && !localHasData) return true;
    return Number.isFinite(remoteTime) && !Number.isFinite(localTime);
  }

  function applyRemoteState(remoteState) {
    field("receiptDialog").close();
    if (field("eventSheet").open) field("eventSheet").close();
    if (field("owedEditor").open || field("moneyOwedDetail").open) {
      field("owedEditor").close();
      field("moneyOwedDetail").close();
      showToast("Records changed. Review the updated balance before continuing.");
    }
    if (els.shiftDialog.open) {
      els.shiftDialog.close();
      showToast("Records changed. Review the updated log before adding work.");
    }
    if (els.invoiceDialog.open) {
      els.invoiceDialog.close();
      showToast("Records changed. Reopen the invoice to review the updated shifts.");
    }
    const currentAccount = state.account;
    applyingCloudState = true;
    state = normalizeState({
      ...remoteState,
      account: currentAccount || remoteState.account,
      settings: remoteState.settings,
    });
    saveState({ touch: false, queueSync: false });
    syncFormsFromState();
    applyingCloudState = false;
    render();
  }

  function googleSavePayload() {
    return {
      app: "hours-log",
      version: 2,
      updatedAt: state.updatedAt || new Date().toISOString(),
      state: {
        entries: state.entries,
        invoices: state.invoices,
        plexPayments: state.plexPayments,
        moneyOwed: state.moneyOwed,
        agentRevision: state.agentRevision,
        invoiceDraft: state.invoiceDraft,
        settings: state.settings,
        account: state.account,
        updatedAt: state.updatedAt || new Date().toISOString(),
      },
    };
  }

  async function findGoogleSaveFile() {
    const query = encodeURIComponent(`name='${GOOGLE_SAVE_FILE_NAME}' and trashed=false`);
    const data = await googleDriveRequest(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=1&fields=files(id,name,modifiedTime)&q=${query}`
    );
    return data.files?.[0] || null;
  }

  async function downloadGoogleSave(fileId) {
    return googleDriveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  }

  async function createGoogleSave() {
    return uploadGoogleSave("", true);
  }

  async function uploadGoogleSave(fileId, create = false) {
    const metadata = create
      ? { name: GOOGLE_SAVE_FILE_NAME, parents: ["appDataFolder"], mimeType: "application/json" }
      : { name: GOOGLE_SAVE_FILE_NAME, mimeType: "application/json" };
    const body = multipartBody(metadata, JSON.stringify(googleSavePayload(), null, 2));
    const url = create
      ? "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime"
      : `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,modifiedTime`;

    return googleDriveRequest(url, {
      method: create ? "POST" : "PATCH",
      headers: { "Content-Type": `multipart/related; boundary=${body.boundary}` },
      body: body.content,
    });
  }

  function multipartBody(metadata, json) {
    const boundary = `hours_log_${Date.now().toString(36)}`;
    const content = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      JSON.stringify(metadata),
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      json,
      `--${boundary}--`,
      "",
    ].join("\r\n");
    return { boundary, content };
  }

  async function googleDriveRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${googleAccessToken}`,
      },
    });

    if (response.status === 401 || response.status === 403) {
      googleAccessToken = "";
      throw new Error("Google permission expired.");
    }
    if (!response.ok) throw new Error(`Google Drive request failed (${response.status}).`);

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  function decodeJwtPayload(token) {
    const payload = String(token || "").split(".")[1];
    if (!payload) throw new Error("Missing token payload");

    const base64 = payload.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const json = decodeURIComponent(
      Array.from(window.atob(padded), (character) => {
        return `%${character.charCodeAt(0).toString(16).padStart(2, "0")}`;
      }).join("")
    );
    return JSON.parse(json);
  }

  async function resolveDotsConflict(remote) {
    const account = state.account?.sub;
    const dialog = owedUI("dotsConflict");
    dotsSyncPaused = true;
    dialog.returnValue = "cancel";
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
    if (account !== state.account?.sub) return false;
    if (dialog.returnValue === "cloud") {
      owedUI("owedEditor").close();
      owedUI("moneyOwedDetail").close();
      state.moneyOwed = remote.moneyOwed;
      state.settings.moneyOwedCurrency = remote.settings.moneyOwedCurrency;
      els.moneyOwedCurrency.value = state.settings.moneyOwedCurrency;
      renderMoneyOwed();
    } else if (dialog.returnValue !== "device") {
      updateGoogleStatus("Sync paused. Choose Sync now to review the debt conflict.");
      return false;
    }
    state.agentRevision = remote.agentRevision;
    dotsSyncPaused = false;
    saveState({ queueSync: false });
    return true;
  }

  async function dotsApi(action) {
    const response = await fetch("/api/agent", {
      method: action ? "POST" : "GET",
      credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Simply-Pay": "dots" },
      body: action ? JSON.stringify({ action, sub: state.account?.sub, request: dotsRequest }) : undefined
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Connection failed.");
    return result;
  }

  async function updateDotsStatus() {
    const status = owedUI("dotsStatus");
    const account = state.account;
    owedUI("dotsConsent").classList.toggle("hidden", !dotsRequest);
    owedUI("dotsDisconnect").classList.add("hidden");
    owedUI("dotsAllow").disabled = !account || dotsBusy;
    if (!account) {
      status.textContent = "Sign in with Google to connect Debt Tracker.";
      return;
    }
    if (dotsRequest) {
      status.textContent = "Request for " + (account.email || account.name || "your Google account");
      return;
    }
    status.textContent = "Checking connection…";
    try {
      const info = await dotsApi();
      if (state.account !== account || dotsBusy) return;
      owedUI("dotsDisconnect").classList.toggle("hidden", !info.connected);
      status.textContent = info.connected
        ? "Connected to Debt Tracker." + (info.last_used ? " Last used " + new Date(info.last_used).toLocaleString() + "." : "")
        : "Disconnected. Start a connection from the Simply Pay plugin in ChatGPT.";
    } catch {
      status.textContent = "Couldn’t check the connection. Check Google sync and reopen Settings.";
    }
  }

  async function manageDots(action) {
    if (dotsBusy) return;
    if (action === "disconnect") {
      const account = state.account?.sub;
      if (!await askAction("Disconnect ChatGPT?", "ChatGPT and your Dot will lose access to Debt Tracker. Your saved records will stay in Simply Pay.", "Disconnect")) return;
      if (!account || state.account?.sub !== account) return;
    }
    if (action === "deny" && !state.account) {
      dotsRequest = null;
      await updateDotsStatus();
      return;
    }
    dotsBusy = true;
    const status = owedUI("dotsStatus");
    const buttons = owedUI("dotsSettings").querySelectorAll("button");
    buttons.forEach(button => { button.disabled = true; });
    try {
      if (action === "allow" && !await syncAccountSave()) {
        status.textContent = "Finish syncing this account, then try again.";
        return;
      }
      const result = await dotsApi(action);
      if (result.redirect) {
        const url = new URL(result.redirect);
        if (url.origin !== "https://chatgpt.com") throw new Error();
        window.location.assign(url.href);
      } else {
        owedUI("dotsDisconnect").classList.add("hidden");
        status.textContent = "Disconnected. ChatGPT no longer has access.";
      }
    } catch {
      status.textContent = "Couldn’t finish. Check Google sync and restart the connection from ChatGPT.";
    } finally {
      dotsBusy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  async function signOutGoogle() {
    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
    await fetch("/api/sync", { method: "DELETE", credentials: "same-origin" }).catch(() => {});
    state.account = null;
    dotsSyncPaused = false;
    googleIdCredential = "";
    googleAccessToken = "";
    googleDriveFileId = "";
    accountSyncReady = false;
    lastGoogleSyncAt = "";
    saveState({ touch: false, queueSync: false });
    render();
    updateDotsStatus();
    showToast("Signed out.");
  }

  async function forceGoogleSync() {
    if (owedUI("dotsConflict").open) return;
    dotsSyncPaused = false;
    const accountSynced = await syncAccountSave();
    if (dotsSyncPaused) return;
    const driveSynced = await connectGoogleDriveSync(true);
    if (driveSynced) await syncAccountSave();
    showToast(accountSynced || driveSynced ? "Sync check complete." : "Check your connection and sign-in, then retry.");
  }

  function applyTheme() {
    const dark = Boolean(state.settings.darkMode);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0f1514" : "#16756b");
  }

  function showSettingsSection(sectionId) {
    const isDebt = activeProduct === "money-owed";
    const isPlex = activeProduct === "plexpoint";
    const needsPlexLogin = isPlex && !plexManager.loaded;
    const page = needsPlexLogin ? "plexAccountSettings" : sectionId;
    els.settingsNav.classList.toggle("hidden", isDebt || needsPlexLogin);
    els.plexpointSettings.classList.toggle("hidden", !isPlex);
    els.settingsForm.classList.toggle("hidden", isPlex);
    const container = isPlex ? els.plexpointSettings : els.settingsForm;
    for (const button of els.settingsNav.querySelectorAll("button")) {
      const id = button.getAttribute("aria-controls");
      button.classList.toggle("hidden", !container.querySelector("#" + id));
      button.setAttribute("aria-pressed", String(id === page));
    }
    for (const section of container.querySelectorAll(".settings-section")) {
      const visible = isDebt ? ["googleAccountSection", "dotsSettings", "debtCurrencySettings"].includes(section.id) : section.id === page;
      section.classList.toggle("hidden", !visible);
    }
    els.settingsContent.scrollTop = 0;
    els.settingsOverlay.scrollTop = 0;
    els.settingsToast.classList.add("hidden");
    if (isDebt || page === "googleAccountSection") renderGoogleSignIn();
    if (isDebt) updateDotsStatus();
    if (page === "plexDemoSettings") void loadPlexDemoStatus();
  }

  function openSettings() {
    els.settingsEyebrow.textContent = activeProduct === "plexpoint" ? "PlexPoint Billing" : els.productTitle.textContent;
    field("settingsLogo").src = els.brandMark.src;
    els.plexManagedSearch.value = "";
    els.settingsOverlay.showModal();
    showSettingsSection(activeProduct === "plexpoint" ? "plexMembersSettings" : "rateSettings");
    if (activeProduct === "plexpoint" && plexManager.loaded) renderManagedPlexUsers();
    refreshIcons();
  }

  function closeSettings() {
    els.settingsOverlay.close();
  }

  // Keep destructive actions explicit, with Cancel focused and Escape safe by default.
  async function askAction(title, message, action, { value, danger = true } = {}) {
    const dialog = els.actionDialog;
    if (actionPending) return null;
    dialog.returnValue = "";
    els.actionTitle.textContent = title;
    els.actionMessage.textContent = message;
    els.actionAccept.textContent = action;
    els.actionAccept.classList.toggle("destructive", danger);
    els.actionField.classList.toggle("hidden", value === undefined);
    els.actionValue.disabled = value === undefined;
    els.actionValue.value = value ?? "";
    els.actionValue.setCustomValidity("");
    dialog.showModal();
    actionPending = true;
    if (value !== undefined) {
      els.actionValue.focus();
      els.actionValue.select();
    }
    await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
    actionPending = false;
    if (dialog.returnValue !== "accept") return null;
    return value === undefined ? true : els.actionValue.value.trim();
  }

  function toggleProductMenu() {
    if (!els.productMenu.classList.contains("hidden")) return closeProductMenu();
    els.productMenu.classList.remove("hidden");
    els.productSwitcher.setAttribute("aria-expanded", "true");
    els.productMenu.querySelector(".active").focus({ preventScroll: true });
  }

  function closeProductMenu() {
    if (els.productMenu.contains(document.activeElement)) els.productSwitcher.focus({ preventScroll: true });
    els.productMenu.classList.add("hidden");
    els.productSwitcher.setAttribute("aria-expanded", "false");
  }

  function moveMenuFocus(event, items, horizontal = false) {
    if (!items.length || event.altKey || event.ctrlKey || event.metaKey) return;
    const index = [...items].indexOf(document.activeElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 };
    if (horizontal) {
      next.ArrowLeft = index - 1;
      next.ArrowRight = index + 1;
    }
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    items[(next[event.key] + items.length) % items.length].focus();
  }

  function selectProduct(product) {
    const isPlexPoint = product === "plexpoint";
    const isMoneyOwed = product === "money-owed";
    if (product !== activeProduct) els.toast.classList.add("hidden");
    activeProduct = product;
    localStorage.setItem(PRODUCT_MODE_KEY, activeProduct);
    els.productTitle.textContent = isPlexPoint ? "PlexPoint" : isMoneyOwed ? "Debt Tracker" : "Shift Logger";
    els.productEyebrow.textContent = "Simply Pay";
    els.brandMark.src = isPlexPoint ? "icons/plexpoint-pay-logo.png?v=5" : isMoneyOwed ? "icons/money-owed-logo.png?v=3" : "icons/work-billing-logo.png?v=5";
    els.brandMark.alt = "";
    els.brandMark.classList.toggle("is-plexpoint", isPlexPoint);
    document.title = "Simply Pay";
    els.workspace.classList.toggle("plexpoint-workspace", isPlexPoint);
    els.billingContent.classList.toggle("hidden", isPlexPoint || isMoneyOwed);
    els.plexpointContent.classList.toggle("hidden", !isPlexPoint);
    els.moneyOwedContent.classList.toggle("hidden", !isMoneyOwed);
    if (isPlexPoint && !plexManager.loaded) loadPlexManager();
    document.body.dataset.product = product;
    if (isMoneyOwed) {
      if (showSettled) setOwedView(false);
      renderMoneyOwed();
    }
    if (product === "simply-pay") {
      scheduleGoogleSignIn();
    }
    if (product === "money-owed" && !state.account) scheduleGoogleSignIn();
    if (!isPlexPoint) refreshGoogleDataOnArrival();
    els.productMenu.querySelectorAll("[data-product]").forEach((item) => {
      const selected = item.dataset.product === product;
      item.classList.toggle("active", selected);
      if (selected) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    closeProductMenu();
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    const toast = els.settingsOverlay.open ? els.settingsToast : els.toast;
    els.toast.classList.add("hidden");
    els.settingsToast.classList.add("hidden");
    toast.textContent = message;
    toast.classList.remove("hidden");
    toastTimer = window.setTimeout(() => toast.classList.add("hidden"), 2400);
  }

  function refreshIcons() {
    for (const icon of document.querySelectorAll("i[data-lucide]")) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const use = document.createElementNS(svg.namespaceURI, "use");
      svg.setAttribute("class", "control-icon " + icon.className);
      svg.setAttribute("aria-hidden", "true");
      use.setAttribute("href", "icons/controls.svg?v=1#" + icon.dataset.lucide);
      svg.append(use);
      icon.replaceWith(svg);
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || window.location.protocol === "file:") return;

    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
      // The app still works normally if install support is unavailable.
    });
  }

  function startAutomaticGoogleSync() {
    const syncWhenActive = () => {
      if (document.visibilityState !== "hidden") void syncGoogleAutomatically();
    };

    window.addEventListener("focus", syncWhenActive);
    window.addEventListener("online", syncWhenActive);
    document.addEventListener("visibilitychange", syncWhenActive);
    window.setInterval(syncWhenActive, 60000);
  }

  function bindEvents() {
    els.entryForm.addEventListener("submit", submitEntry);
    els.entryForm.addEventListener("input", previewShift);
    els.workDate.addEventListener("change", updateShiftDates);
    els.entryCompany.addEventListener("change", () => {
      setShiftRate();
      previewShift();
    });
    els.chargeType.addEventListener("change", updateChargeTypeControls);
    document.querySelectorAll("[data-work-view]").forEach(button =>
      button.addEventListener("click", () => selectWorkView(button.dataset.workView)));
    field("repeatShift").addEventListener("click", repeatShift);
    field("shiftToday").addEventListener("click", () => { els.workDate.value = todayIso(); updateShiftDates(); });
    field("shiftYesterday").addEventListener("click", () => {
      const date = new Date();
      date.setDate(date.getDate() - 1);
      els.workDate.value = toIsoDate(date);
      updateShiftDates();
    });
    els.newShift.addEventListener("click", () => startShift());
    field("weekList").onclick = event => {
      const day = event.target.closest("[data-week-day]");
      if (day) startShift(day.dataset.weekDay);
    };
    els.logSelectedDate.addEventListener("click", () => startShift(selectedCalendarDate));
    els.editRate.addEventListener("click", openRateSettings);
    els.invoiceRate.addEventListener("click", openRateSettings);
    els.cancelEdit.addEventListener("click", () => els.shiftDialog.close());
    els.deleteShift.addEventListener("click", () => deleteEntry(els.entryId.value));
    field("receivedTotal").oninput = previewReceipt;
    field("closeReceipt").onclick = () => field("receiptDialog").close();
    field("receiptForm").onsubmit = event => {
      event.preventDefault();
      if (field("receiptDialog").open) setReceived(receiptInvoice, Math.round(field("receivedTotal").valueAsNumber * 100));
    };
    els.invoiceFilter.addEventListener("change", () => { renderHistory(); refreshIcons(); });
    field("billShifts").onchange = event => {
      const entry = invoiceCandidates[Number(event.target.value)];
      if (event.target.checked) excludedShifts.delete(entry);
      else excludedShifts.add(entry);
      renderSummary();
    };
    for (const id of ["billFrom", "billTo"]) field(id).oninput = () => showInvoiceChoices();
    els.invoiceCompany.onchange = () => showInvoiceChoices(true);
    els.newInvoice.addEventListener("click", () => {
      field("billFrom").value = field("billTo").value = "";
      showInvoiceChoices(true);
      els.invoiceDialog.showModal();
      els.invoiceCompany.focus();
    });
    els.cancelInvoice.addEventListener("click", () => els.invoiceDialog.close());
    els.logList.addEventListener("click", handleLogAction);
    els.historyList.addEventListener("click", handleHistoryAction);
    els.clearLog.addEventListener("click", clearLog);
    els.workCalendar.addEventListener("click", handleCalendarAction);
    els.calendarPrev.addEventListener("click", () => showCalendarMonth(-1));
    els.calendarNext.addEventListener("click", () => showCalendarMonth(1));
    els.calendarToday.addEventListener("click", showCurrentCalendarMonth);
    els.invoiceForm.addEventListener("submit", event => {
      event.preventDefault();
      createInvoice();
    });
    els.invoiceForm.addEventListener("input", syncInvoiceDraftFromForm);
    els.invoiceForm.addEventListener("change", syncInvoiceDraftFromForm);
    els.settingsForm.addEventListener("submit", (event) => event.preventDefault());
    els.darkMode.addEventListener("change", () => {
      state.settings.darkMode = els.darkMode.checked;
      applyTheme();
      saveState();
    });
    els.defaultRate.addEventListener("focus", () => {
      els.defaultRate.dataset.previous = String(hourlyRate());
    });
    els.defaultRate.addEventListener("change", () => {
      // Only lock an unpriced entry when a complete rate has been entered.
      const rate = asNumber(els.defaultRate.dataset.previous) || hourlyRate();
      if (!rate || !els.defaultRate.validity.valid || !entriesNeedHourlyRate(state.entries)) return;
      for (const entry of state.entries) if (!entryIsFixed(entry) && !entry.hourlyRate) entry.hourlyRate = rate;
      saveState();
      render();
    });
    els.settingsForm.addEventListener("input", syncSettingsFromForm);
    els.settingsForm.addEventListener("change", syncSettingsFromForm);
    els.addCompany.addEventListener("click", addCompany);
    els.newCompanyName.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      addCompany();
    });
    els.companiesList.addEventListener("click", handleCompanyAction);
    els.companiesList.addEventListener("change", handleCompanyChange);
    els.plexSigninButton.addEventListener("click", startPlexSignin);
    els.plexRetry.addEventListener("click", () => void loadPlexManager());
    els.plexSearch.addEventListener("input", renderPlexUsers);
    els.plexPaymentTable.querySelector("thead").addEventListener("click", (event) => {
      const column = event.target.closest("[data-plex-sort]")?.dataset.plexSort;
      if (column) sortPlexUsers(column);
    });
    els.plexUserRows.addEventListener("click", handlePlexMemberClick);
    plexUI("plexMemberCards").addEventListener("click", handlePlexMemberClick);
    els.memberFilter.addEventListener("change", renderPlexUsers);
    els.closeMember.addEventListener("click", closeMember);
    els.refreshMembers.addEventListener("click", async () => {
      els.refreshMembers.disabled = true;
      try {
        await loadPlexManager({ listOnly: true });
      } finally {
        els.refreshMembers.disabled = false;
      }
    });
    document.querySelectorAll(".member-filters button").forEach(button => button.addEventListener("click", () => {
      els.memberFilter.value = button.dataset.group;
      renderPlexUsers();
    }));
    els.resetMembers.addEventListener("click", () => {
      els.plexSearch.value = "";
      els.memberFilter.value = "all";
      renderPlexUsers();
      els.plexSearch.focus();
    });
    document.querySelectorAll("[data-plex-filter]").forEach(button => button.addEventListener("click", () => {
      const value = button.dataset.plexFilter;
      els.memberFilter.value = els.memberFilter.value === value ? "all" : value;
      els.plexSearch.value = "";
      renderPlexUsers();
      document.querySelector(".members-toolbar").scrollIntoView({ block: "nearest" });
    }));
    document.querySelectorAll("[data-member-view]").forEach(button =>
      button.addEventListener("click", () => showMemberView(button.dataset.memberView)));
    els.plexStartsOn.addEventListener("change", () => {
      if (!plexManager.detail?.billing?.subscription && els.plexStartsOn.value)
        els.plexNextDueOn.value = plexDateInput(plexAddMonths(els.plexStartsOn.value));
    });
    plexUI("plexQuickForm").addEventListener("submit", confirmPlexQuick);
    plexUI("plexQuickDialog").addEventListener("cancel", event => { if (quickPayment?.busy) event.preventDefault(); });
    plexUI("plexQuickDialog").addEventListener("close", () => {
      const old = quickPayment;
      quickPayment = null;
      if (old?.button.isConnected) old.button.focus();
      else els.plexSearch.focus();
    });
    plexUI("plexQuickCancel").addEventListener("click", () => plexUI("plexQuickDialog").close());
    plexUI("plexQuickMore").addEventListener("click", async () => {
      const id = quickPayment?.id;
      plexUI("plexQuickDialog").close();
      if (!id) return;
      await selectPlexUser(id);
      if (plexManager.detail?.account.id !== id) return;
      els.plexPaymentForm.scrollIntoView({block:"nearest"});
      els.plexAmount.focus({preventScroll:true});
    });
    els.plexTier.addEventListener("change", () => {
      renderPlexCustomPicker(els.plexTierPicker, els.plexTier);
      refreshIcons();
    });
    els.plexAccess.addEventListener("change", () => {
      updatePlexAccessPicker();
      refreshIcons();
    });
    els.plexMethod.addEventListener("change", () => {
      updatePlexMethodPicker();
      refreshIcons();
    });
    els.plexDetail.addEventListener("keydown", handlePickerKeys);
    document.addEventListener("click", event => {
      const opened = document.querySelector(".plex-custom-picker.is-open");
      const trigger = event.target.closest(".plex-picker-trigger");
      const option = event.target.closest("[data-picker-value]");
      if (option && opened?.contains(option)) {
        const select = opened.querySelector("select");
        closePlexPicker(opened, true);
        select.value = option.dataset.pickerValue;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (trigger && !opened?.contains(trigger)) {
        openPlexPicker(trigger.closest(".plex-custom-picker"));
      } else {
        closePlexPicker(opened);
      }
    });
    els.plexPlanForm.addEventListener("submit", event => saveMemberChange(event, submitPlexPlan));
    els.plexPaymentForm.addEventListener("submit", event => saveMemberChange(event, submitPlexPayment));
    els.plexPaymentHistory.addEventListener("click", event => {
      if (event.target.closest('[data-plex-payment-action="remove"]')) saveMemberChange(event, handlePlexPaymentAction);
      else handlePlexPaymentAction(event);
    });
    bindOwedEvents();
    els.plexCancelPaymentEdit.addEventListener("click", resetPlexPaymentEditor);
    els.plexImportLoad.addEventListener("click", () => void loadPlexImportUsers());
    els.plexImportSave.addEventListener("click", () => void importPlexUsers());
    els.plexImportAll.addEventListener("change", (event) => {
      els.plexImportList.querySelectorAll("input[data-plex-import-user]").forEach((input) => { input.checked = event.target.checked; });
      updatePlexSelection();
    });
    els.plexImportList.addEventListener("change", updatePlexSelection);
    els.plexManagedSearch.addEventListener("input", () => {
      plexSettingsMessage(els.plexManageStatus);
      renderManagedPlexUsers();
    });
    els.plexUsersLoad.addEventListener("click", () => void loadManagedPlexUsers());
    els.plexDemoUsers.addEventListener("click", () => void createPlexDemoUsers());
    els.plexDemoToggle.addEventListener("change", () => void setPlexDemoUsersEnabled());
    els.plexManagedUsers.addEventListener("click", (event) => void managePlexUser(event));
    els.productSwitcher.addEventListener("click", toggleProductMenu);
    els.productSwitcher.addEventListener("keydown", event => {
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      if (els.productMenu.classList.contains("hidden")) toggleProductMenu();
      const buttons = els.productMenu.querySelectorAll("button");
      buttons[event.key === "ArrowUp" ? buttons.length - 1 : 0].focus();
    });
    els.productMenu.addEventListener("keydown", event => {
      if (event.key === "Tab") closeProductMenu();
      else moveMenuFocus(event, els.productMenu.querySelectorAll("button"));
    });
    els.productMenu.addEventListener("click", (event) => {
      const product = event.target.closest("button[data-product]")?.dataset.product;
      if (product) selectProduct(product);
    });
    els.openSettings.addEventListener("click", openSettings);
    els.closeSettings.addEventListener("click", closeSettings);
    els.settingsDone.addEventListener("click", closeSettings);
    els.settingsNav.addEventListener("keydown", event => {
      moveMenuFocus(event, els.settingsNav.querySelectorAll("button:not(.hidden)"), true);
    });
    els.settingsNav.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (button && button.getAttribute("aria-pressed") !== "true") showSettingsSection(button.getAttribute("aria-controls"));
    });
    els.settingsPlexLogin.addEventListener("click", () => {
      closeSettings();
      startPlexSignin();
    });
    els.settingsPlexRetry.addEventListener("click", () => void loadPlexManager());
    els.actionDialog.querySelector('button[value="cancel"]').addEventListener("click", () => els.actionDialog.close("cancel"));
    els.actionValue.addEventListener("input", () => {
      els.actionValue.setCustomValidity(els.actionValue.value.trim() ? "" : "Enter a member name.");
    });
    els.settingsOverlay.addEventListener("click", (event) => {
      if (event.target !== els.settingsOverlay) return;
      const box = els.settingsOverlay.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeSettings();
    });
    document.addEventListener("click", (event) => {
      if (!els.productMenu.classList.contains("hidden") && !event.target.closest(".product-switcher")) closeProductMenu();
    });
    els.signOutGoogle.addEventListener("click", signOutGoogle);
    els.syncNowGoogle.addEventListener("click", () => void forceGoogleSync());
    owedUI("dotsAllow").addEventListener("click", () => manageDots("allow"));
    owedUI("dotsDeny").addEventListener("click", () => manageDots("deny"));
    owedUI("dotsDisconnect").addEventListener("click", () => manageDots("disconnect"));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeProductMenu();
    });
    window.addEventListener("load", scheduleGoogleSignIn);
    // The Google iframe uses a fixed width. Refit it when the open panel changes size.
    new ResizeObserver(() => {
      if (els.googleAccountSection.clientWidth && googleButtonWidth() !== lastGoogleButtonWidth) {
        scheduleGoogleSignIn();
      }
    }).observe(els.googleAccountSection);
  }

  const styles = document.getElementById("appStyles");
  async function finishLaunch() {
    const launch = document.getElementById("launch");
    // A cached start may finish before the first paint. Wait only for the
    // remaining entrance, never for the repeating line or waves.
    const entrance = launch.querySelector(".launch-brand").getAnimations?.()[0];
    if (!entrance || document.hidden || document.querySelector("dialog[open]")) {
      launch.remove();
      return;
    }
    const fallback = setTimeout(() => launch.remove(), 1100);
    try {
      await entrance.finished;
      launch.classList.add("launch-exit");
      await launch.getAnimations()[0]?.finished;
    } catch {
      // An animation is cancelled if the motion preference changes mid-launch.
    } finally {
      clearTimeout(fallback);
      launch.remove();
    }
  }

  function startApp() {
    if (typeof allocatePayment !== "function") {
      document.getElementById("launchRetry").hidden = false;
      return;
    }
    styles.media = "all";
    bindEvents();
    els.plexReceivedOn.value = plexToday();
    updatePlexMethodPicker();
    syncFormsFromState();
    saveState({ touch: false, queueSync: false });
    render();
    // Save the returned session before selecting PlexPoint starts its first request.
    const managerSession = new URLSearchParams(window.location.hash.slice(1)).get("manager_session");
    if (window.location.hash.startsWith("#connect-dots?")) {
      dotsRequest = Object.fromEntries(new URLSearchParams(window.location.hash.split("?")[1]));
      history.replaceState({}, "", window.location.pathname);
      selectProduct("money-owed");
      openSettings();
      if (state.account) owedUI("dotsSettings").scrollIntoView({ block: "center" });
    } else if (managerSession && /^[a-f0-9]{64}$/.test(managerSession)) {
      localStorage.setItem(PLEX_MANAGER_SESSION_KEY, managerSession);
      history.replaceState({}, "", `${window.location.pathname}${window.location.search}`);
      selectProduct("plexpoint");
    } else if (new URLSearchParams(window.location.search).get("plex") === "return") {
      history.replaceState({}, "", window.location.pathname);
      void finishPlexSignin();
    } else {
      selectProduct(activeProduct);
    }
    registerServiceWorker();
    startAutomaticGoogleSync();
    void finishLaunch();
  }

  if (styles.sheet) startApp();
  else styles.addEventListener("load", startApp, { once: true });
})();
