import type { BinancePriceMap } from '../services/binanceService';
import {
  CONSOLIDATION_GROUP_LABELS,
  SCHEMA_LIMITS,
  inferDefaultConsolidationGroup,
  type AccountCurrency,
  type AccountKind,
  type AssetConsolidationGroup,
  type Debt,
  type FinancialAccount,
  type FlowType,
  type TransactionType,
} from '../types/finance';

const copFormatter = new Intl.NumberFormat('es-CO', {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const usdFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const cryptoQtyFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 8,
});

let privacyMaskingEnabled = false;

export function setPrivacyMasking(enabled: boolean): void {
  privacyMaskingEnabled = enabled;
}

export function isPrivacyMaskingEnabled(): boolean {
  return privacyMaskingEnabled;
}

export function formatCOP(
  amount: number,
  options?: { showSign?: boolean; type?: TransactionType; unmask?: boolean },
): string {
  if (privacyMaskingEnabled && !options?.unmask) {
    if (options?.type === 'income') {
      return '+ $ ••••';
    }
    if (options?.type === 'expense') {
      return '− $ ••••';
    }
    return '$ ••••';
  }

  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = copFormatter.format(Math.abs(safeAmount));

  if (options?.type === 'income') {
    return `+ $ ${absFormatted}`;
  }
  if (options?.type === 'expense') {
    return `− $ ${absFormatted}`;
  }
  if (options?.showSign) {
    if (safeAmount > 0) return `+ $ ${absFormatted}`;
    if (safeAmount < 0) return `− $ ${absFormatted}`;
  } else if (safeAmount < 0) {
    return `− $ ${absFormatted}`;
  }

  return `$ ${absFormatted}`;
}

export function formatUSD(
  amount: number,
  options?: { unmask?: boolean },
): string {
  if (privacyMaskingEnabled && !options?.unmask) {
    return 'US$ ••••';
  }
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const sign = safeAmount < 0 ? '− ' : '';
  return `${sign}US$ ${usdFormatter.format(Math.abs(safeAmount))}`;
}

export function formatCryptoUnitPriceUSD(price: number): string {
  const safe = Number.isFinite(price) && price >= 0 ? price : 0;
  let minDecimals = 2;
  let maxDecimals = 2;
  if (safe > 0 && safe < 0.00001) {
    minDecimals = 8;
    maxDecimals = 8;
  } else if (safe >= 0.00001 && safe < 0.001) {
    minDecimals = 6;
    maxDecimals = 7;
  } else if (safe >= 0.001 && safe < 0.01) {
    minDecimals = 5;
    maxDecimals = 6;
  } else if (safe >= 0.01 && safe < 1) {
    minDecimals = 4;
    maxDecimals = 4;
  } else if (safe >= 1 && safe < 10) {
    minDecimals = 2;
    maxDecimals = 3;
  }

  const formatted = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  }).format(safe);

  return `US$ ${formatted}`;
}

export function formatCryptoQuantity(
  quantity: number,
  options?: { unmask?: boolean },
): string {
  if (privacyMaskingEnabled && !options?.unmask) {
    return '••••';
  }
  const safe = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  return cryptoQtyFormatter.format(safe);
}

export function formatCryptoQuantityInput(quantity: number): string {
  if (!Number.isFinite(quantity) || quantity <= 0) return '';
  if (quantity >= 1_000_000) {
    return quantity.toFixed(2).replace(/\.?0+$/, '');
  }
  return quantity.toFixed(8).replace(/\.?0+$/, '');
}

export function formatPercentChange24h(pct: number): string {
  const safe = Number.isFinite(pct) ? pct : 0;
  const formatted = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  if (safe > 0.005) return `+${formatted}%`;
  if (safe < -0.005) return `−${formatted}%`;
  return `0,00%`;
}

export function formatCurrencyAmount(
  amount: number,
  currency: AccountCurrency,
  options?: { unmask?: boolean },
): string {
  return currency === 'USD'
    ? formatUSD(amount, options)
    : formatCOP(amount, options);
}

export function formatCOPDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const numeric = Number(digits.slice(0, 12));
  if (!Number.isFinite(numeric)) return '';
  if (numeric === 0 && raw.trim() === '0') return '0';
  if (numeric === 0) return '';
  return copFormatter.format(numeric);
}

export function parseCOPInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = parseInt(digits.slice(0, 12), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sanitizeUSDInput(raw: string): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  if (parts.length === 1) return parts[0].slice(0, 10);
  return `${parts[0].slice(0, 10)}.${parts.slice(1).join('').slice(0, 2)}`;
}

export function parseUSDInput(raw: string): number {
  const cleaned = sanitizeUSDInput(raw);
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

export function sanitizeCryptoQuantityInput(raw: string): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = normalized.split('.');
  if (parts.length === 1) return parts[0].slice(0, 12);
  return `${parts[0].slice(0, 12)}.${parts.slice(1).join('').slice(0, 8)}`;
}

export function parseCryptoQuantityInput(raw: string): number {
  const cleaned = sanitizeCryptoQuantityInput(raw);
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  if (num >= 1_000_000) return Math.round(num * 100) / 100;
  if (num >= 1_000) return Math.round(num * 10_000) / 10_000;
  return Math.round(num * 100_000_000) / 100_000_000;
}

export function isLiabilityKind(kind: AccountKind): boolean {
  return kind === 'credit_card' || kind === 'loan';
}

export function isLiveCryptoAccount(account: FinancialAccount): boolean {
  return account.kind === 'crypto' && account.cryptoSymbol.trim().length >= 2;
}

export function toCOP(
  amount: number,
  currency: AccountCurrency,
  usdToCopRate: number,
): number {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return Math.round(safe * usdToCopRate);
  }
  return Math.round(safe);
}

export interface LiveAccountValuation {
  isLiveCrypto: boolean;
  hasLivePrice: boolean;
  unitPriceUSD: number | null;
  change24hPct: number | null;
  valueUSD: number;
  valueCOP: number;
}

export function resolveAccountLiveValuation(
  account: FinancialAccount,
  usdToCopRate: number,
  binancePrices?: BinancePriceMap,
): LiveAccountValuation {
  if (isLiveCryptoAccount(account)) {
    const ticker = binancePrices?.[account.cryptoSymbol.toUpperCase()];
    if (ticker && ticker.priceUSD > 0) {
      const valueUSD = Math.round(account.cryptoQuantity * ticker.priceUSD * 100) / 100;
      const valueCOP = Math.round(valueUSD * usdToCopRate);
      return {
        isLiveCrypto: true,
        hasLivePrice: true,
        unitPriceUSD: ticker.priceUSD,
        change24hPct: ticker.change24hPct,
        valueUSD,
        valueCOP,
      };
    }

    // Fallback to persisted USD snapshot while Binance feed initializes
    const fallbackUSD = account.balance;
    return {
      isLiveCrypto: true,
      hasLivePrice: false,
      unitPriceUSD:
        account.cryptoQuantity > 0 && fallbackUSD > 0
          ? fallbackUSD / account.cryptoQuantity
          : null,
      change24hPct: null,
      valueUSD: fallbackUSD,
      valueCOP: Math.round(fallbackUSD * usdToCopRate),
    };
  }

  const valueCOP = toCOP(account.balance, account.currency, usdToCopRate);
  const valueUSD =
    account.currency === 'USD'
      ? account.balance
      : Math.round((account.balance / Math.max(usdToCopRate, 1)) * 100) / 100;

  return {
    isLiveCrypto: false,
    hasLivePrice: false,
    unitPriceUSD: null,
    change24hPct: null,
    valueUSD,
    valueCOP,
  };
}

export function computeTransactionAccountDelta(
  txType: FlowType,
  txAmountCOP: number,
  account: FinancialAccount,
  usdToCopRate: number,
): number {
  const nativeAmount =
    account.currency === 'USD'
      ? Math.round((txAmountCOP / Math.max(usdToCopRate, 1)) * 100) / 100
      : Math.round(txAmountCOP);

  if (isLiabilityKind(account.kind)) {
    return txType === 'expense' ? nativeAmount : -nativeAmount;
  }

  return txType === 'income' ? nativeAmount : -nativeAmount;
}

export function collectTransactionAccountDeltas(
  tx: {
    type: TransactionType;
    amount: number;
    accountId: string;
    toAccountId?: string;
  },
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Array<{ account: FinancialAccount; delta: number }> {
  const result: Array<{ account: FinancialAccount; delta: number }> = [];

  if (tx.type === 'transfer') {
    if (tx.accountId) {
      const fromAcc = accounts.find((a) => a.id === tx.accountId);
      if (fromAcc) {
        result.push({
          account: fromAcc,
          delta: computeTransactionAccountDelta(
            'expense',
            tx.amount,
            fromAcc,
            usdToCopRate,
          ),
        });
      }
    }
    if (tx.toAccountId) {
      const toAcc = accounts.find((a) => a.id === tx.toAccountId);
      if (toAcc) {
        result.push({
          account: toAcc,
          delta: computeTransactionAccountDelta(
            'income',
            tx.amount,
            toAcc,
            usdToCopRate,
          ),
        });
      }
    }
    return result;
  }

  if (tx.accountId) {
    const acc = accounts.find((a) => a.id === tx.accountId);
    if (acc) {
      result.push({
        account: acc,
        delta: computeTransactionAccountDelta(
          tx.type,
          tx.amount,
          acc,
          usdToCopRate,
        ),
      });
    }
  }
  return result;
}

export function applyBalanceDelta(
  currentBalance: number,
  delta: number,
  currency: AccountCurrency,
): number {
  const safeBase = Number.isFinite(currentBalance) ? currentBalance : 0;
  const safeDelta = Number.isFinite(delta) ? delta : 0;
  const raw = safeBase + safeDelta;
  const clamped = Math.min(SCHEMA_LIMITS.AMOUNT_MAX, Math.max(0, raw));
  if (currency === 'USD') {
    return Math.round(clamped * 100) / 100;
  }
  return Math.round(clamped);
}

export function resolveAccountConsolidationGroup(
  account: FinancialAccount,
): AssetConsolidationGroup | '' {
  if (isLiabilityKind(account.kind)) return '';
  if (account.kind === 'crypto') return 'crypto';
  if (
    account.consolidationGroup === 'savings' ||
    account.consolidationGroup === 'liquidity' ||
    account.consolidationGroup === 'investment'
  ) {
    return account.consolidationGroup;
  }
  return inferDefaultConsolidationGroup(
    account.kind,
    account.brandKey,
    account.institution,
    account.name,
  );
}

export interface AssetBucketSummary {
  key: AssetConsolidationGroup;
  label: string;
  subtitle: string;
  amountCOP: number;
  amountUSD?: number;
  percentage: number;
  count: number;
  colorHex: string;
}

export interface PortfolioConsolidation {
  totalAssetsCOP: number;
  totalLiabilitiesCOP: number;
  netWorthCOP: number;
  totalYieldEarnedCOP: number;
  totalYieldEarnedUSD: number;
  yieldingAccountCount: number;
  savingsCOP: number;
  savingsBoxCOP: number;
  etfCOP: number;
  ahorroCOP: number;
  liquidityCOP: number;
  investmentCOP: number;
  cryptoCOP: number;
  cryptoUSD: number;
  cryptoWeightedChange24hPct: number | null;
  cashCOP: number;
  creditCardsUsedCOP: number;
  creditCardsLimitCOP: number;
  creditCardsAvailableCOP: number;
  creditCardsManagementFeeCOP: number;
  loansAccountsCOP: number;
  standaloneDebtsCOP: number;
  assetCount: number;
  liabilityCount: number;
  assetBuckets: AssetBucketSummary[];
}

export function computePortfolioConsolidation(
  accounts: FinancialAccount[],
  debts: Debt[],
  usdToCopRate: number,
  binancePrices?: BinancePriceMap,
): PortfolioConsolidation {
  let savingsCOP = 0;
  let savingsBoxCOP = 0;
  let etfCOP = 0;
  let ahorroCOP = 0;
  let ahorroCount = 0;
  let liquidityCOP = 0;
  let liquidityCount = 0;
  let investmentCOP = 0;
  let investmentCount = 0;
  let cryptoCOP = 0;
  let cryptoUSD = 0;
  let cryptoCount = 0;
  let cryptoLiveWeightSum = 0;
  let cryptoWeightedDeltaSum = 0;
  let cashCOP = 0;

  let totalYieldEarnedCOP = 0;
  let totalYieldEarnedUSD = 0;
  let yieldingAccountCount = 0;

  let creditCardsUsedCOP = 0;
  let creditCardsLimitCOP = 0;
  let creditCardsManagementFeeCOP = 0;
  let loansAccountsCOP = 0;
  let assetCount = 0;
  let liabilityCount = 0;

  for (const acc of accounts) {
    const valuation = resolveAccountLiveValuation(
      acc,
      usdToCopRate,
      binancePrices,
    );
    const balanceCOP = valuation.valueCOP;

    if (!isLiabilityKind(acc.kind) && acc.yieldEarned > 0) {
      totalYieldEarnedCOP += toCOP(acc.yieldEarned, acc.currency, usdToCopRate);
      if (acc.currency === 'USD') {
        totalYieldEarnedUSD += acc.yieldEarned;
      }
      yieldingAccountCount += 1;
    }

    if (isLiabilityKind(acc.kind)) {
      if (acc.kind === 'credit_card') {
        creditCardsUsedCOP += balanceCOP;
        creditCardsLimitCOP += toCOP(acc.creditLimit, acc.currency, usdToCopRate);
        creditCardsManagementFeeCOP += Math.max(0, Math.round(acc.managementFee || 0));
      } else {
        loansAccountsCOP += balanceCOP;
      }
      liabilityCount += 1;
      continue;
    }

    // Track legacy kind totals as well
    if (acc.kind === 'savings') savingsCOP += balanceCOP;
    else if (acc.kind === 'savings_box') savingsBoxCOP += balanceCOP;
    else if (acc.kind === 'etf') etfCOP += balanceCOP;
    else if (acc.kind === 'cash') cashCOP += balanceCOP;

    const group = resolveAccountConsolidationGroup(acc);
    assetCount += 1;

    if (group === 'crypto') {
      cryptoCOP += balanceCOP;
      cryptoUSD += valuation.valueUSD;
      if (
        valuation.isLiveCrypto &&
        valuation.hasLivePrice &&
        valuation.change24hPct !== null &&
        valuation.valueUSD > 0
      ) {
        cryptoLiveWeightSum += valuation.valueUSD;
        cryptoWeightedDeltaSum += valuation.valueUSD * valuation.change24hPct;
      }
      cryptoCount += 1;
    } else if (group === 'investment') {
      investmentCOP += balanceCOP;
      investmentCount += 1;
    } else if (group === 'liquidity') {
      liquidityCOP += balanceCOP;
      liquidityCount += 1;
    } else {
      ahorroCOP += balanceCOP;
      ahorroCount += 1;
    }
  }

  let standaloneDebtsCOP = 0;
  for (const debt of debts) {
    if (debt.status === 'active') {
      standaloneDebtsCOP += Math.max(0, debt.totalAmount - debt.paidAmount);
    }
  }

  const totalAssetsCOP = ahorroCOP + liquidityCOP + investmentCOP + cryptoCOP;
  const totalLiabilitiesCOP =
    creditCardsUsedCOP + loansAccountsCOP + standaloneDebtsCOP;
  const netWorthCOP = totalAssetsCOP - totalLiabilitiesCOP;
  const creditCardsAvailableCOP = Math.max(
    0,
    creditCardsLimitCOP - creditCardsUsedCOP,
  );

  const cryptoWeightedChange24hPct =
    cryptoLiveWeightSum > 0
      ? cryptoWeightedDeltaSum / cryptoLiveWeightSum
      : null;

  const roundedCryptoUSD = Math.round(cryptoUSD * 100) / 100;

  const rawBuckets: Array<Omit<AssetBucketSummary, 'percentage'>> = [
    {
      key: 'savings',
      label: CONSOLIDATION_GROUP_LABELS.savings.label,
      subtitle: CONSOLIDATION_GROUP_LABELS.savings.subtitle,
      amountCOP: ahorroCOP,
      count: ahorroCount,
      colorHex: CONSOLIDATION_GROUP_LABELS.savings.colorHex,
    },
    {
      key: 'liquidity',
      label: CONSOLIDATION_GROUP_LABELS.liquidity.label,
      subtitle: CONSOLIDATION_GROUP_LABELS.liquidity.subtitle,
      amountCOP: liquidityCOP,
      count: liquidityCount,
      colorHex: CONSOLIDATION_GROUP_LABELS.liquidity.colorHex,
    },
    {
      key: 'investment',
      label: CONSOLIDATION_GROUP_LABELS.investment.label,
      subtitle: CONSOLIDATION_GROUP_LABELS.investment.subtitle,
      amountCOP: investmentCOP,
      count: investmentCount,
      colorHex: CONSOLIDATION_GROUP_LABELS.investment.colorHex,
    },
    {
      key: 'crypto',
      label: CONSOLIDATION_GROUP_LABELS.crypto.label,
      subtitle: CONSOLIDATION_GROUP_LABELS.crypto.subtitle,
      amountCOP: cryptoCOP,
      amountUSD: roundedCryptoUSD,
      count: cryptoCount,
      colorHex: CONSOLIDATION_GROUP_LABELS.crypto.colorHex,
    },
  ];

  const assetBuckets: AssetBucketSummary[] =
    assetCount > 0
      ? rawBuckets.map((b) => ({
          ...b,
          percentage:
            totalAssetsCOP > 0
              ? Math.round((b.amountCOP / totalAssetsCOP) * 100)
              : 0,
        }))
      : [];

  return {
    totalAssetsCOP,
    totalLiabilitiesCOP,
    netWorthCOP,
    totalYieldEarnedCOP,
    totalYieldEarnedUSD: Math.round(totalYieldEarnedUSD * 100) / 100,
    yieldingAccountCount,
    savingsCOP,
    savingsBoxCOP,
    etfCOP,
    ahorroCOP,
    liquidityCOP,
    investmentCOP,
    cryptoCOP,
    cryptoUSD: roundedCryptoUSD,
    cryptoWeightedChange24hPct,
    cashCOP,
    creditCardsUsedCOP,
    creditCardsLimitCOP,
    creditCardsAvailableCOP,
    creditCardsManagementFeeCOP,
    loansAccountsCOP,
    standaloneDebtsCOP,
    assetCount,
    liabilityCount,
    assetBuckets,
  };
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayDateKey().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const date = new Date(year, monthIndex + delta, 1);
  const nextY = date.getFullYear();
  const nextM = String(date.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_MONTH_NAMES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIndex = Number(mStr) - 1;
  const name = MONTH_NAMES[mIndex] ?? mStr;
  return `${name} ${yStr}`;
}

export function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const day = Number(parts[2]);
  const monthIdx = Number(parts[1]) - 1;
  const shortMonth = SHORT_MONTH_NAMES[monthIdx] ?? parts[1];
  return `${day} ${shortMonth}`;
}

export function formatFullDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const year = parts[0];
  const day = Number(parts[2]);
  const monthIdx = Number(parts[1]) - 1;
  const monthName = (MONTH_NAMES[monthIdx] ?? parts[1]).toLowerCase();
  return `${day} de ${monthName} de ${year}`;
}

export interface LiveCryptoVariationItem {
  account: FinancialAccount;
  symbol: string;
  previousUSD: number;
  liveUSD: number;
  previousCOP: number;
  liveCOP: number;
  deltaUSD: number;
  deltaCOP: number;
  unitPriceUSD: number;
}

/**
 * Finds live Binance crypto holdings whose current real-time valuation in COP
 * differs from the last saved balance baseline by at least `minDeltaCOP`.
 */
export function findUnsyncedLiveCryptoVariations(
  accounts: FinancialAccount[],
  usdToCopRate: number,
  binancePrices: BinancePriceMap,
  minDeltaCOP = 100,
): LiveCryptoVariationItem[] {
  const items: LiveCryptoVariationItem[] = [];
  for (const acc of accounts) {
    if (!isLiveCryptoAccount(acc)) continue;
    const liveVal = resolveAccountLiveValuation(acc, usdToCopRate, binancePrices);
    if (!liveVal.hasLivePrice || !liveVal.unitPriceUSD || liveVal.unitPriceUSD <= 0) {
      continue;
    }
    const previousUSD = Math.round(acc.balance * 100) / 100;
    const liveUSD = Math.round(liveVal.valueUSD * 100) / 100;
    const previousCOP = toCOP(previousUSD, 'USD', usdToCopRate);
    const liveCOP = Math.round(liveVal.valueCOP);
    const deltaCOP = Math.round(liveCOP - previousCOP);
    if (Math.abs(deltaCOP) < minDeltaCOP) continue;

    items.push({
      account: acc,
      symbol: acc.cryptoSymbol.toUpperCase(),
      previousUSD,
      liveUSD,
      previousCOP,
      liveCOP,
      deltaUSD: Math.round((liveUSD - previousUSD) * 100) / 100,
      deltaCOP,
      unitPriceUSD: liveVal.unitPriceUSD,
    });
  }
  return items;
}
