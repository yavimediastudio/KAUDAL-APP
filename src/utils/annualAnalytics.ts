import type { BinancePriceMap } from '../services/binanceService';
import {
  CATEGORY_COLOR_MAP,
  type Category,
  type Debt,
  type FinancialAccount,
  type Transaction,
} from '../types/finance';
import { computePortfolioConsolidation, getTodayDateKey } from './format';

export const UVT_2026_COP = 52_374;
export const RENTA_THRESHOLD_UVT = 1400; // Ingresos, compras o consignaciones >= 1.400 UVT
export const RENTA_THRESHOLD_COP = UVT_2026_COP * RENTA_THRESHOLD_UVT;
export const PATRIMONY_THRESHOLD_UVT = 4500;
export const PATRIMONY_THRESHOLD_COP = UVT_2026_COP * PATRIMONY_THRESHOLD_UVT;

const SHORT_MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const FULL_MONTHS = [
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

export function getAvailableMonths(transactions: Transaction[]): string[] {
  const todayMonth = getTodayDateKey().slice(0, 7);
  const [cy, cm] = todayMonth.split('-').map(Number);
  const prevDate = new Date(cy, cm - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const set = new Set<string>([todayMonth, prevMonth]);
  for (const tx of transactions) {
    if (tx.monthKey && /^\d{4}-\d{2}$/.test(tx.monthKey)) {
      set.add(tx.monthKey);
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getAvailableYears(transactions: Transaction[]): number[] {
  const currentYear = Number(getTodayDateKey().slice(0, 4));
  const set = new Set<number>([currentYear]);
  for (const tx of transactions) {
    const y = Number(tx.date.slice(0, 4));
    if (y >= 2020 && y <= 2100) set.add(y);
  }
  return Array.from(set).sort((a, b) => b - a);
}

export interface MonthCategoryVariance {
  categoryId: string;
  categoryName: string;
  colorHex: string;
  amountA: number;
  amountB: number;
  deltaCOP: number;
  deltaPct: number | null;
}

export interface MonthComparisonReport {
  monthA: string;
  monthB: string;
  incomeA: number;
  incomeB: number;
  expenseA: number;
  expenseB: number;
  netA: number;
  netB: number;
  savingsRateA: number | null;
  savingsRateB: number | null;
  txCountA: number;
  txCountB: number;
  incomeDeltaCOP: number;
  incomeDeltaPct: number | null;
  expenseDeltaCOP: number;
  expenseDeltaPct: number | null;
  netDeltaCOP: number;
  expenseVariances: MonthCategoryVariance[];
  incomeVariances: MonthCategoryVariance[];
}

function calcDeltaPct(current: number, base: number): number | null {
  if (base === 0) return null;
  return Math.round(((current - base) / base) * 100);
}

export function computeMonthComparison(
  transactions: Transaction[],
  categories: Category[],
  monthA: string,
  monthB: string,
): MonthComparisonReport {
  const catMap = new Map(categories.map((c) => [c.id, c]));

  let incomeA = 0;
  let incomeB = 0;
  let expenseA = 0;
  let expenseB = 0;
  let txCountA = 0;
  let txCountB = 0;

  const expCats = new Map<
    string,
    { name: string; colorHex: string; amountA: number; amountB: number }
  >();
  const incCats = new Map<
    string,
    { name: string; colorHex: string; amountA: number; amountB: number }
  >();

  for (const tx of transactions) {
    if (tx.type === 'transfer') continue;
    const isA = tx.monthKey === monthA;
    const isB = tx.monthKey === monthB;
    if (!isA && !isB) continue;

    if (isA) txCountA += 1;
    if (isB) txCountB += 1;

    const liveCat = catMap.get(tx.categoryId);
    const catName = liveCat?.name ?? tx.categoryName ?? 'Sin categoría';
    const colorHex = liveCat
      ? (CATEGORY_COLOR_MAP[liveCat.colorToken]?.swatchHex ?? '#7A7167')
      : '#7A7167';

    if (tx.type === 'income') {
      if (isA) incomeA += tx.amount;
      if (isB) incomeB += tx.amount;
      const entry = incCats.get(tx.categoryId) ?? {
        name: catName,
        colorHex,
        amountA: 0,
        amountB: 0,
      };
      if (isA) entry.amountA += tx.amount;
      if (isB) entry.amountB += tx.amount;
      incCats.set(tx.categoryId, entry);
    } else if (tx.type === 'expense') {
      if (isA) expenseA += tx.amount;
      if (isB) expenseB += tx.amount;
      const entry = expCats.get(tx.categoryId) ?? {
        name: catName,
        colorHex,
        amountA: 0,
        amountB: 0,
      };
      if (isA) entry.amountA += tx.amount;
      if (isB) entry.amountB += tx.amount;
      expCats.set(tx.categoryId, entry);
    }
  }

  const mapVariances = (
    source: Map<
      string,
      { name: string; colorHex: string; amountA: number; amountB: number }
    >,
  ): MonthCategoryVariance[] =>
    Array.from(source.entries())
      .map(([categoryId, data]) => ({
        categoryId,
        categoryName: data.name,
        colorHex: data.colorHex,
        amountA: data.amountA,
        amountB: data.amountB,
        deltaCOP: data.amountA - data.amountB,
        deltaPct: calcDeltaPct(data.amountA, data.amountB),
      }))
      .sort(
        (a, b) =>
          Math.max(b.amountA, b.amountB) - Math.max(a.amountA, a.amountB),
      );

  const netA = incomeA - expenseA;
  const netB = incomeB - expenseB;

  return {
    monthA,
    monthB,
    incomeA,
    incomeB,
    expenseA,
    expenseB,
    netA,
    netB,
    savingsRateA:
      incomeA > 0 ? Math.round(((incomeA - expenseA) / incomeA) * 100) : null,
    savingsRateB:
      incomeB > 0 ? Math.round(((incomeB - expenseB) / incomeB) * 100) : null,
    txCountA,
    txCountB,
    incomeDeltaCOP: incomeA - incomeB,
    incomeDeltaPct: calcDeltaPct(incomeA, incomeB),
    expenseDeltaCOP: expenseA - expenseB,
    expenseDeltaPct: calcDeltaPct(expenseA, expenseB),
    netDeltaCOP: netA - netB,
    expenseVariances: mapVariances(expCats),
    incomeVariances: mapVariances(incCats),
  };
}

export interface AnnualMonthPoint {
  monthIndex: number; // 0..11
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
  txCount: number;
}

export interface AnnualSummaryReport {
  year: number;
  months: AnnualMonthPoint[];
  totalIncome: number;
  totalExpense: number;
  totalNet: number;
  savingsRatePct: number | null;
  totalTransactions: number;
  avgMonthlyIncome: number;
  avgMonthlyExpense: number;
  activeMonthsCount: number;
  bestSavingsMonth: AnnualMonthPoint | null;
  highestExpenseMonth: AnnualMonthPoint | null;
  topExpenseCategories: Array<{
    categoryId: string;
    name: string;
    colorHex: string;
    amount: number;
    pct: number;
    count: number;
  }>;
  topTags: Array<{
    tag: string;
    amount: number;
    count: number;
  }>;
  rentaReference: {
    incomePctOfThreshold: number;
    expensePctOfThreshold: number;
    netWorthCOP: number;
    patrimonyPctOfThreshold: number;
    exceedsAnyThreshold: boolean;
  };
}

export function computeAnnualSummary(params: {
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  debts: Debt[];
  year: number;
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
}): AnnualSummaryReport {
  const {
    transactions,
    categories,
    accounts,
    debts,
    year,
    usdToCopRate,
    binancePrices,
  } = params;

  const yearPrefix = `${year}-`;
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const months: AnnualMonthPoint[] = Array.from({ length: 12 }, (_, idx) => ({
    monthIndex: idx,
    monthKey: `${year}-${String(idx + 1).padStart(2, '0')}`,
    shortLabel: SHORT_MONTHS[idx],
    fullLabel: FULL_MONTHS[idx],
    income: 0,
    expense: 0,
    net: 0,
    txCount: 0,
  }));

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransactions = 0;

  const catTotals = new Map<
    string,
    { name: string; colorHex: string; amount: number; count: number }
  >();
  const tagTotals = new Map<string, { tag: string; amount: number; count: number }>();

  for (const tx of transactions) {
    if (!tx.date.startsWith(yearPrefix)) continue;
    totalTransactions += 1;
    const monthNum = Number(tx.date.slice(5, 7));
    const bucket = months[monthNum - 1];
    if (bucket) bucket.txCount += 1;

    if (tx.type === 'income') {
      totalIncome += tx.amount;
      if (bucket) bucket.income += tx.amount;
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      if (bucket) bucket.expense += tx.amount;

      const liveCat = catMap.get(tx.categoryId);
      const entry = catTotals.get(tx.categoryId) ?? {
        name: liveCat?.name ?? tx.categoryName ?? 'Sin categoría',
        colorHex: liveCat
          ? (CATEGORY_COLOR_MAP[liveCat.colorToken]?.swatchHex ?? '#7A7167')
          : '#7A7167',
        amount: 0,
        count: 0,
      };
      entry.amount += tx.amount;
      entry.count += 1;
      catTotals.set(tx.categoryId, entry);
    }

    if (tx.tags && tx.tags.length > 0 && tx.type !== 'transfer') {
      for (const rawTag of tx.tags) {
        const key = rawTag.toLowerCase();
        const existing = tagTotals.get(key) ?? { tag: rawTag, amount: 0, count: 0 };
        existing.amount += tx.amount;
        existing.count += 1;
        tagTotals.set(key, existing);
      }
    }
  }

  for (const m of months) {
    m.net = m.income - m.expense;
  }

  const activeMonths = months.filter((m) => m.income > 0 || m.expense > 0);
  const activeMonthsCount = activeMonths.length;
  const divisor = Math.max(1, activeMonthsCount);

  const bestSavingsMonth =
    activeMonths.length > 0
      ? [...activeMonths].sort((a, b) => b.net - a.net)[0]
      : null;

  const monthsWithExpense = months.filter((m) => m.expense > 0);
  const highestExpenseMonth =
    monthsWithExpense.length > 0
      ? [...monthsWithExpense].sort((a, b) => b.expense - a.expense)[0]
      : null;

  const topExpenseCategories = Array.from(catTotals.entries())
    .map(([categoryId, data]) => ({
      categoryId,
      name: data.name,
      colorHex: data.colorHex,
      amount: data.amount,
      count: data.count,
      pct:
        totalExpense > 0 ? Math.round((data.amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  const topTags = Array.from(tagTotals.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  const incomePctOfThreshold = Math.round(
    (totalIncome / RENTA_THRESHOLD_COP) * 100,
  );
  const expensePctOfThreshold = Math.round(
    (totalExpense / RENTA_THRESHOLD_COP) * 100,
  );
  const patrimonyPctOfThreshold = Math.round(
    (Math.max(0, consolidation.totalAssetsCOP) / PATRIMONY_THRESHOLD_COP) * 100,
  );

  return {
    year,
    months,
    totalIncome,
    totalExpense,
    totalNet: totalIncome - totalExpense,
    savingsRatePct:
      totalIncome > 0
        ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100)
        : null,
    totalTransactions,
    avgMonthlyIncome: Math.round(totalIncome / divisor),
    avgMonthlyExpense: Math.round(totalExpense / divisor),
    activeMonthsCount,
    bestSavingsMonth,
    highestExpenseMonth,
    topExpenseCategories,
    topTags,
    rentaReference: {
      incomePctOfThreshold,
      expensePctOfThreshold,
      netWorthCOP: consolidation.totalAssetsCOP,
      patrimonyPctOfThreshold,
      exceedsAnyThreshold:
        totalIncome >= RENTA_THRESHOLD_COP ||
        totalExpense >= RENTA_THRESHOLD_COP ||
        consolidation.totalAssetsCOP >= PATRIMONY_THRESHOLD_COP,
    },
  };
}
