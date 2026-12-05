import {
  ACCOUNT_BRAND_MAP,
  ACCOUNT_KIND_MAP,
  CATEGORY_COLOR_MAP,
  DEFAULT_EUR_TO_COP_RATE,
  DEFAULT_USD_TO_COP_RATE,
  SCHEMA_LIMITS,
  VALID_ACCOUNT_BRAND_KEYS,
  VALID_CONSOLIDATION_GROUPS,
  VALID_RECURRING_FREQUENCIES,
  VALID_RECURRING_SECTIONS,
  VALID_SUMMARY_BLOCK_IDS,
  detectBrandKeyFromText,
  inferDefaultConsolidationGroup,
  normalizeHexColor,
  type AccentTheme,
  type AccountBrandKey,
  type AccountCurrency,
  type AccountKind,
  type AutoCategorizationRule,
  type AutoRuleMatchType,
  type Category,
  type CategoryBudget,
  type CategoryColorToken,
  type ConsolidationGroup,
  type Debt,
  type DebtStatus,
  type FinancialAccount,
  type FlowType,
  type Receivable,
  type ReceivableKind,
  type ReceivableStatus,
  type RecurringExpense,
  type RecurringFrequency,
  type RecurringSection,
  type SavingsGoal,
  type SavingsGoalStatus,
  type SecondaryCurrency,
  type SummaryBlockId,
  type SyncedAlertLeadDays,
  type SyncedAlertPreferences,
  type SyncedSummaryLayout,
  type SyncedTaxPreferences,
  type TaxpayerProfileType,
  type ThemeMode,
  type Transaction,
  type TransactionType,
  type UiDensity,
  type UserProfile,
  type WeekStartDay,
} from '../types/finance';
import { getTodayDateKey } from './format';

export const KAUDAL_BACKUP_SCHEMA_VERSION = 1;
export const KAUDAL_BACKUP_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export interface BackupProfilePreferences {
  usdToCopRate?: number;
  eurToCopRate?: number;
  secondaryCurrency?: SecondaryCurrency;
  cycleStartDay?: number;
  weekStartsOn?: WeekStartDay;
  themeMode?: ThemeMode;
  accentTheme?: AccentTheme;
  density?: UiDensity;
  taxPrefs?: SyncedTaxPreferences;
  summaryLayout?: SyncedSummaryLayout;
  alertPrefs?: SyncedAlertPreferences;
}

export interface BackupCategoryRecord {
  id: string;
  name: string;
  type: FlowType;
  colorToken: CategoryColorToken;
}

export interface BackupAccountRecord {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
  currency: AccountCurrency;
  consolidationGroup: ConsolidationGroup;
  balance: number;
  creditLimit: number;
  annualRate: number;
  purchaseRate: number;
  cashAdvanceRate: number;
  latePaymentRate: number;
  managementFee: number;
  statementDay: number;
  paymentDueDay: number;
  yieldEarned: number;
  lastInterestDate: string;
  cryptoSymbol: string;
  cryptoQuantity: number;
  brandKey: AccountBrandKey;
  colorHex: string;
  sortOrder?: number;
  notes: string;
}

export interface BackupTransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  toAccountId: string;
  toAccountName: string;
  description: string;
  date: string;
  notes: string;
  tags: string[];
}

export interface BackupDebtRecord {
  id: string;
  title: string;
  creditor: string;
  totalAmount: number;
  paidAmount: number;
  status: DebtStatus;
  startDate: string;
  dueDate: string;
  notes: string;
}

export interface BackupReceivableRecord {
  id: string;
  personName: string;
  title: string;
  kind: ReceivableKind;
  totalAmount: number;
  collectedAmount: number;
  status: ReceivableStatus;
  date: string;
  dueDate: string;
  notes: string;
}

export interface BackupRecurringRecord {
  id: string;
  name: string;
  provider: string;
  amount: number;
  variableAmount: boolean;
  section: RecurringSection;
  frequency: RecurringFrequency;
  billingDay: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  autoDebit: boolean;
  active: boolean;
  lastPaidMonth: string;
  lastPaidDate: string;
  lastPaidAmount: number;
  notes: string;
}

export interface BackupBudgetRecord {
  id: string;
  categoryId: string;
  categoryName: string;
  monthlyLimit: number;
  alertThresholdPct: number;
  notes: string;
}

export interface BackupGoalRecord {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  linkedAccountId: string;
  linkedAccountName: string;
  monthlyContribution: number;
  targetDate: string;
  colorHex: string;
  status: SavingsGoalStatus;
  notes: string;
}

export interface BackupAutoRuleRecord {
  id: string;
  keyword: string;
  matchType: AutoRuleMatchType;
  flowType: FlowType;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  active: boolean;
}

export interface KaudalFullBackupPayload {
  app: 'kaudal';
  schemaVersion: 1;
  exportedAt: string;
  userDisplayName: string;
  profilePreferences?: BackupProfilePreferences;
  data: {
    categories: BackupCategoryRecord[];
    accounts: BackupAccountRecord[];
    transactions: BackupTransactionRecord[];
    debts: BackupDebtRecord[];
    receivables: BackupReceivableRecord[];
    recurringExpenses: BackupRecurringRecord[];
    budgets: BackupBudgetRecord[];
    goals: BackupGoalRecord[];
    autoRules: BackupAutoRuleRecord[];
  };
}

export interface FullBackupCounts {
  categories: number;
  accounts: number;
  transactions: number;
  debts: number;
  receivables: number;
  recurringExpenses: number;
  budgets: number;
  goals: number;
  autoRules: number;
  hasPreferences: boolean;
  totalRecords: number;
}

export interface ParsedBackupResult {
  payload: KaudalFullBackupPayload;
  counts: FullBackupCounts;
  warnings: string[];
}

export interface BuildFullBackupParams {
  userDisplayName: string;
  userProfile: UserProfile | null;
  categories: Category[];
  accounts: FinancialAccount[];
  transactions: Transaction[];
  debts: Debt[];
  receivables: Receivable[];
  recurringExpenses: RecurringExpense[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  autoRules: AutoCategorizationRule[];
}

export function buildFullBackupPayload(
  params: BuildFullBackupParams,
): KaudalFullBackupPayload {
  const { userProfile } = params;
  const profilePreferences: BackupProfilePreferences | undefined = userProfile
    ? {
        usdToCopRate: userProfile.usdToCopRate,
        eurToCopRate: userProfile.eurToCopRate,
        secondaryCurrency: userProfile.secondaryCurrency,
        cycleStartDay: userProfile.cycleStartDay,
        weekStartsOn: userProfile.weekStartsOn,
        themeMode: userProfile.themeMode,
        accentTheme: userProfile.accentTheme,
        density: userProfile.density,
        ...(userProfile.taxPrefs ? { taxPrefs: userProfile.taxPrefs } : {}),
        ...(userProfile.summaryLayout
          ? { summaryLayout: userProfile.summaryLayout }
          : {}),
        ...(userProfile.alertPrefs
          ? { alertPrefs: userProfile.alertPrefs }
          : {}),
      }
    : undefined;

  return {
    app: 'kaudal',
    schemaVersion: KAUDAL_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    userDisplayName: params.userDisplayName || 'Usuario',
    ...(profilePreferences ? { profilePreferences } : {}),
    data: {
      categories: params.categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        colorToken: c.colorToken,
      })),
      accounts: params.accounts.map((a) => ({
        id: a.id,
        name: a.name,
        institution: a.institution,
        kind: a.kind,
        currency: a.currency,
        consolidationGroup: a.consolidationGroup,
        balance: a.balance,
        creditLimit: a.creditLimit,
        annualRate: a.annualRate,
        purchaseRate: a.purchaseRate,
        cashAdvanceRate: a.cashAdvanceRate,
        latePaymentRate: a.latePaymentRate,
        managementFee: a.managementFee,
        statementDay: a.statementDay,
        paymentDueDay: a.paymentDueDay,
        yieldEarned: a.yieldEarned,
        lastInterestDate: a.lastInterestDate ?? '',
        cryptoSymbol: a.cryptoSymbol,
        cryptoQuantity: a.cryptoQuantity,
        brandKey: a.brandKey,
        colorHex: a.colorHex,
        ...(typeof a.sortOrder === 'number' ? { sortOrder: a.sortOrder } : {}),
        notes: a.notes,
      })),
      transactions: params.transactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        accountId: tx.accountId,
        accountName: tx.accountName,
        toAccountId: tx.toAccountId,
        toAccountName: tx.toAccountName,
        description: tx.description,
        date: tx.date,
        notes: tx.notes,
        tags: tx.tags ?? [],
      })),
      debts: params.debts.map((d) => ({
        id: d.id,
        title: d.title,
        creditor: d.creditor,
        totalAmount: d.totalAmount,
        paidAmount: d.paidAmount,
        status: d.status,
        startDate: d.startDate,
        dueDate: d.dueDate,
        notes: d.notes,
      })),
      receivables: params.receivables.map((r) => ({
        id: r.id,
        personName: r.personName,
        title: r.title,
        kind: r.kind,
        totalAmount: r.totalAmount,
        collectedAmount: r.collectedAmount,
        status: r.status,
        date: r.date,
        dueDate: r.dueDate,
        notes: r.notes,
      })),
      recurringExpenses: params.recurringExpenses.map((rec) => ({
        id: rec.id,
        name: rec.name,
        provider: rec.provider,
        amount: rec.amount,
        variableAmount: rec.variableAmount,
        section: rec.section,
        frequency: rec.frequency,
        billingDay: rec.billingDay,
        categoryId: rec.categoryId,
        categoryName: rec.categoryName,
        accountId: rec.accountId,
        accountName: rec.accountName,
        autoDebit: rec.autoDebit,
        active: rec.active,
        lastPaidMonth: rec.lastPaidMonth,
        lastPaidDate: rec.lastPaidDate,
        lastPaidAmount: rec.lastPaidAmount,
        notes: rec.notes,
      })),
      budgets: params.budgets.map((b) => ({
        id: b.id,
        categoryId: b.categoryId,
        categoryName: b.categoryName,
        monthlyLimit: b.monthlyLimit,
        alertThresholdPct: b.alertThresholdPct,
        notes: b.notes,
      })),
      goals: params.goals.map((g) => ({
        id: g.id,
        name: g.name,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        linkedAccountId: g.linkedAccountId,
        linkedAccountName: g.linkedAccountName,
        monthlyContribution: g.monthlyContribution,
        targetDate: g.targetDate,
        colorHex: g.colorHex,
        status: g.status,
        notes: g.notes,
      })),
      autoRules: params.autoRules.map((rule) => ({
        id: rule.id,
        keyword: rule.keyword,
        matchType: rule.matchType,
        flowType: rule.flowType,
        categoryId: rule.categoryId,
        categoryName: rule.categoryName,
        accountId: rule.accountId,
        accountName: rule.accountName,
        active: rule.active,
      })),
    },
  };
}

export function downloadFullBackupJSON(
  params: BuildFullBackupParams,
): { fileName: string; totalRecords: number } {
  const payload = buildFullBackupPayload(params);
  const counts = computeBackupCounts(payload);
  const fileName = `kaudal-respaldo-completo-${getTodayDateKey()}.json`;
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { fileName, totalRecords: counts.totalRecords };
}

export function computeBackupCounts(
  payload: KaudalFullBackupPayload,
): FullBackupCounts {
  const d = payload.data;
  const totalRecords =
    d.categories.length +
    d.accounts.length +
    d.transactions.length +
    d.debts.length +
    d.receivables.length +
    d.recurringExpenses.length +
    d.budgets.length +
    d.goals.length +
    d.autoRules.length;
  return {
    categories: d.categories.length,
    accounts: d.accounts.length,
    transactions: d.transactions.length,
    debts: d.debts.length,
    receivables: d.receivables.length,
    recurringExpenses: d.recurringExpenses.length,
    budgets: d.budgets.length,
    goals: d.goals.length,
    autoRules: d.autoRules.length,
    hasPreferences: Boolean(payload.profilePreferences),
    totalRecords,
  };
}

// -----------------------------------------------------------------------------
// Defensive Parser & Validator for Untrusted Uploaded JSON Files
// -----------------------------------------------------------------------------

const VALID_ACCOUNT_KINDS = new Set<string>(Object.keys(ACCOUNT_KIND_MAP));
const VALID_COLOR_TOKENS = new Set<string>(Object.keys(CATEGORY_COLOR_MAP));
const VALID_SUMMARY_ID_SET = new Set<string>(VALID_SUMMARY_BLOCK_IDS);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asTrimmedString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function asNonNegNumber(val: unknown, maxVal: number): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(maxVal, n);
}

function asNonNegInt(val: unknown, maxVal: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(maxVal, n);
}

function asRatePercent(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100, Math.round(n * 100) / 100);
}

function asDayOfMonth(val: unknown): number {
  const n = Math.round(Number(val));
  if (!Number.isInteger(n) || n < 1 || n > 31) return 0;
  return n;
}

function asTags(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/^#+/, '').slice(0, SCHEMA_LIMITS.TAG_MAX_LENGTH);
    if (!clean || !SCHEMA_LIMITS.TAG_REGEX.test(clean)) continue;
    const lower = clean.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(clean);
      if (out.length >= SCHEMA_LIMITS.TAG_MAX_COUNT) break;
    }
  }
  return out;
}

function parseProfilePreferences(
  raw: unknown,
): BackupProfilePreferences | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const prefs: BackupProfilePreferences = {};

  const usd = Math.round(Number(raw.usdToCopRate));
  if (
    Number.isInteger(usd) &&
    usd >= SCHEMA_LIMITS.USD_RATE_MIN &&
    usd <= SCHEMA_LIMITS.USD_RATE_MAX
  ) {
    prefs.usdToCopRate = usd;
  }

  const eur = Math.round(Number(raw.eurToCopRate));
  if (
    Number.isInteger(eur) &&
    eur >= SCHEMA_LIMITS.USD_RATE_MIN &&
    eur <= SCHEMA_LIMITS.USD_RATE_MAX
  ) {
    prefs.eurToCopRate = eur;
  }

  if (raw.secondaryCurrency === 'USD' || raw.secondaryCurrency === 'EUR') {
    prefs.secondaryCurrency = raw.secondaryCurrency;
  }

  const cycleDay = Math.round(Number(raw.cycleStartDay));
  if (
    Number.isInteger(cycleDay) &&
    cycleDay >= SCHEMA_LIMITS.CYCLE_DAY_MIN &&
    cycleDay <= SCHEMA_LIMITS.CYCLE_DAY_MAX
  ) {
    prefs.cycleStartDay = cycleDay;
  }

  if (raw.weekStartsOn === 'monday' || raw.weekStartsOn === 'sunday') {
    prefs.weekStartsOn = raw.weekStartsOn;
  }

  if (
    raw.themeMode === 'light' ||
    raw.themeMode === 'dark' ||
    raw.themeMode === 'system'
  ) {
    prefs.themeMode = raw.themeMode;
  }

  if (
    raw.accentTheme === 'forest' ||
    raw.accentTheme === 'slate' ||
    raw.accentTheme === 'terracotta' ||
    raw.accentTheme === 'indigo'
  ) {
    prefs.accentTheme = raw.accentTheme;
  }

  if (raw.density === 'comfortable' || raw.density === 'compact') {
    prefs.density = raw.density;
  }

  if (isPlainRecord(raw.taxPrefs)) {
    const tp = raw.taxPrefs;
    const taxpayerType: TaxpayerProfileType =
      tp.taxpayerType === 'independiente' ||
      tp.taxpayerType === 'mixto' ||
      tp.taxpayerType === 'pensionado'
        ? tp.taxpayerType
        : 'asalariado';
    const rawAccId = asTrimmedString(tp.exempt4x1000AccountId, SCHEMA_LIMITS.ID_MAX);
    const checklistCompleted: string[] = [];
    if (Array.isArray(tp.checklistCompleted)) {
      const seen = new Set<string>();
      for (const item of tp.checklistCompleted) {
        if (typeof item !== 'string') continue;
        const clean = item.trim().slice(0, 48);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          checklistCompleted.push(clean);
          if (checklistCompleted.length >= 40) break;
        }
      }
    }
    prefs.taxPrefs = {
      lastTwoDigits: asTrimmedString(tp.lastTwoDigits, 4)
        .replace(/\D/g, '')
        .slice(0, 2),
      taxpayerType,
      exempt4x1000AccountId: SCHEMA_LIMITS.ID_REGEX.test(rawAccId) ? rawAccId : '',
      checklistCompleted,
    };
  }

  if (isPlainRecord(raw.summaryLayout)) {
    const sl = raw.summaryLayout;
    const order: SummaryBlockId[] = [];
    const seenOrder = new Set<SummaryBlockId>();
    if (Array.isArray(sl.order)) {
      for (const item of sl.order) {
        if (
          typeof item === 'string' &&
          VALID_SUMMARY_ID_SET.has(item) &&
          !seenOrder.has(item as SummaryBlockId)
        ) {
          seenOrder.add(item as SummaryBlockId);
          order.push(item as SummaryBlockId);
        }
      }
    }
    for (const defId of VALID_SUMMARY_BLOCK_IDS) {
      if (!seenOrder.has(defId)) order.push(defId);
    }

    const hidden: SummaryBlockId[] = [];
    const seenHidden = new Set<SummaryBlockId>();
    if (Array.isArray(sl.hidden)) {
      for (const item of sl.hidden) {
        if (
          typeof item === 'string' &&
          VALID_SUMMARY_ID_SET.has(item) &&
          !seenHidden.has(item as SummaryBlockId)
        ) {
          seenHidden.add(item as SummaryBlockId);
          hidden.push(item as SummaryBlockId);
        }
      }
    }
    if (hidden.length >= VALID_SUMMARY_BLOCK_IDS.length) hidden.pop();
    prefs.summaryLayout = { order, hidden };
  }

  if (isPlainRecord(raw.alertPrefs)) {
    const ap = raw.alertPrefs;
    const leadDays: SyncedAlertLeadDays =
      ap.leadDays === 1 ||
      ap.leadDays === 3 ||
      ap.leadDays === 5 ||
      ap.leadDays === 7
        ? ap.leadDays
        : 5;
    prefs.alertPrefs = {
      leadDays,
      alertCreditCards:
        typeof ap.alertCreditCards === 'boolean' ? ap.alertCreditCards : true,
      alertRecurring:
        typeof ap.alertRecurring === 'boolean' ? ap.alertRecurring : true,
      alertBudgets:
        typeof ap.alertBudgets === 'boolean' ? ap.alertBudgets : true,
      alertDebts: typeof ap.alertDebts === 'boolean' ? ap.alertDebts : true,
      alertReceivables:
        typeof ap.alertReceivables === 'boolean' ? ap.alertReceivables : true,
    };
  }

  return Object.keys(prefs).length > 0 ? prefs : undefined;
}

export function parseAndValidateFullBackup(rawText: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    });
  } catch {
    throw new Error(
      'El archivo no tiene un formato JSON válido. Verifica que sea un respaldo descargado desde Kaudal.',
    );
  }

  if (!isPlainRecord(parsed)) {
    throw new Error('Estructura de respaldo inválida.');
  }

  const appTag = typeof parsed.app === 'string' ? parsed.app.toLowerCase() : '';
  if (appTag !== 'kaudal' && appTag !== 'caudal') {
    throw new Error(
      'Este archivo JSON no corresponde a un respaldo oficial de Kaudal.',
    );
  }

  const schemaVersion = Number(parsed.schemaVersion);
  if (schemaVersion !== KAUDAL_BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Versión de respaldo no soportada (v${Number.isFinite(schemaVersion) ? schemaVersion : '?'}).`,
    );
  }

  if (!isPlainRecord(parsed.data)) {
    throw new Error('El archivo de respaldo no contiene la sección de datos.');
  }

  const rawData = parsed.data;
  const warnings: string[] = [];
  let droppedItems = 0;

  // 1. Categories
  const categories: BackupCategoryRecord[] = [];
  if (Array.isArray(rawData.categories)) {
    for (const item of rawData.categories.slice(0, 500)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const name = asTrimmedString(item.name, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
      const type: FlowType | null =
        item.type === 'income' || item.type === 'expense' ? item.type : null;
      if (!name || !type) {
        droppedItems += 1;
        continue;
      }
      const colorToken: CategoryColorToken =
        typeof item.colorToken === 'string' && VALID_COLOR_TOKENS.has(item.colorToken)
          ? (item.colorToken as CategoryColorToken)
          : 'forest';
      categories.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || `cat_${categories.length}`,
        name,
        type,
        colorToken,
      });
    }
  }

  // 2. Accounts
  const accounts: BackupAccountRecord[] = [];
  if (Array.isArray(rawData.accounts)) {
    for (const item of rawData.accounts.slice(0, 300)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const name = asTrimmedString(item.name, SCHEMA_LIMITS.ACCOUNT_NAME_MAX);
      const institution = asTrimmedString(
        item.institution,
        SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MAX,
      );
      const kind =
        typeof item.kind === 'string' && VALID_ACCOUNT_KINDS.has(item.kind)
          ? (item.kind as AccountKind)
          : null;
      if (!name || !institution || !kind) {
        droppedItems += 1;
        continue;
      }
      const currency: AccountCurrency = item.currency === 'USD' ? 'USD' : 'COP';
      const brandKey: AccountBrandKey =
        typeof item.brandKey === 'string' && VALID_ACCOUNT_BRAND_KEYS.has(item.brandKey)
          ? (item.brandKey as AccountBrandKey)
          : detectBrandKeyFromText(institution, name, kind);
      const consolidationGroup: ConsolidationGroup =
        kind === 'credit_card' || kind === 'loan'
          ? ''
          : typeof item.consolidationGroup === 'string' &&
              VALID_CONSOLIDATION_GROUPS.has(item.consolidationGroup)
            ? (item.consolidationGroup as ConsolidationGroup)
            : inferDefaultConsolidationGroup(kind, brandKey, institution, name);
      const fallbackHex =
        brandKey !== 'custom'
          ? ACCOUNT_BRAND_MAP[brandKey].defaultColorHex
          : ACCOUNT_KIND_MAP[kind].colorHex;
      const colorHex = normalizeHexColor(
        typeof item.colorHex === 'string' ? item.colorHex : undefined,
        fallbackHex,
      );
      const rawBalance = asNonNegNumber(item.balance, SCHEMA_LIMITS.AMOUNT_MAX);
      const balance =
        currency === 'USD'
          ? Math.round(rawBalance * 100) / 100
          : Math.round(rawBalance);
      const creditLimit =
        kind === 'credit_card'
          ? asNonNegInt(item.creditLimit, SCHEMA_LIMITS.AMOUNT_MAX)
          : 0;
      const rawLastInt = asTrimmedString(item.lastInterestDate, 10);
      const lastInterestDate = SCHEMA_LIMITS.DATE_REGEX.test(rawLastInt)
        ? rawLastInt
        : '';
      const rawCryptoSymbol = asTrimmedString(item.cryptoSymbol, SCHEMA_LIMITS.CRYPTO_SYMBOL_MAX).toUpperCase();
      const cryptoSymbol =
        kind === 'crypto' && SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(rawCryptoSymbol)
          ? rawCryptoSymbol
          : '';
      const rawCryptoQty = Number(item.cryptoQuantity);
      const cryptoQuantity =
        kind === 'crypto' && Number.isFinite(rawCryptoQty) && rawCryptoQty >= 0
          ? Math.min(1_000_000_000, rawCryptoQty)
          : 0;

      accounts.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || `acc_${accounts.length}`,
        name,
        institution,
        kind,
        currency,
        consolidationGroup,
        balance,
        creditLimit,
        annualRate: asRatePercent(item.annualRate),
        purchaseRate: kind === 'credit_card' ? asRatePercent(item.purchaseRate) : 0,
        cashAdvanceRate:
          kind === 'credit_card' ? asRatePercent(item.cashAdvanceRate) : 0,
        latePaymentRate:
          kind === 'credit_card' ? asRatePercent(item.latePaymentRate) : 0,
        managementFee:
          kind === 'credit_card'
            ? asNonNegInt(item.managementFee, SCHEMA_LIMITS.AMOUNT_MAX)
            : 0,
        statementDay: kind === 'credit_card' ? asDayOfMonth(item.statementDay) : 0,
        paymentDueDay: kind === 'credit_card' ? asDayOfMonth(item.paymentDueDay) : 0,
        yieldEarned:
          currency === 'USD'
            ? Math.round(asNonNegNumber(item.yieldEarned, SCHEMA_LIMITS.AMOUNT_MAX) * 100) / 100
            : asNonNegInt(item.yieldEarned, SCHEMA_LIMITS.AMOUNT_MAX),
        lastInterestDate,
        cryptoSymbol,
        cryptoQuantity,
        brandKey,
        colorHex,
        ...(typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)
          ? { sortOrder: Math.max(0, Math.min(10000, Math.round(item.sortOrder))) }
          : {}),
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.ACCOUNT_NOTES_MAX),
      });
    }
  }

  // 3. Transactions
  const transactions: BackupTransactionRecord[] = [];
  if (Array.isArray(rawData.transactions)) {
    for (const item of rawData.transactions.slice(0, 10000)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const type: TransactionType | null =
        item.type === 'income' ||
        item.type === 'expense' ||
        item.type === 'transfer'
          ? item.type
          : null;
      const amount = asNonNegInt(item.amount, SCHEMA_LIMITS.AMOUNT_MAX);
      const description = asTrimmedString(
        item.description,
        SCHEMA_LIMITS.DESCRIPTION_MAX,
      );
      const date = asTrimmedString(item.date, 10);
      if (
        !type ||
        amount < SCHEMA_LIMITS.AMOUNT_MIN ||
        !description ||
        !SCHEMA_LIMITS.DATE_REGEX.test(date)
      ) {
        droppedItems += 1;
        continue;
      }
      transactions.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || `tx_${transactions.length}`,
        type,
        amount,
        categoryId: asTrimmedString(item.categoryId, SCHEMA_LIMITS.ID_MAX),
        categoryName: asTrimmedString(
          item.categoryName,
          SCHEMA_LIMITS.CATEGORY_NAME_MAX,
        ),
        accountId: asTrimmedString(item.accountId, SCHEMA_LIMITS.ID_MAX),
        accountName: asTrimmedString(
          item.accountName,
          SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
        ),
        toAccountId: asTrimmedString(item.toAccountId, SCHEMA_LIMITS.ID_MAX),
        toAccountName: asTrimmedString(
          item.toAccountName,
          SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
        ),
        description,
        date,
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.NOTES_MAX),
        tags: asTags(item.tags),
      });
    }
  }

  // 4. Debts
  const debts: BackupDebtRecord[] = [];
  if (Array.isArray(rawData.debts)) {
    for (const item of rawData.debts.slice(0, 500)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const title = asTrimmedString(item.title, SCHEMA_LIMITS.DEBT_TITLE_MAX);
      const creditor = asTrimmedString(
        item.creditor,
        SCHEMA_LIMITS.DEBT_CREDITOR_MAX,
      );
      const totalAmount = asNonNegInt(item.totalAmount, SCHEMA_LIMITS.AMOUNT_MAX);
      const startDate = asTrimmedString(item.startDate, 10);
      const rawDueDate = asTrimmedString(item.dueDate, 10);
      if (
        !title ||
        !creditor ||
        totalAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
        !SCHEMA_LIMITS.DATE_REGEX.test(startDate)
      ) {
        droppedItems += 1;
        continue;
      }
      const paidAmount = Math.min(
        totalAmount,
        asNonNegInt(item.paidAmount, totalAmount),
      );
      debts.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || `debt_${debts.length}`,
        title,
        creditor,
        totalAmount,
        paidAmount,
        status: paidAmount >= totalAmount ? 'paid' : 'active',
        startDate,
        dueDate: SCHEMA_LIMITS.DATE_REGEX.test(rawDueDate) ? rawDueDate : '',
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.NOTES_MAX),
      });
    }
  }

  // 5. Receivables
  const receivables: BackupReceivableRecord[] = [];
  if (Array.isArray(rawData.receivables)) {
    for (const item of rawData.receivables.slice(0, 500)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const personName = asTrimmedString(
        item.personName,
        SCHEMA_LIMITS.RECEIVABLE_PERSON_MAX,
      );
      const title = asTrimmedString(
        item.title,
        SCHEMA_LIMITS.RECEIVABLE_TITLE_MAX,
      );
      const totalAmount = asNonNegInt(item.totalAmount, SCHEMA_LIMITS.AMOUNT_MAX);
      const date = asTrimmedString(item.date, 10);
      const rawDue = asTrimmedString(item.dueDate, 10);
      if (
        !personName ||
        !title ||
        totalAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
        !SCHEMA_LIMITS.DATE_REGEX.test(date)
      ) {
        droppedItems += 1;
        continue;
      }
      const collectedAmount = Math.min(
        totalAmount,
        asNonNegInt(item.collectedAmount, totalAmount),
      );
      const kind: ReceivableKind =
        item.kind === 'shared_expense' ? 'shared_expense' : 'loan';
      receivables.push({
        id:
          asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) ||
          `rec_${receivables.length}`,
        personName,
        title,
        kind,
        totalAmount,
        collectedAmount,
        status: collectedAmount >= totalAmount ? 'settled' : 'pending',
        date,
        dueDate: SCHEMA_LIMITS.DATE_REGEX.test(rawDue) ? rawDue : '',
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.NOTES_MAX),
      });
    }
  }

  // 6. Recurring Expenses
  const recurringExpenses: BackupRecurringRecord[] = [];
  if (Array.isArray(rawData.recurringExpenses)) {
    for (const item of rawData.recurringExpenses.slice(0, 500)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const name = asTrimmedString(
        item.name,
        SCHEMA_LIMITS.RECURRING_NAME_MAX,
      );
      const variableAmount = Boolean(item.variableAmount);
      const amount = asNonNegInt(item.amount, SCHEMA_LIMITS.AMOUNT_MAX);
      const frequency: RecurringFrequency =
        typeof item.frequency === 'string' &&
        VALID_RECURRING_FREQUENCIES.has(item.frequency)
          ? (item.frequency as RecurringFrequency)
          : 'monthly';
      const section: RecurringSection =
        typeof item.section === 'string' &&
        VALID_RECURRING_SECTIONS.has(item.section)
          ? (item.section as RecurringSection)
          : 'personal';
      const rawBillingDay = Math.round(Number(item.billingDay));
      const billingDay =
        Number.isInteger(rawBillingDay) &&
        rawBillingDay >= 1 &&
        rawBillingDay <= 31
          ? rawBillingDay
          : 1;
      if (!name || (!variableAmount && amount < 1)) {
        droppedItems += 1;
        continue;
      }
      const rawLastMonth = asTrimmedString(item.lastPaidMonth, 7);
      const rawLastDate = asTrimmedString(item.lastPaidDate, 10);
      recurringExpenses.push({
        id:
          asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) ||
          `re_${recurringExpenses.length}`,
        name,
        provider: asTrimmedString(
          item.provider,
          SCHEMA_LIMITS.RECURRING_PROVIDER_MAX,
        ),
        amount,
        variableAmount,
        section,
        frequency,
        billingDay,
        categoryId: asTrimmedString(item.categoryId, SCHEMA_LIMITS.ID_MAX),
        categoryName: asTrimmedString(
          item.categoryName,
          SCHEMA_LIMITS.CATEGORY_NAME_MAX,
        ),
        accountId: asTrimmedString(item.accountId, SCHEMA_LIMITS.ID_MAX),
        accountName: asTrimmedString(
          item.accountName,
          SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
        ),
        autoDebit: Boolean(item.autoDebit),
        active: item.active !== false,
        lastPaidMonth: SCHEMA_LIMITS.MONTH_KEY_REGEX.test(rawLastMonth)
          ? rawLastMonth
          : '',
        lastPaidDate: SCHEMA_LIMITS.DATE_REGEX.test(rawLastDate)
          ? rawLastDate
          : '',
        lastPaidAmount: asNonNegInt(item.lastPaidAmount, SCHEMA_LIMITS.AMOUNT_MAX),
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.NOTES_MAX),
      });
    }
  }

  // 7. Budgets
  const budgets: BackupBudgetRecord[] = [];
  if (Array.isArray(rawData.budgets)) {
    for (const item of rawData.budgets.slice(0, 300)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const monthlyLimit = asNonNegInt(
        item.monthlyLimit,
        SCHEMA_LIMITS.AMOUNT_MAX,
      );
      const categoryId = asTrimmedString(item.categoryId, SCHEMA_LIMITS.ID_MAX);
      const categoryName = asTrimmedString(
        item.categoryName,
        SCHEMA_LIMITS.CATEGORY_NAME_MAX,
      );
      if (monthlyLimit < 1 || (!categoryId && !categoryName)) {
        droppedItems += 1;
        continue;
      }
      const rawThresh = Math.round(Number(item.alertThresholdPct));
      const alertThresholdPct = Number.isInteger(rawThresh)
        ? Math.min(
            SCHEMA_LIMITS.BUDGET_ALERT_MAX,
            Math.max(SCHEMA_LIMITS.BUDGET_ALERT_MIN, rawThresh),
          )
        : 80;
      budgets.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || categoryId,
        categoryId,
        categoryName,
        monthlyLimit,
        alertThresholdPct,
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.BUDGET_NOTES_MAX),
      });
    }
  }

  // 8. Goals
  const goals: BackupGoalRecord[] = [];
  if (Array.isArray(rawData.goals)) {
    for (const item of rawData.goals.slice(0, 300)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const name = asTrimmedString(item.name, SCHEMA_LIMITS.GOAL_NAME_MAX);
      const targetAmount = asNonNegInt(
        item.targetAmount,
        SCHEMA_LIMITS.AMOUNT_MAX,
      );
      if (!name || targetAmount < 1) {
        droppedItems += 1;
        continue;
      }
      const rawTargetDate = asTrimmedString(item.targetDate, 10);
      goals.push({
        id: asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) || `goal_${goals.length}`,
        name,
        targetAmount,
        currentAmount: asNonNegInt(item.currentAmount, SCHEMA_LIMITS.AMOUNT_MAX),
        linkedAccountId: asTrimmedString(
          item.linkedAccountId,
          SCHEMA_LIMITS.ID_MAX,
        ),
        linkedAccountName: asTrimmedString(
          item.linkedAccountName,
          SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
        ),
        monthlyContribution: asNonNegInt(
          item.monthlyContribution,
          SCHEMA_LIMITS.AMOUNT_MAX,
        ),
        targetDate: SCHEMA_LIMITS.DATE_REGEX.test(rawTargetDate)
          ? rawTargetDate
          : '',
        colorHex: normalizeHexColor(
          typeof item.colorHex === 'string' ? item.colorHex : undefined,
          '#1B4D3E',
        ),
        status: item.status === 'completed' ? 'completed' : 'active',
        notes: asTrimmedString(item.notes, SCHEMA_LIMITS.NOTES_MAX),
      });
    }
  }

  // 9. Auto-Rules
  const autoRules: BackupAutoRuleRecord[] = [];
  if (Array.isArray(rawData.autoRules)) {
    for (const item of rawData.autoRules.slice(0, 500)) {
      if (!isPlainRecord(item)) {
        droppedItems += 1;
        continue;
      }
      const keyword = asTrimmedString(
        item.keyword,
        SCHEMA_LIMITS.RULE_KEYWORD_MAX,
      );
      const flowType: FlowType | null =
        item.flowType === 'income' || item.flowType === 'expense'
          ? item.flowType
          : null;
      if (keyword.length < SCHEMA_LIMITS.RULE_KEYWORD_MIN || !flowType) {
        droppedItems += 1;
        continue;
      }
      const matchType: AutoRuleMatchType =
        item.matchType === 'starts_with' ? 'starts_with' : 'contains';
      autoRules.push({
        id:
          asTrimmedString(item.id, SCHEMA_LIMITS.ID_MAX) ||
          `rule_${autoRules.length}`,
        keyword,
        matchType,
        flowType,
        categoryId: asTrimmedString(item.categoryId, SCHEMA_LIMITS.ID_MAX),
        categoryName: asTrimmedString(
          item.categoryName,
          SCHEMA_LIMITS.CATEGORY_NAME_MAX,
        ),
        accountId: asTrimmedString(item.accountId, SCHEMA_LIMITS.ID_MAX),
        accountName: asTrimmedString(
          item.accountName,
          SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
        ),
        active: item.active !== false,
      });
    }
  }

  const profilePreferences = parseProfilePreferences(parsed.profilePreferences);

  const payload: KaudalFullBackupPayload = {
    app: 'kaudal',
    schemaVersion: 1,
    exportedAt:
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : new Date().toISOString(),
    userDisplayName:
      asTrimmedString(parsed.userDisplayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX) ||
      'Usuario',
    ...(profilePreferences ? { profilePreferences } : {}),
    data: {
      categories,
      accounts,
      transactions,
      debts,
      receivables,
      recurringExpenses,
      budgets,
      goals,
      autoRules,
    },
  };

  if (droppedItems > 0) {
    warnings.push(
      `Se omitieron ${droppedItems} ${droppedItems === 1 ? 'registro incompleto' : 'registros incompletos'} al leer el archivo.`,
    );
  }

  const counts = computeBackupCounts(payload);
  if (counts.totalRecords === 0 && !counts.hasPreferences) {
    throw new Error(
      'El archivo de respaldo no contiene registros ni preferencias válidas para restaurar.',
    );
  }

  // Keep reference to default rates imported so tree-shaking stays clean
  void DEFAULT_USD_TO_COP_RATE;
  void DEFAULT_EUR_TO_COP_RATE;

  return { payload, counts, warnings };
}
