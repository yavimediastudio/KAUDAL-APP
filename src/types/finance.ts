export type FlowType = 'income' | 'expense';
export type TransactionType = FlowType | 'transfer';

export type CategoryColorToken =
  | 'forest'
  | 'sage'
  | 'amber'
  | 'ochre'
  | 'crimson'
  | 'slate'
  | 'indigo'
  | 'stone';

export const DEFAULT_USD_TO_COP_RATE = 4200;
export const DEFAULT_EUR_TO_COP_RATE = 4550;

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentTheme = 'forest' | 'slate' | 'terracotta' | 'indigo';
export type UiDensity = 'comfortable' | 'compact';
export type SecondaryCurrency = 'USD' | 'EUR';
export type WeekStartDay = 'monday' | 'sunday';
export type AutoRuleMatchType = 'contains' | 'starts_with';

export const SCHEMA_LIMITS = {
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 80,
  CATEGORY_NAME_MIN: 1,
  CATEGORY_NAME_MAX: 40,
  DESCRIPTION_MIN: 1,
  DESCRIPTION_MAX: 120,
  NOTES_MAX: 280,
  ACCOUNT_NAME_MIN: 1,
  ACCOUNT_NAME_MAX: 60,
  ACCOUNT_INSTITUTION_MIN: 1,
  ACCOUNT_INSTITUTION_MAX: 60,
  ACCOUNT_NOTES_MAX: 240,
  USD_RATE_MIN: 100,
  USD_RATE_MAX: 100_000,
  DEBT_TITLE_MIN: 1,
  DEBT_TITLE_MAX: 80,
  DEBT_CREDITOR_MIN: 1,
  DEBT_CREDITOR_MAX: 60,
  DEBT_PAYMENT_NOTES_MAX: 160,
  RECURRING_NAME_MIN: 1,
  RECURRING_NAME_MAX: 80,
  RECURRING_PROVIDER_MAX: 60,
  BUDGET_NOTES_MAX: 200,
  BUDGET_ALERT_MIN: 50,
  BUDGET_ALERT_MAX: 95,
  GOAL_NAME_MIN: 1,
  GOAL_NAME_MAX: 80,
  RECEIVABLE_PERSON_MIN: 1,
  RECEIVABLE_PERSON_MAX: 60,
  RECEIVABLE_TITLE_MIN: 1,
  RECEIVABLE_TITLE_MAX: 80,
  TAG_MAX_COUNT: 6,
  TAG_MAX_LENGTH: 24,
  TAG_REGEX: /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+$/,
  RULE_KEYWORD_MIN: 2,
  RULE_KEYWORD_MAX: 50,
  CYCLE_DAY_MIN: 1,
  CYCLE_DAY_MAX: 28,
  AMOUNT_MIN: 1,
  AMOUNT_MAX: 999_999_999_999,
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  MONTH_KEY_REGEX: /^\d{4}-\d{2}$/,
  HEX_COLOR_REGEX: /^#[0-9A-Fa-f]{6}$/,
  CRYPTO_SYMBOL_MAX: 12,
  CRYPTO_SYMBOL_REGEX: /^[A-Z0-9]{2,12}$/,
  BALANCE_UPDATE_NOTES_MAX: 240,
  CAPTURE_TITLE_MAX: 120,
  CAPTURE_ENTITY_MAX: 60,
  CAPTURE_SUMMARY_MAX: 280,
  CAPTURE_FILENAME_MAX: 120,
} as const;

export type DebtStatus = 'active' | 'paid';

export type AccountKind =
  | 'savings'
  | 'savings_box'
  | 'etf'
  | 'crypto'
  | 'credit_card'
  | 'loan'
  | 'cash';

export type AccountCurrency = 'COP' | 'USD';

export type AssetConsolidationGroup =
  | 'savings'
  | 'liquidity'
  | 'investment'
  | 'crypto';
export type ConsolidationGroup = '' | AssetConsolidationGroup;

export const VALID_CONSOLIDATION_GROUPS = new Set<string>([
  '',
  'savings',
  'liquidity',
  'investment',
  'crypto',
]);

export const CONSOLIDATION_GROUP_LABELS: Record<
  AssetConsolidationGroup,
  { label: string; subtitle: string; colorHex: string }
> = {
  savings: {
    label: 'Ahorro',
    subtitle: 'Ahorro reservado y cajitas',
    colorHex: '#1B4D3E',
  },
  liquidity: {
    label: 'Liquidez',
    subtitle: 'Gastos personales y dinero disponible',
    colorHex: '#4B5E6D',
  },
  investment: {
    label: 'Inversión',
    subtitle: 'ETFs, acciones, fondos y portafolio',
    colorHex: '#3F4A73',
  },
  crypto: {
    label: 'Binance / Cripto',
    subtitle: 'Criptomonedas y saldo en Binance',
    colorHex: '#A67432',
  },
};

export function inferDefaultConsolidationGroup(
  kind: AccountKind,
  brandKey?: AccountBrandKey,
  institution?: string,
  name?: string,
): ConsolidationGroup {
  if (kind === 'credit_card' || kind === 'loan') return '';
  if (kind === 'crypto') return 'crypto';
  if (kind === 'etf') return 'investment';
  if (kind === 'cash') return 'liquidity';
  if (kind === 'savings_box') return 'savings';

  const combined = `${institution ?? ''} ${name ?? ''}`.toLowerCase();
  if (
    brandKey === 'bancolombia' ||
    brandKey === 'nequi' ||
    combined.includes('bancolombia') ||
    combined.includes('nequi')
  ) {
    return 'liquidity';
  }
  return 'savings';
}

export type AccountBrandKey =
  | 'nu'
  | 'bancolombia'
  | 'nequi'
  | 'davivienda'
  | 'daviplata'
  | 'binance'
  | 'lulo'
  | 'rappipay'
  | 'bogota'
  | 'bbva'
  | 'colpatria'
  | 'falabella'
  | 'uala'
  | 'bold'
  | 'pibank'
  | 'efectivo'
  | 'custom';

export type TaxpayerProfileType =
  | 'asalariado'
  | 'independiente'
  | 'mixto'
  | 'pensionado';

export interface SyncedTaxPreferences {
  lastTwoDigits: string;
  taxpayerType: TaxpayerProfileType;
  exempt4x1000AccountId: string;
  checklistCompleted: string[];
}

export type SummaryBlockId =
  | 'kpis'
  | 'pulse'
  | 'health'
  | 'cashflow'
  | 'breakdown'
  | 'weeklyPayments'
  | 'planning'
  | 'portfolio';

export const VALID_SUMMARY_BLOCK_IDS: readonly SummaryBlockId[] = [
  'kpis',
  'pulse',
  'health',
  'cashflow',
  'breakdown',
  'weeklyPayments',
  'planning',
  'portfolio',
] as const;

export interface SyncedSummaryLayout {
  order: SummaryBlockId[];
  hidden: SummaryBlockId[];
}

export type SyncedAlertLeadDays = 1 | 3 | 5 | 7;

export interface SyncedAlertPreferences {
  leadDays: SyncedAlertLeadDays;
  alertCreditCards: boolean;
  alertRecurring: boolean;
  alertBudgets: boolean;
  alertDebts: boolean;
  alertReceivables: boolean;
}

export interface SyncedOnboardingState {
  tourCompleted: boolean;
  checklistDismissed: boolean;
  visitedAccounts: boolean;
  visitedAnalyst: boolean;
}

export const DEFAULT_ONBOARDING_STATE: SyncedOnboardingState = {
  tourCompleted: false,
  checklistDismissed: false,
  visitedAccounts: false,
  visitedAnalyst: false,
};

export interface UserProfile {
  userId: string;
  displayName: string;
  currency: 'COP';
  seededCategories: boolean;
  usdToCopRate: number;
  eurToCopRate?: number;
  secondaryCurrency?: SecondaryCurrency;
  cycleStartDay?: number;
  weekStartsOn?: WeekStartDay;
  avatarEmoji?: string;
  avatarColorHex?: string;
  themeMode?: ThemeMode;
  accentTheme?: AccentTheme;
  density?: UiDensity;
  taxPrefs?: SyncedTaxPreferences;
  summaryLayout?: SyncedSummaryLayout;
  alertPrefs?: SyncedAlertPreferences;
  onboarding?: SyncedOnboardingState;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface UserProfilePreferencesInput {
  displayName?: string;
  usdToCopRate?: number;
  eurToCopRate?: number;
  secondaryCurrency?: SecondaryCurrency;
  cycleStartDay?: number;
  weekStartsOn?: WeekStartDay;
  avatarEmoji?: string;
  avatarColorHex?: string;
  themeMode?: ThemeMode;
  accentTheme?: AccentTheme;
  density?: UiDensity;
  taxPrefs?: SyncedTaxPreferences;
  summaryLayout?: SyncedSummaryLayout;
  alertPrefs?: SyncedAlertPreferences;
  onboarding?: SyncedOnboardingState;
}

export interface AutoCategorizationRule {
  id: string;
  userId: string;
  keyword: string;
  matchType: AutoRuleMatchType;
  flowType: FlowType;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  active: boolean;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface AutoRuleInput {
  keyword: string;
  matchType: AutoRuleMatchType;
  flowType: FlowType;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  active: boolean;
}

export interface FinancialAccount {
  id: string;
  userId: string;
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
  statementDay: number; // 1-31 or 0 if unset (credit cards)
  paymentDueDay: number; // 1-31 or 0 if unset (credit cards)
  yieldEarned: number;
  lastInterestDate?: string; // YYYY-MM-DD or ''
  cryptoSymbol: string;
  cryptoQuantity: number;
  brandKey: AccountBrandKey;
  colorHex: string;
  sortOrder?: number;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface FinancialAccountInput {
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
  statementDay?: number;
  paymentDueDay?: number;
  yieldEarned: number;
  lastInterestDate?: string;
  cryptoSymbol: string;
  cryptoQuantity: number;
  brandKey: AccountBrandKey;
  colorHex: string;
  notes: string;
}

export interface AccountKindMeta {
  kind: AccountKind;
  label: string;
  shortLabel: string;
  description: string;
  nature: 'asset' | 'liability';
  defaultCurrency: AccountCurrency;
  defaultInstitution: string;
  namePlaceholder: string;
  institutionPlaceholder: string;
  colorHex: string;
}

export const ACCOUNT_KINDS: AccountKindMeta[] = [
  {
    kind: 'savings',
    label: 'Cuenta de ahorros',
    shortLabel: 'Ahorros',
    description: 'Cuentas bancarias o digitales de libre disposición',
    nature: 'asset',
    defaultCurrency: 'COP',
    defaultInstitution: '',
    namePlaceholder: 'Ej. Cuenta nómina, Nequi, Cuenta Nu',
    institutionPlaceholder: 'Ej. Bancolombia, Nu, Nequi, Davivienda',
    colorHex: '#1B4D3E',
  },
  {
    kind: 'savings_box',
    label: 'Cajita / Inversión',
    shortLabel: 'Cajitas e inversión',
    description: 'Cajitas Nu, CDTs, bolsillos o fondos con rendimiento',
    nature: 'asset',
    defaultCurrency: 'COP',
    defaultInstitution: 'Nu',
    namePlaceholder: 'Ej. Cajita Nu fondo emergencia, CDT 90 días',
    institutionPlaceholder: 'Ej. Nu, Lulo, Bancolombia, Tyba',
    colorHex: '#4E7A66',
  },
  {
    kind: 'etf',
    label: 'ETFs',
    shortLabel: 'ETFs',
    description: 'Fondos cotizados en bolsa (S&P 500, QQQ, VOO, CSPX, Trii, Hapi)',
    nature: 'asset',
    defaultCurrency: 'USD',
    defaultInstitution: '',
    namePlaceholder: 'Ej. ETF S&P 500 (VOO), CSPX, QQQM, Portafolio Trii',
    institutionPlaceholder: 'Ej. Hapi, Trii, Interactive Brokers, Tyba, eToro',
    colorHex: '#3F4A73',
  },
  {
    kind: 'crypto',
    label: 'Binance / Cripto',
    shortLabel: 'Binance / Cripto',
    description: 'Productos en USD (Spot, Earn, USDT) convertidos a COP',
    nature: 'asset',
    defaultCurrency: 'USD',
    defaultInstitution: 'Binance',
    namePlaceholder: 'Ej. Binance Earn USDT, Binance Spot',
    institutionPlaceholder: 'Ej. Binance, Ledger, Coinbase',
    colorHex: '#A67432',
  },
  {
    kind: 'cash',
    label: 'Efectivo / Billetera',
    shortLabel: 'Efectivo',
    description: 'Dinero físico disponible o billetera diaria',
    nature: 'asset',
    defaultCurrency: 'COP',
    defaultInstitution: 'Efectivo',
    namePlaceholder: 'Ej. Billetera, Efectivo en casa',
    institutionPlaceholder: 'Ej. Efectivo, Caja menor',
    colorHex: '#4B5E6D',
  },
  {
    kind: 'credit_card',
    label: 'Tarjeta de crédito',
    shortLabel: 'Tarjetas de crédito',
    description: 'Control de cupo total, saldo usado y cupo disponible',
    nature: 'liability',
    defaultCurrency: 'COP',
    defaultInstitution: '',
    namePlaceholder: 'Ej. Tarjeta Nu, Visa Bancolombia',
    institutionPlaceholder: 'Ej. Nu, Bancolombia, RappiCard, Davivienda',
    colorHex: '#A63A3A',
  },
  {
    kind: 'loan',
    label: 'Préstamo / Crédito',
    shortLabel: 'Préstamos',
    description: 'Créditos bancarios, de consumo, vehículo o libranza',
    nature: 'liability',
    defaultCurrency: 'COP',
    defaultInstitution: '',
    namePlaceholder: 'Ej. Crédito vehículo, Libre inversión',
    institutionPlaceholder: 'Ej. Bancolombia, Davivienda, Banco de Bogotá',
    colorHex: '#7A7167',
  },
];

export const ACCOUNT_KIND_MAP: Record<AccountKind, AccountKindMeta> =
  ACCOUNT_KINDS.reduce(
    (acc, item) => {
      acc[item.kind] = item;
      return acc;
    },
    {} as Record<AccountKind, AccountKindMeta>,
  );

export interface AccountBrandMeta {
  key: AccountBrandKey;
  label: string;
  shortLabel: string;
  defaultInstitution: string;
  defaultColorHex: string;
  keywords: string[];
}

export const ACCOUNT_BRANDS: AccountBrandMeta[] = [
  {
    key: 'nu',
    label: 'Nu',
    shortLabel: 'Nu',
    defaultInstitution: 'Nu',
    defaultColorHex: '#820AD1',
    keywords: ['nu', 'nubank', 'cajita nu'],
  },
  {
    key: 'bancolombia',
    label: 'Bancolombia',
    shortLabel: 'Bancolombia',
    defaultInstitution: 'Bancolombia',
    defaultColorHex: '#2C2A29',
    keywords: ['bancolombia'],
  },
  {
    key: 'nequi',
    label: 'Nequi',
    shortLabel: 'Nequi',
    defaultInstitution: 'Nequi',
    defaultColorHex: '#DA0081',
    keywords: ['nequi'],
  },
  {
    key: 'binance',
    label: 'Binance',
    shortLabel: 'Binance',
    defaultInstitution: 'Binance',
    defaultColorHex: '#F0B90B',
    keywords: ['binance', 'usdt', 'bnb'],
  },
  {
    key: 'davivienda',
    label: 'Davivienda',
    shortLabel: 'Davivienda',
    defaultInstitution: 'Davivienda',
    defaultColorHex: '#ED1C27',
    keywords: ['davivienda'],
  },
  {
    key: 'daviplata',
    label: 'DaviPlata',
    shortLabel: 'DaviPlata',
    defaultInstitution: 'DaviPlata',
    defaultColorHex: '#D91E2A',
    keywords: ['daviplata'],
  },
  {
    key: 'lulo',
    label: 'Lulo Bank',
    shortLabel: 'Lulo',
    defaultInstitution: 'Lulo Bank',
    defaultColorHex: '#059669',
    keywords: ['lulo'],
  },
  {
    key: 'rappipay',
    label: 'RappiPay',
    shortLabel: 'Rappi',
    defaultInstitution: 'RappiPay',
    defaultColorHex: '#FF441F',
    keywords: ['rappi', 'rappipay', 'rappicard'],
  },
  {
    key: 'bogota',
    label: 'Banco de Bogotá',
    shortLabel: 'B. Bogotá',
    defaultInstitution: 'Banco de Bogotá',
    defaultColorHex: '#0033A0',
    keywords: ['bogota', 'bogotá'],
  },
  {
    key: 'bbva',
    label: 'BBVA',
    shortLabel: 'BBVA',
    defaultInstitution: 'BBVA',
    defaultColorHex: '#004481',
    keywords: ['bbva'],
  },
  {
    key: 'colpatria',
    label: 'Scotiabank Colpatria',
    shortLabel: 'Colpatria',
    defaultInstitution: 'Scotiabank Colpatria',
    defaultColorHex: '#CC141B',
    keywords: ['colpatria', 'scotiabank'],
  },
  {
    key: 'falabella',
    label: 'Banco Falabella',
    shortLabel: 'Falabella',
    defaultInstitution: 'Banco Falabella',
    defaultColorHex: '#2E8540',
    keywords: ['falabella'],
  },
  {
    key: 'uala',
    label: 'Ualá',
    shortLabel: 'Ualá',
    defaultInstitution: 'Ualá',
    defaultColorHex: '#022A9A',
    keywords: ['uala', 'ualá'],
  },
  {
    key: 'bold',
    label: 'Bold',
    shortLabel: 'Bold',
    defaultInstitution: 'Bold',
    defaultColorHex: '#121E6C',
    keywords: ['bold'],
  },
  {
    key: 'pibank',
    label: 'Pibank',
    shortLabel: 'Pibank',
    defaultInstitution: 'Pibank',
    defaultColorHex: '#D99B00',
    keywords: ['pibank'],
  },
  {
    key: 'efectivo',
    label: 'Efectivo / Billetera',
    shortLabel: 'Efectivo',
    defaultInstitution: 'Efectivo',
    defaultColorHex: '#1B4D3E',
    keywords: ['efectivo', 'billetera', 'caja menor', 'cash'],
  },
  {
    key: 'custom',
    label: 'Otra entidad',
    shortLabel: 'Otra',
    defaultInstitution: '',
    defaultColorHex: '#4B5E6D',
    keywords: [],
  },
];

export const ACCOUNT_BRAND_MAP: Record<AccountBrandKey, AccountBrandMeta> =
  ACCOUNT_BRANDS.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<AccountBrandKey, AccountBrandMeta>,
  );

export const VALID_ACCOUNT_BRAND_KEYS = new Set<string>(
  ACCOUNT_BRANDS.map((b) => b.key),
);

export interface ProductColorSwatch {
  hex: string;
  label: string;
}

export const PRODUCT_COLOR_SWATCHES: ProductColorSwatch[] = [
  { hex: '#820AD1', label: 'Morado Nu' },
  { hex: '#2C2A29', label: 'Carbón' },
  { hex: '#FDDA24', label: 'Amarillo' },
  { hex: '#F0B90B', label: 'Dorado Binance' },
  { hex: '#DA0081', label: 'Fucsia Nequi' },
  { hex: '#ED1C27', label: 'Rojo Davivienda' },
  { hex: '#1B4D3E', label: 'Verde bosque' },
  { hex: '#059669', label: 'Verde Lulo' },
  { hex: '#004481', label: 'Azul BBVA' },
  { hex: '#0033A0', label: 'Azul cobalto' },
  { hex: '#FF441F', label: 'Coral Rappi' },
  { hex: '#4B5E6D', label: 'Pizarra' },
];

export function detectBrandKeyFromText(
  institution: string,
  name: string,
  kind: AccountKind,
): AccountBrandKey {
  const haystack = `${institution} ${name}`.toLowerCase();
  for (const brand of ACCOUNT_BRANDS) {
    if (brand.key === 'custom') continue;
    for (const kw of brand.keywords) {
      // Match whole word for short keywords like "nu" so "anual" or "comuna" doesn't false-match
      if (kw.length <= 3) {
        const regex = new RegExp(`(^|[^a-záéíóúñ])${kw}([^a-záéíóúñ]|$)`, 'i');
        if (regex.test(haystack)) return brand.key;
      } else if (haystack.includes(kw)) {
        return brand.key;
      }
    }
  }
  if (kind === 'cash') return 'efectivo';
  if (kind === 'crypto') return 'binance';
  return 'custom';
}

export function normalizeHexColor(
  raw: string | undefined | null,
  fallback: string,
): string {
  const cleaned = (raw ?? '').trim().toUpperCase();
  if (SCHEMA_LIMITS.HEX_COLOR_REGEX.test(cleaned)) {
    return cleaned;
  }
  return fallback.toUpperCase();
}

export function getColorLabel(hex: string): string {
  const normalized = hex.toUpperCase();
  const match = PRODUCT_COLOR_SWATCHES.find(
    (s) => s.hex.toUpperCase() === normalized,
  );
  return match ? match.label : normalized;
}

export interface Category {
  id: string;
  userId: string;
  name: string;
  type: FlowType;
  colorToken: CategoryColorToken;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  toAccountId: string;
  toAccountName: string;
  description: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  notes: string;
  tags?: string[];
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Debt {
  id: string;
  userId: string;
  title: string;
  creditor: string;
  totalAmount: number;
  paidAmount: number;
  status: DebtStatus;
  startDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface DebtPayment {
  id: string;
  userId: string;
  debtId: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes: string;
  linkedTransactionId: string;
  createdAt?: Date | null;
}

export interface CategoryInput {
  name: string;
  type: FlowType;
  colorToken: CategoryColorToken;
}

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  toAccountId?: string;
  toAccountName?: string;
  description: string;
  date: string;
  notes: string;
  tags?: string[];
}

export interface DebtInput {
  title: string;
  creditor: string;
  totalAmount: number;
  startDate: string;
  dueDate: string;
  notes: string;
}

export interface DebtPaymentInput {
  amount: number;
  date: string;
  notes: string;
  recordAsExpense: boolean;
  expenseCategoryId?: string;
  expenseCategoryName?: string;
  expenseAccountId?: string;
  expenseAccountName?: string;
}

export interface CategoryColorMeta {
  token: CategoryColorToken;
  label: string;
  barClass: string;
  swatchHex: string;
}

export const CATEGORY_COLORS: CategoryColorMeta[] = [
  { token: 'forest', label: 'Bosque', barClass: 'bg-[#1B4D3E]', swatchHex: '#1B4D3E' },
  { token: 'sage', label: 'Salvia', barClass: 'bg-[#4E7A66]', swatchHex: '#4E7A66' },
  { token: 'ochre', label: 'Ocre', barClass: 'bg-[#A67432]', swatchHex: '#A67432' },
  { token: 'amber', label: 'Ámbar', barClass: 'bg-[#C48B3B]', swatchHex: '#C48B3B' },
  { token: 'crimson', label: 'Carmesí', barClass: 'bg-[#A63A3A]', swatchHex: '#A63A3A' },
  { token: 'slate', label: 'Pizarra', barClass: 'bg-[#4B5E6D]', swatchHex: '#4B5E6D' },
  { token: 'indigo', label: 'Índigo', barClass: 'bg-[#3F4A73]', swatchHex: '#3F4A73' },
  { token: 'stone', label: 'Piedra', barClass: 'bg-[#7A7167]', swatchHex: '#7A7167' },
];

export const CATEGORY_COLOR_MAP: Record<CategoryColorToken, CategoryColorMeta> =
  CATEGORY_COLORS.reduce(
    (acc, item) => {
      acc[item.token] = item;
      return acc;
    },
    {} as Record<CategoryColorToken, CategoryColorMeta>,
  );

export const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: FlowType;
  colorToken: CategoryColorToken;
}> = [
  { name: 'Salario', type: 'income', colorToken: 'forest' },
  { name: 'Honorarios', type: 'income', colorToken: 'sage' },
  { name: 'Otros ingresos', type: 'income', colorToken: 'slate' },
  { name: 'Arriendo y vivienda', type: 'expense', colorToken: 'stone' },
  { name: 'Mercado', type: 'expense', colorToken: 'forest' },
  { name: 'Transporte', type: 'expense', colorToken: 'slate' },
  { name: 'Servicios públicos', type: 'expense', colorToken: 'ochre' },
  { name: 'Restaurantes', type: 'expense', colorToken: 'amber' },
  { name: 'Salud', type: 'expense', colorToken: 'crimson' },
  { name: 'Entretenimiento', type: 'expense', colorToken: 'indigo' },
  { name: 'Trabajo', type: 'expense', colorToken: 'sage' },
  { name: 'Otros gastos', type: 'expense', colorToken: 'stone' },
];

export type RecurringFrequency =
  | 'monthly'
  | 'biweekly'
  | 'weekly'
  | 'quarterly'
  | 'yearly';

export interface RecurringFrequencyMeta {
  value: RecurringFrequency;
  label: string;
  shortLabel: string;
  monthlyMultiplier: number;
}

export const RECURRING_FREQUENCIES: RecurringFrequencyMeta[] = [
  { value: 'monthly', label: 'Mensual', shortLabel: 'Mensual', monthlyMultiplier: 1 },
  { value: 'biweekly', label: 'Quincenal', shortLabel: 'Quincenal', monthlyMultiplier: 2 },
  { value: 'weekly', label: 'Semanal', shortLabel: 'Semanal', monthlyMultiplier: 52 / 12 },
  { value: 'quarterly', label: 'Trimestral', shortLabel: 'Trimestral', monthlyMultiplier: 1 / 3 },
  { value: 'yearly', label: 'Anual', shortLabel: 'Anual', monthlyMultiplier: 1 / 12 },
];

export const RECURRING_FREQUENCY_MAP: Record<
  RecurringFrequency,
  RecurringFrequencyMeta
> = RECURRING_FREQUENCIES.reduce(
  (acc, item) => {
    acc[item.value] = item;
    return acc;
  },
  {} as Record<RecurringFrequency, RecurringFrequencyMeta>,
);

export const VALID_RECURRING_FREQUENCIES = new Set<string>(
  RECURRING_FREQUENCIES.map((f) => f.value),
);

export function toMonthlyRecurringAmount(
  amount: number,
  frequency: RecurringFrequency,
): number {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const meta = RECURRING_FREQUENCY_MAP[frequency];
  return Math.round(safe * (meta ? meta.monthlyMultiplier : 1));
}

export type RecurringSection = 'personal' | 'work';

export interface RecurringSectionMeta {
  value: RecurringSection;
  label: string;
  description: string;
}

export const RECURRING_SECTIONS: RecurringSectionMeta[] = [
  {
    value: 'personal',
    label: 'Personal',
    description: 'Hogar, servicios, suscripciones y gastos personales',
  },
  {
    value: 'work',
    label: 'Trabajo',
    description: 'Herramientas, oficina, software, seguridad social y operación laboral',
  },
];

export const RECURRING_SECTION_MAP: Record<
  RecurringSection,
  RecurringSectionMeta
> = RECURRING_SECTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item;
    return acc;
  },
  {} as Record<RecurringSection, RecurringSectionMeta>,
);

export const VALID_RECURRING_SECTIONS = new Set<string>(
  RECURRING_SECTIONS.map((s) => s.value),
);

export interface RecurringExpense {
  id: string;
  userId: string;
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
  lastPaidMonth: string; // YYYY-MM or ''
  lastPaidDate: string; // YYYY-MM-DD or ''
  lastPaidAmount: number;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface RecurringExpenseInput {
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
  notes: string;
}

export interface CategoryBudget {
  id: string; // Equals categoryId
  userId: string;
  categoryId: string;
  categoryName: string;
  monthlyLimit: number;
  alertThresholdPct: number;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CategoryBudgetInput {
  categoryId: string;
  categoryName: string;
  monthlyLimit: number;
  alertThresholdPct: number;
  notes: string;
}

export type SavingsGoalStatus = 'active' | 'completed';

export interface SavingsGoal {
  id: string;
  userId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  linkedAccountId: string;
  linkedAccountName: string;
  monthlyContribution: number;
  targetDate: string; // YYYY-MM-DD or ''
  colorHex: string;
  status: SavingsGoalStatus;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface SavingsGoalInput {
  name: string;
  targetAmount: number;
  currentAmount: number;
  linkedAccountId: string;
  linkedAccountName: string;
  monthlyContribution: number;
  targetDate: string;
  colorHex: string;
  notes: string;
}

export const GOAL_COLOR_SWATCHES: ProductColorSwatch[] = [
  { hex: '#1B4D3E', label: 'Bosque' },
  { hex: '#4E7A66', label: 'Salvia' },
  { hex: '#A67432', label: 'Ocre' },
  { hex: '#4B5E6D', label: 'Pizarra' },
  { hex: '#3F4A73', label: 'Índigo' },
  { hex: '#820AD1', label: 'Morado Nu' },
  { hex: '#A63A3A', label: 'Carmesí' },
  { hex: '#7A7167', label: 'Piedra' },
];

export type ReceivableStatus = 'pending' | 'settled';
export type ReceivableKind = 'loan' | 'shared_expense';

export interface Receivable {
  id: string;
  userId: string;
  personName: string;
  title: string;
  kind: ReceivableKind;
  totalAmount: number;
  collectedAmount: number;
  status: ReceivableStatus;
  date: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD or ''
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ReceivableInput {
  personName: string;
  title: string;
  kind: ReceivableKind;
  totalAmount: number;
  date: string;
  dueDate: string;
  notes: string;
}

export interface ReceivableCollectionInput {
  amount: number;
  date: string;
  notes: string;
  recordAsIncome: boolean;
  incomeCategoryId?: string;
  incomeCategoryName?: string;
  incomeAccountId?: string;
  incomeAccountName?: string;
}

export type BalanceUpdateSource = 'manual' | 'screenshot' | 'interest';

export interface BalanceUpdateLog {
  id: string;
  userId: string;
  accountId: string;
  accountName: string;
  institution: string;
  accountKind: AccountKind;
  currency: AccountCurrency;
  previousBalance: number;
  newBalance: number;
  delta: number;
  deltaCOP: number;
  previousCryptoQuantity: number;
  newCryptoQuantity: number;
  cryptoSymbol: string;
  source: BalanceUpdateSource;
  date: string; // YYYY-MM-DD
  linkedTransactionId: string;
  notes: string;
  createdAt?: Date | null;
}

export type ReceiptCaptureKind =
  | 'movement'
  | 'balance_update'
  | 'batch'
  | 'manual_photo';

export interface ReceiptCapture {
  id: string;
  userId: string;
  kind: ReceiptCaptureKind;
  title: string;
  entity: string;
  amountCOP: number;
  date: string; // YYYY-MM-DD
  accountName: string;
  summary: string;
  fileName: string;
  createdAt?: Date | null;
}

export interface ReceiptCaptureInput {
  kind: ReceiptCaptureKind;
  title: string;
  entity: string;
  amountCOP: number;
  date: string;
  accountName: string;
  summary: string;
  fileName: string;
}
