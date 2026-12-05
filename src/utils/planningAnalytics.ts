import type { BinancePriceMap } from '../services/binanceService';
import {
  toMonthlyRecurringAmount,
  type Category,
  type Debt,
  type FinancialAccount,
  type RecurringExpense,
  type Transaction,
} from '../types/finance';
import {
  computePortfolioConsolidation,
  getCurrentMonthKey,
  getTodayDateKey,
  isLiabilityKind,
  resolveAccountLiveValuation,
  shiftMonthKey,
} from './format';

export interface ProjectionBaseline {
  currentAssetsCOP: number;
  currentLiabilitiesCOP: number;
  currentNetWorthCOP: number;
  avgMonthlyIncomeCOP: number;
  avgMonthlyExpenseCOP: number;
  avgMonthlyNetFlowCOP: number;
  recurringMonthlyCOP: number;
  weightedAnnualYieldPct: number;
  yieldingAssetsCOP: number;
  sampledMonths: number;
}

export interface ProjectionMonthPoint {
  monthIndex: number;
  monthKey: string;
  assetsCOP: number;
  liabilitiesCOP: number;
  netWorthCOP: number;
  monthlyYieldCOP: number;
  cumulativeYieldCOP: number;
  cumulativeContributionCOP: number;
}

export interface NetWorthProjectionResult {
  points: ProjectionMonthPoint[];
  finalNetWorthCOP: number;
  netGrowthCOP: number;
  totalYieldEarnedCOP: number;
  totalFlowAddedCOP: number;
  effectiveMonthlyFlowCOP: number;
}

export function computeProjectionBaseline(params: {
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  recurringExpenses: RecurringExpense[];
  usdToCopRate: number;
  binancePrices?: BinancePriceMap;
}): ProjectionBaseline {
  const {
    accounts,
    debts,
    transactions,
    recurringExpenses,
    usdToCopRate,
    binancePrices,
  } = params;

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  // Weighted average E.A. yield on asset accounts with annualRate > 0
  let yieldingAssetsCOP = 0;
  let weightedRateSum = 0;
  for (const acc of accounts) {
    if (isLiabilityKind(acc.kind)) continue;
    const valCOP = resolveAccountLiveValuation(
      acc,
      usdToCopRate,
      binancePrices,
    ).valueCOP;
    if (acc.annualRate > 0 && valCOP > 0) {
      yieldingAssetsCOP += valCOP;
      weightedRateSum += valCOP * acc.annualRate;
    }
  }
  const weightedAnnualYieldPct =
    yieldingAssetsCOP > 0
      ? Math.round((weightedRateSum / yieldingAssetsCOP) * 10) / 10
      : 9.5; // Typical Colombian Cajita Nu / Lulo reference if none configured

  // Trailing 3 completed/active months of flow
  const currMonth = getCurrentMonthKey();
  const recentMonthKeys = new Set([
    currMonth,
    shiftMonthKey(currMonth, -1),
    shiftMonthKey(currMonth, -2),
  ]);

  const activeMonthsWithTx = new Set<string>();
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions) {
    if (!recentMonthKeys.has(tx.monthKey)) continue;
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      activeMonthsWithTx.add(tx.monthKey);
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      activeMonthsWithTx.add(tx.monthKey);
    }
  }

  const sampledMonths = Math.max(1, activeMonthsWithTx.size);
  const recurringMonthlyCOP = recurringExpenses
    .filter((r) => r.active)
    .reduce(
      (sum, r) =>
        sum +
        toMonthlyRecurringAmount(
          r.amount > 0 ? r.amount : r.lastPaidAmount,
          r.frequency,
        ),
      0,
    );

  const avgMonthlyIncomeCOP = Math.round(totalIncome / sampledMonths);
  const avgMonthlyExpenseCOP =
    totalExpense > 0
      ? Math.round(totalExpense / sampledMonths)
      : recurringMonthlyCOP;
  const avgMonthlyNetFlowCOP = avgMonthlyIncomeCOP - avgMonthlyExpenseCOP;

  return {
    currentAssetsCOP: consolidation.totalAssetsCOP,
    currentLiabilitiesCOP: consolidation.totalLiabilitiesCOP,
    currentNetWorthCOP: consolidation.netWorthCOP,
    avgMonthlyIncomeCOP,
    avgMonthlyExpenseCOP,
    avgMonthlyNetFlowCOP,
    recurringMonthlyCOP,
    weightedAnnualYieldPct,
    yieldingAssetsCOP,
    sampledMonths: activeMonthsWithTx.size,
  };
}

export function simulateNetWorthProjection(params: {
  baseline: ProjectionBaseline;
  horizonMonths: number;
  monthlyIncomeCOP: number;
  monthlyExpenseCOP: number;
  extraMonthlySavingsCOP: number;
  annualYieldPct: number;
  monthlyDebtPaydownCOP: number;
}): NetWorthProjectionResult {
  const {
    baseline,
    horizonMonths,
    monthlyIncomeCOP,
    monthlyExpenseCOP,
    extraMonthlySavingsCOP,
    annualYieldPct,
    monthlyDebtPaydownCOP,
  } = params;

  const startMonth = getCurrentMonthKey();
  const monthlyRate =
    annualYieldPct > 0 ? Math.pow(1 + annualYieldPct / 100, 1 / 12) - 1 : 0;

  // Portion of assets earning yield (if user has yielding accounts, use that ratio; otherwise 55% savings assumption)
  const baseYieldRatio =
    baseline.currentAssetsCOP > 0 && baseline.yieldingAssetsCOP > 0
      ? Math.min(1, baseline.yieldingAssetsCOP / baseline.currentAssetsCOP)
      : 0.6;

  let assets = baseline.currentAssetsCOP;
  let liabilities = baseline.currentLiabilitiesCOP;
  let cumulativeYield = 0;
  let cumulativeFlow = 0;

  const effectiveMonthlyFlow =
    Math.round(monthlyIncomeCOP) -
    Math.round(monthlyExpenseCOP) +
    Math.round(extraMonthlySavingsCOP);

  const points: ProjectionMonthPoint[] = [
    {
      monthIndex: 0,
      monthKey: startMonth,
      assetsCOP: Math.round(assets),
      liabilitiesCOP: Math.round(liabilities),
      netWorthCOP: Math.round(assets - liabilities),
      monthlyYieldCOP: 0,
      cumulativeYieldCOP: 0,
      cumulativeContributionCOP: 0,
    },
  ];

  for (let m = 1; m <= horizonMonths; m += 1) {
    // 1. Compound monthly yield on productive assets
    const productiveBase = Math.max(0, assets * baseYieldRatio);
    const monthlyYield = Math.round(productiveBase * monthlyRate);
    assets += monthlyYield;
    cumulativeYield += monthlyYield;

    // 2. Apply monthly net cashflow (positive grows assets, negative reduces assets)
    assets = Math.max(0, assets + effectiveMonthlyFlow);
    cumulativeFlow += effectiveMonthlyFlow;

    // 3. Apply optional debt paydown (reduces liabilities; if cash available, shifts from cash to debt reduction)
    const paydown = Math.min(liabilities, Math.max(0, monthlyDebtPaydownCOP));
    if (paydown > 0) {
      liabilities -= paydown;
      // Debt paydown paid out of savings flow keeps net worth neutral unless funded by extra effort
      // Here we treat monthlyDebtPaydownCOP as already budgeted inside monthlyExpenseCOP
    }

    points.push({
      monthIndex: m,
      monthKey: shiftMonthKey(startMonth, m),
      assetsCOP: Math.round(assets),
      liabilitiesCOP: Math.round(liabilities),
      netWorthCOP: Math.round(assets - liabilities),
      monthlyYieldCOP: monthlyYield,
      cumulativeYieldCOP: Math.round(cumulativeYield),
      cumulativeContributionCOP: Math.round(cumulativeFlow),
    });
  }

  const last = points[points.length - 1];
  return {
    points,
    finalNetWorthCOP: last.netWorthCOP,
    netGrowthCOP: last.netWorthCOP - baseline.currentNetWorthCOP,
    totalYieldEarnedCOP: last.cumulativeYieldCOP,
    totalFlowAddedCOP: last.cumulativeContributionCOP,
    effectiveMonthlyFlowCOP: effectiveMonthlyFlow,
  };
}

// =============================================================================
// Ant-Expense ("Gastos hormiga") & Subscription Radar Analyzer
// =============================================================================

export interface AntExpenseMerchant {
  key: string;
  label: string;
  categoryName: string;
  count: number;
  totalCOP: number;
  avgTicketCOP: number;
  annualizedCOP: number;
}

export interface AntExpenseCategory {
  categoryId: string;
  categoryName: string;
  count: number;
  totalCOP: number;
  annualizedCOP: number;
  sharePct: number;
}

export interface DetectedSubscriptionCandidate {
  key: string;
  label: string;
  categoryName: string;
  occurrences: number;
  distinctMonths: number;
  avgAmountCOP: number;
  annualizedCOP: number;
  lastDate: string;
  alreadyTracked: boolean;
}

export interface ExpenseRadarAnalysis {
  windowDays: number;
  thresholdCOP: number;
  totalWindowExpensesCOP: number;
  antCount: number;
  antTotalCOP: number;
  antShareOfExpensesPct: number;
  antMonthlyAvgCOP: number;
  antAnnualizedCOP: number;
  antAvgTicketCOP: number;
  potential30PctAnnualSavingsCOP: number;
  topMerchants: AntExpenseMerchant[];
  topCategories: AntExpenseCategory[];
  subscriptionCandidates: DetectedSubscriptionCandidate[];
  untrackedSubscriptionAnnualCOP: number;
}

function normalizeMerchantStem(raw: string): string {
  return (raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(pago|compra|pos|pse|nequi|bancolombia|nu|tarjeta|app|colombia|bogota|medellin|cali|sas|ltda)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

function subtractDaysKey(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d - days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function analyzeExpenseRadar(params: {
  transactions: Transaction[];
  categories: Category[];
  recurringExpenses: RecurringExpense[];
  windowDays: number;
  thresholdCOP: number;
}): ExpenseRadarAnalysis {
  const {
    transactions,
    categories,
    recurringExpenses,
    windowDays,
    thresholdCOP,
  } = params;

  const today = getTodayDateKey();
  const cutoffDate = subtractDaysKey(today, windowDays);
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const windowExpenses = transactions.filter(
    (tx) => tx.type === 'expense' && tx.date >= cutoffDate && tx.date <= today,
  );

  const totalWindowExpensesCOP = windowExpenses.reduce(
    (sum, tx) => sum + tx.amount,
    0,
  );

  const antExpenses = windowExpenses.filter((tx) => tx.amount <= thresholdCOP);
  const antTotalCOP = antExpenses.reduce((sum, tx) => sum + tx.amount, 0);
  const antCount = antExpenses.length;
  const antAvgTicketCOP =
    antCount > 0 ? Math.round(antTotalCOP / antCount) : 0;

  const monthsFactor = Math.max(1, windowDays / 30);
  const antMonthlyAvgCOP = Math.round(antTotalCOP / monthsFactor);
  const antAnnualizedCOP = Math.round((antTotalCOP / windowDays) * 365);
  const antShareOfExpensesPct =
    totalWindowExpensesCOP > 0
      ? Math.round((antTotalCOP / totalWindowExpensesCOP) * 100)
      : 0;

  // Group ant expenses by merchant/concept
  const merchantMap = new Map<
    string,
    { label: string; categoryName: string; count: number; total: number }
  >();
  const catBucketMap = new Map<
    string,
    { categoryId: string; categoryName: string; count: number; total: number }
  >();

  for (const tx of antExpenses) {
    const catName =
      categoryMap.get(tx.categoryId) ?? tx.categoryName ?? 'Sin categoría';
    const stem =
      normalizeMerchantStem(tx.description) ||
      tx.description.trim().toLowerCase().slice(0, 28);
    const prevM = merchantMap.get(stem);
    if (prevM) {
      prevM.count += 1;
      prevM.total += tx.amount;
    } else {
      merchantMap.set(stem, {
        label: tx.description.trim(),
        categoryName: catName,
        count: 1,
        total: tx.amount,
      });
    }

    const catKey = tx.categoryId || catName;
    const prevC = catBucketMap.get(catKey);
    if (prevC) {
      prevC.count += 1;
      prevC.total += tx.amount;
    } else {
      catBucketMap.set(catKey, {
        categoryId: tx.categoryId,
        categoryName: catName,
        count: 1,
        total: tx.amount,
      });
    }
  }

  const topMerchants: AntExpenseMerchant[] = Array.from(merchantMap.entries())
    .map(([key, v]) => ({
      key,
      label: v.label,
      categoryName: v.categoryName,
      count: v.count,
      totalCOP: v.total,
      avgTicketCOP: Math.round(v.total / v.count),
      annualizedCOP: Math.round((v.total / windowDays) * 365),
    }))
    .sort((a, b) => b.totalCOP - a.totalCOP || b.count - a.count)
    .slice(0, 8);

  const topCategories: AntExpenseCategory[] = Array.from(catBucketMap.values())
    .map((c) => ({
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      count: c.count,
      totalCOP: c.total,
      annualizedCOP: Math.round((c.total / windowDays) * 365),
      sharePct:
        antTotalCOP > 0 ? Math.round((c.total / antTotalCOP) * 100) : 0,
    }))
    .sort((a, b) => b.totalCOP - a.totalCOP)
    .slice(0, 6);

  // Detect recurring / subscription-like patterns across ALL recent expenses (last 180 days)
  const subCutoff = subtractDaysKey(today, 180);
  const subPool = transactions.filter(
    (tx) => tx.type === 'expense' && tx.date >= subCutoff && tx.date <= today,
  );

  const subGroups = new Map<
    string,
    {
      label: string;
      categoryName: string;
      amounts: number[];
      months: Set<string>;
      dates: string[];
    }
  >();

  for (const tx of subPool) {
    const stem = normalizeMerchantStem(tx.description);
    if (stem.length < 3) continue;
    const catName =
      categoryMap.get(tx.categoryId) ?? tx.categoryName ?? 'Sin categoría';
    const existing = subGroups.get(stem);
    if (existing) {
      existing.amounts.push(tx.amount);
      existing.months.add(tx.monthKey);
      existing.dates.push(tx.date);
    } else {
      subGroups.set(stem, {
        label: tx.description.trim(),
        categoryName: catName,
        amounts: [tx.amount],
        months: new Set([tx.monthKey]),
        dates: [tx.date],
      });
    }
  }

  const trackedRecurringStems = recurringExpenses
    .filter((r) => r.active)
    .map((r) => `${normalizeMerchantStem(r.name)} ${normalizeMerchantStem(r.provider)}`.trim());

  const subscriptionCandidates: DetectedSubscriptionCandidate[] = [];
  for (const [key, grp] of subGroups.entries()) {
    if (grp.months.size < 2) continue;
    const avg =
      grp.amounts.reduce((sum, a) => sum + a, 0) / grp.amounts.length;
    if (avg <= 0) continue;

    // Check amount consistency (within ±22% of average) so random supermarket trips aren't flagged as subscriptions
    const maxDeviation = Math.max(
      ...grp.amounts.map((a) => Math.abs(a - avg) / avg),
    );
    if (maxDeviation > 0.22) continue;

    const alreadyTracked = trackedRecurringStems.some(
      (st) => st.length >= 3 && (st.includes(key) || key.includes(st)),
    );

    const sortedDates = [...grp.dates].sort();
    const avgRounded = Math.round(avg);

    subscriptionCandidates.push({
      key,
      label: grp.label,
      categoryName: grp.categoryName,
      occurrences: grp.amounts.length,
      distinctMonths: grp.months.size,
      avgAmountCOP: avgRounded,
      annualizedCOP: avgRounded * 12,
      lastDate: sortedDates[sortedDates.length - 1] ?? today,
      alreadyTracked,
    });
  }

  subscriptionCandidates.sort((a, b) => {
    if (a.alreadyTracked !== b.alreadyTracked) {
      return a.alreadyTracked ? 1 : -1;
    }
    return b.annualizedCOP - a.annualizedCOP;
  });

  const untrackedSubscriptionAnnualCOP = subscriptionCandidates
    .filter((c) => !c.alreadyTracked)
    .reduce((sum, c) => sum + c.annualizedCOP, 0);

  return {
    windowDays,
    thresholdCOP,
    totalWindowExpensesCOP,
    antCount,
    antTotalCOP,
    antShareOfExpensesPct,
    antMonthlyAvgCOP,
    antAnnualizedCOP,
    antAvgTicketCOP,
    potential30PctAnnualSavingsCOP: Math.round(antAnnualizedCOP * 0.3),
    topMerchants,
    topCategories,
    subscriptionCandidates: subscriptionCandidates.slice(0, 10),
    untrackedSubscriptionAnnualCOP,
  };
}
