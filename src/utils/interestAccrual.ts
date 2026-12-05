import {
  SCHEMA_LIMITS,
  type AccountCurrency,
  type FinancialAccount,
} from '../types/finance';
import { getTodayDateKey } from './format';

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ACCRUAL_DAYS_PER_PASS = 365;

export interface PendingAccountInterest {
  account: FinancialAccount;
  anchorDate: string;
  targetDate: string;
  elapsedDays: number;
  interestAmount: number;
  nextBalance: number;
  nextYieldEarned: number;
}

export function isAutoInterestAccount(account: FinancialAccount): boolean {
  return (
    (account.kind === 'savings_box' || account.kind === 'savings') &&
    Number.isFinite(account.annualRate) &&
    account.annualRate > 0 &&
    Number.isFinite(account.balance) &&
    account.balance > 0
  );
}

/**
 * Exact Colombian Efectivo Anual (% E.A.) daily compound rate:
 * r_daily = (1 + EA)^(1/365) - 1
 */
export function calculateDailyEffectiveRate(annualRateEA: number): number {
  if (!Number.isFinite(annualRateEA) || annualRateEA <= 0) return 0;
  return Math.pow(1 + annualRateEA / 100, 1 / 365) - 1;
}

export function calculateEstimatedDailyInterest(
  balance: number,
  annualRateEA: number,
): number {
  if (!Number.isFinite(balance) || balance <= 0) return 0;
  return balance * calculateDailyEffectiveRate(annualRateEA);
}

export function calculateEstimatedMonthlyInterest(
  balance: number,
  annualRateEA: number,
): number {
  if (!Number.isFinite(balance) || balance <= 0) return 0;
  if (!Number.isFinite(annualRateEA) || annualRateEA <= 0) return 0;
  return balance * (Math.pow(1 + annualRateEA / 100, 30 / 365) - 1);
}

export function calculateCompoundInterestForDays(
  balance: number,
  annualRateEA: number,
  days: number,
  currency: AccountCurrency,
): { rawInterest: number; roundedInterest: number; nextBalance: number } {
  if (
    !Number.isFinite(balance) ||
    balance <= 0 ||
    !Number.isFinite(annualRateEA) ||
    annualRateEA <= 0 ||
    !Number.isFinite(days) ||
    days <= 0
  ) {
    return { rawInterest: 0, roundedInterest: 0, nextBalance: balance };
  }

  const factor = Math.pow(1 + annualRateEA / 100, days / 365) - 1;
  const rawInterest = balance * factor;

  if (currency === 'USD') {
    const roundedInterest = Math.round(rawInterest * 100) / 100;
    const nextBalance = Math.round((balance + roundedInterest) * 100) / 100;
    return { rawInterest, roundedInterest, nextBalance };
  }

  const roundedInterest = Math.round(rawInterest);
  const nextBalance = Math.round(balance + roundedInterest);
  return { rawInterest, roundedInterest, nextBalance };
}

export function dateToLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffCalendarDays(
  fromDateKey: string,
  toDateKey: string,
): number {
  if (!DATE_KEY_REGEX.test(fromDateKey) || !DATE_KEY_REGEX.test(toDateKey)) {
    return 0;
  }
  const [fy, fm, fd] = fromDateKey.split('-').map(Number);
  const [ty, tm, td] = toDateKey.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.floor((toUtc - fromUtc) / 86_400_000);
}

export function resolveInterestAnchorDate(
  account: FinancialAccount,
  fallbackTodayKey?: string,
): string {
  if (
    typeof account.lastInterestDate === 'string' &&
    DATE_KEY_REGEX.test(account.lastInterestDate)
  ) {
    return account.lastInterestDate;
  }
  if (account.updatedAt instanceof Date && !Number.isNaN(account.updatedAt.getTime())) {
    return dateToLocalDateKey(account.updatedAt);
  }
  if (account.createdAt instanceof Date && !Number.isNaN(account.createdAt.getTime())) {
    return dateToLocalDateKey(account.createdAt);
  }
  return fallbackTodayKey ?? getTodayDateKey();
}

export function computePendingAccountInterest(
  account: FinancialAccount,
  todayKey: string = getTodayDateKey(),
): PendingAccountInterest | null {
  if (!isAutoInterestAccount(account)) return null;

  const anchorDate = resolveInterestAnchorDate(account, todayKey);
  const rawElapsed = diffCalendarDays(anchorDate, todayKey);
  if (rawElapsed <= 0) return null;

  const elapsedDays = Math.min(rawElapsed, MAX_ACCRUAL_DAYS_PER_PASS);
  const { roundedInterest, nextBalance } = calculateCompoundInterestForDays(
    account.balance,
    account.annualRate,
    elapsedDays,
    account.currency,
  );

  // Do not advance lastInterestDate until at least 1 COP (or $0.01 USD) has accrued
  if (roundedInterest <= 0) return null;

  const currentYield = Number.isFinite(account.yieldEarned)
    ? Math.max(0, account.yieldEarned)
    : 0;
  const clampedNextBalance = Math.min(SCHEMA_LIMITS.AMOUNT_MAX, nextBalance);
  const nextYieldEarned = Math.min(
    SCHEMA_LIMITS.AMOUNT_MAX,
    account.currency === 'USD'
      ? Math.round((currentYield + roundedInterest) * 100) / 100
      : Math.round(currentYield + roundedInterest),
  );

  return {
    account,
    anchorDate,
    targetDate: todayKey,
    elapsedDays,
    interestAmount: roundedInterest,
    nextBalance: clampedNextBalance,
    nextYieldEarned,
  };
}

export function computePendingInterestsForAccounts(
  accounts: FinancialAccount[],
  todayKey: string = getTodayDateKey(),
): PendingAccountInterest[] {
  const results: PendingAccountInterest[] = [];
  for (const acc of accounts) {
    const pending = computePendingAccountInterest(acc, todayKey);
    if (pending) results.push(pending);
  }
  return results;
}
