import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import type {
  BinancePriceMap,
  BinanceUsdtCopQuote,
} from '../services/binanceService';
import {
  CATEGORY_COLOR_MAP,
  type Category,
  type CategoryBudget,
  type Debt,
  type FinancialAccount,
  type FlowType,
  type RecurringExpense,
  type SavingsGoal,
  type SummaryBlockId,
  type SyncedOnboardingState,
  type SyncedSummaryLayout,
  type Transaction,
} from '../types/finance';
import { computeWeeklyDigest } from '../utils/alertsAndDigest';
import { buildPeriodSparklines } from '../utils/chartAnalytics';
import {
  computePortfolioConsolidation,
  formatCOP,
  formatMonthLabel,
  formatShortDate,
  formatUSD,
  getTodayDateKey,
  resolveAccountLiveValuation,
  toCOP,
} from '../utils/format';
import {
  getPeriodModeTitle,
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import { CashFlowTrendChart } from './charts/CashFlowTrendChart';
import {
  InteractiveDonutChart,
  type DonutSlice,
} from './charts/InteractiveDonutChart';
import {
  ProportionalBarChart,
  type ProportionalSegment,
} from './charts/ProportionalBarChart';
import { SparklineMiniChart } from './charts/SparklineMiniChart';
import {
  computeFinancialHealth,
  type HealthActionTarget,
} from '../utils/financialHealth';
import { FinancialHealthCard } from './FinancialHealthCard';
import { OnboardingChecklistCard } from './OnboardingChecklistCard';
import { PeriodNavigator } from './PeriodNavigator';

interface SummaryLayoutItem {
  id: SummaryBlockId;
  visible: boolean;
}

const SUMMARY_LAYOUT_KEY = 'caudal_summary_layout_v1';

const SUMMARY_BLOCK_LABELS: Record<SummaryBlockId, string> = {
  kpis: 'Indicadores KPI',
  pulse: 'Pulso semanal y alertas',
  health: 'Salud financiera (0–100)',
  cashflow: 'Evolución de flujo de caja',
  breakdown: 'Categorías y recientes',
  weeklyPayments: 'Pagos próximos 7 días',
  planning: 'Presupuestos y metas',
  portfolio: 'Patrimonio consolidado',
};

const DEFAULT_SUMMARY_LAYOUT: SummaryLayoutItem[] = [
  { id: 'kpis', visible: true },
  { id: 'pulse', visible: true },
  { id: 'health', visible: true },
  { id: 'cashflow', visible: true },
  { id: 'breakdown', visible: true },
  { id: 'weeklyPayments', visible: true },
  { id: 'planning', visible: true },
  { id: 'portfolio', visible: true },
];

function toSyncedSummaryLayout(items: SummaryLayoutItem[]): SyncedSummaryLayout {
  return {
    order: items.map((item) => item.id),
    hidden: items.filter((item) => !item.visible).map((item) => item.id),
  };
}

function fromSyncedSummaryLayout(
  synced: SyncedSummaryLayout,
): SummaryLayoutItem[] {
  const validIds = new Set<SummaryBlockId>(
    DEFAULT_SUMMARY_LAYOUT.map((i) => i.id),
  );
  const hiddenSet = new Set<SummaryBlockId>(synced.hidden);
  const seen = new Set<SummaryBlockId>();
  const normalized: SummaryLayoutItem[] = [];
  for (const id of synced.order) {
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      normalized.push({ id, visible: !hiddenSet.has(id) });
    }
  }
  for (const def of DEFAULT_SUMMARY_LAYOUT) {
    if (!seen.has(def.id)) {
      normalized.push({ id: def.id, visible: !hiddenSet.has(def.id) });
    }
  }
  if (!normalized.some((item) => item.visible) && normalized.length > 0) {
    normalized[0].visible = true;
  }
  return normalized;
}

function isCustomSummaryLayout(items: SummaryLayoutItem[]): boolean {
  if (items.length !== DEFAULT_SUMMARY_LAYOUT.length) return true;
  return items.some(
    (item, idx) =>
      item.id !== DEFAULT_SUMMARY_LAYOUT[idx].id ||
      item.visible !== DEFAULT_SUMMARY_LAYOUT[idx].visible,
  );
}

function loadSummaryLayout(): SummaryLayoutItem[] {
  if (typeof window === 'undefined') return DEFAULT_SUMMARY_LAYOUT;
  try {
    const raw = window.localStorage.getItem(SUMMARY_LAYOUT_KEY);
    if (!raw) return DEFAULT_SUMMARY_LAYOUT;
    const parsed = JSON.parse(raw) as SummaryLayoutItem[];
    if (!Array.isArray(parsed)) return DEFAULT_SUMMARY_LAYOUT;
    const validIds = new Set<SummaryBlockId>(
      DEFAULT_SUMMARY_LAYOUT.map((i) => i.id),
    );
    const seen = new Set<SummaryBlockId>();
    const normalized: SummaryLayoutItem[] = [];
    for (const item of parsed) {
      if (item && validIds.has(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        normalized.push({ id: item.id, visible: Boolean(item.visible) });
      }
    }
    for (const def of DEFAULT_SUMMARY_LAYOUT) {
      if (!seen.has(def.id)) {
        normalized.push({ ...def });
      }
    }
    return normalized;
  } catch {
    return DEFAULT_SUMMARY_LAYOUT;
  }
}

interface SummaryViewProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  debts: Debt[];
  recurringExpenses: RecurringExpense[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  binancePrices: BinancePriceMap;
  loading: boolean;
  alertCount: number;
  profileReady?: boolean;
  cloudSummaryLayout?: SyncedSummaryLayout;
  onSaveSummaryLayout?: (next: SyncedSummaryLayout) => Promise<void> | void;
  onOpenAlerts: (tab?: 'digest' | 'alerts') => void;
  onOpenNewTransaction: () => void;
  onOpenNewAccount: () => void;
  onOpenDataTransfer: (tab?: 'export' | 'import' | 'backup') => void;
  onNavigateAccounts: () => void;
  onNavigateCalendar: () => void;
  onNavigatePlanner: () => void;
  onNavigateBudgets: () => void;
  onNavigateGoals: () => void;
  onNavigateDebts?: () => void;
  onNavigateAnalyst?: () => void;
  onboardingState?: SyncedOnboardingState;
  onReplayTour?: () => void;
  onDismissChecklist?: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onSelectCategoryFilter: (categoryId: string, type: FlowType) => void;
  onViewAllTransactions: () => void;
}

interface CategoryAggregate {
  categoryId: string;
  name: string;
  amount: number;
  count: number;
  percentage: number;
  colorHex: string;
}

export function SummaryView({
  period,
  onChangePeriod,
  transactions,
  categories,
  accounts,
  debts,
  recurringExpenses,
  budgets,
  goals,
  usdToCopRate,
  usdtCopQuote,
  binancePrices,
  loading,
  alertCount,
  profileReady = false,
  cloudSummaryLayout,
  onSaveSummaryLayout,
  onOpenAlerts,
  onOpenNewTransaction,
  onOpenNewAccount,
  onOpenDataTransfer,
  onNavigateAccounts,
  onNavigateCalendar,
  onNavigatePlanner,
  onNavigateBudgets,
  onNavigateGoals,
  onNavigateDebts,
  onNavigateAnalyst,
  onboardingState,
  onReplayTour,
  onDismissChecklist,
  onEditTransaction,
  onSelectCategoryFilter,
  onViewAllTransactions,
}: SummaryViewProps) {
  const { density, setDensity } = useTheme();
  const [breakdownType, setBreakdownType] = useState<FlowType>('expense');
  const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(
    null,
  );
  const [portfolioChartView, setPortfolioChartView] = useState<
    'bar' | 'pie' | 'donut'
  >('pie');
  const [hoveredAssetBucket, setHoveredAssetBucket] = useState<string | null>(
    null,
  );
  const [layoutConfig, setLayoutConfig] = useState<SummaryLayoutItem[]>(() =>
    cloudSummaryLayout
      ? fromSyncedSummaryLayout(cloudSummaryLayout)
      : loadSummaryLayout(),
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const lastCloudLayoutKeyRef = useRef<string>('');
  const migratedLayoutRef = useRef<boolean>(false);
  const layoutSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (layoutSyncTimerRef.current !== null) {
        window.clearTimeout(layoutSyncTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (cloudSummaryLayout) {
      const nextKey = JSON.stringify(cloudSummaryLayout);
      if (nextKey !== lastCloudLayoutKeyRef.current) {
        lastCloudLayoutKeyRef.current = nextKey;
        const hydrated = fromSyncedSummaryLayout(cloudSummaryLayout);
        setLayoutConfig(hydrated);
        try {
          window.localStorage.setItem(
            SUMMARY_LAYOUT_KEY,
            JSON.stringify(hydrated),
          );
        } catch {
          // Ignore storage errors
        }
      }
      return;
    }

    if (
      profileReady &&
      onSaveSummaryLayout &&
      !migratedLayoutRef.current
    ) {
      migratedLayoutRef.current = true;
      const local = loadSummaryLayout();
      if (isCustomSummaryLayout(local)) {
        const synced = toSyncedSummaryLayout(local);
        lastCloudLayoutKeyRef.current = JSON.stringify(synced);
        void Promise.resolve(onSaveSummaryLayout(synced)).catch(() => {
          // Keep local cache silently
        });
      }
    }
  }, [cloudSummaryLayout, profileReady, onSaveSummaryLayout]);

  const persistLayout = (next: SummaryLayoutItem[]) => {
    setLayoutConfig(next);
    try {
      window.localStorage.setItem(SUMMARY_LAYOUT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    if (onSaveSummaryLayout) {
      const synced = toSyncedSummaryLayout(next);
      lastCloudLayoutKeyRef.current = JSON.stringify(synced);
      if (layoutSyncTimerRef.current !== null) {
        window.clearTimeout(layoutSyncTimerRef.current);
      }
      layoutSyncTimerRef.current = window.setTimeout(() => {
        layoutSyncTimerRef.current = null;
        void Promise.resolve(onSaveSummaryLayout(synced)).catch(() => {
          // Keep local cache silently if offline
        });
      }, 350);
    }
  };

  const toggleBlockVisibility = (blockId: SummaryBlockId) => {
    const visibleCount = layoutConfig.filter((b) => b.visible).length;
    const target = layoutConfig.find((b) => b.id === blockId);
    if (target?.visible && visibleCount <= 1) return;
    persistLayout(
      layoutConfig.map((b) =>
        b.id === blockId ? { ...b, visible: !b.visible } : b,
      ),
    );
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= layoutConfig.length) return;
    const copy = [...layoutConfig];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    persistLayout(copy);
  };

  const handleHealthAction = (target: HealthActionTarget) => {
    if (target === 'budgets') onNavigateBudgets();
    else if (target === 'goals') onNavigateGoals();
    else if (target === 'accounts') onNavigateAccounts();
    else if (target === 'debts') {
      if (onNavigateDebts) onNavigateDebts();
      else onNavigateAccounts();
    }
  };

  const financialHealth = useMemo(
    () =>
      computeFinancialHealth({
        transactions,
        accounts,
        debts,
        budgets,
        usdToCopRate,
        binancePrices,
      }),
    [transactions, accounts, debts, budgets, usdToCopRate, binancePrices],
  );

  const consolidation = useMemo(
    () =>
      computePortfolioConsolidation(
        accounts,
        debts,
        usdToCopRate,
        binancePrices,
      ),
    [accounts, debts, usdToCopRate, binancePrices],
  );

  // Rolling 7-day + overdue payment snapshot for Calendar quick strip
  const weeklyPaymentSnapshot = useMemo(() => {
    const todayKey = getTodayDateKey();
    const [ty, tm, td] = todayKey.split('-').map(Number);
    const todayDate = new Date(ty, tm - 1, td);
    const endDate = new Date(ty, tm - 1, td + 6);
    const endKey = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
    const currMonth = todayKey.slice(0, 7);
    const monthsToCheck = Array.from(
      new Set([currMonth, endKey.slice(0, 7)]),
    );

    const paidCardMonths = new Set<string>();
    for (const tx of transactions) {
      if (tx.type === 'transfer' && tx.toAccountId) {
        paidCardMonths.add(`${tx.toAccountId}:${tx.monthKey}`);
      }
    }

    let totalDueCOP = 0;
    let count = 0;
    let overdueCount = 0;

    for (const mKey of monthsToCheck) {
      const [y, m] = mKey.split('-').map(Number);
      const maxD = new Date(y, m, 0).getDate();

      for (const item of recurringExpenses) {
        if (!item.active) continue;
        const d = Math.min(Math.max(1, item.billingDay), maxD);
        const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (dateKey > endKey) continue;
        const isPaid = item.lastPaidMonth === mKey;
        if (isPaid) continue;
        const amt = item.amount > 0 ? item.amount : item.lastPaidAmount;
        totalDueCOP += amt;
        count += 1;
        if (dateKey < todayKey) overdueCount += 1;
      }

      for (const acc of accounts) {
        if (acc.kind !== 'credit_card' || acc.paymentDueDay < 1) continue;
        const balCOP = toCOP(acc.balance, acc.currency, usdToCopRate);
        if (balCOP <= 0 || paidCardMonths.has(`${acc.id}:${mKey}`)) continue;
        const d = Math.min(Math.max(1, acc.paymentDueDay), maxD);
        const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (dateKey > endKey) continue;
        totalDueCOP += balCOP;
        count += 1;
        if (dateKey < todayKey) overdueCount += 1;
      }
    }

    for (const debt of debts) {
      if (debt.status !== 'active' || !debt.dueDate) continue;
      if (debt.dueDate > endKey) continue;
      const rem = Math.max(0, debt.totalAmount - debt.paidAmount);
      if (rem <= 0) continue;
      totalDueCOP += rem;
      count += 1;
      if (debt.dueDate < todayKey) overdueCount += 1;
    }

    const availableCashCOP =
      consolidation.liquidityCOP > 0
        ? consolidation.liquidityCOP
        : consolidation.liquidityCOP + consolidation.ahorroCOP;

    return {
      totalDueCOP,
      count,
      overdueCount,
      availableCashCOP,
      covered: availableCashCOP >= totalDueCOP,
      shortfallCOP: Math.max(0, totalDueCOP - availableCashCOP),
      todayDate,
    };
  }, [
    recurringExpenses,
    accounts,
    debts,
    transactions,
    usdToCopRate,
    consolidation.liquidityCOP,
    consolidation.ahorroCOP,
  ]);

  const categoryColorLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, CATEGORY_COLOR_MAP[cat.colorToken]?.swatchHex ?? '#7A7167');
    }
    return map;
  }, [categories]);

  const accountNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [accounts]);

  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);
  const periodTitleSuffix = getPeriodModeTitle(period.mode);

  const periodTransactions = useMemo(
    () => transactions.filter((tx) => isDateInPeriod(tx.date, periodBounds)),
    [transactions, periodBounds],
  );

  const sparklineData = useMemo(
    () => buildPeriodSparklines(transactions, period),
    [transactions, period],
  );

  const weeklyDigest = useMemo(
    () => computeWeeklyDigest(transactions, categories),
    [transactions, categories],
  );

  const metrics = useMemo(() => {
    let incomeTotal = 0;
    let expenseTotal = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    let transferCount = 0;

    for (const tx of periodTransactions) {
      if (tx.type === 'income') {
        incomeTotal += tx.amount;
        incomeCount += 1;
      } else if (tx.type === 'expense') {
        expenseTotal += tx.amount;
        expenseCount += 1;
      } else if (tx.type === 'transfer') {
        transferCount += 1;
      }
    }

    const netBalance = incomeTotal - expenseTotal;
    const savingsRate =
      incomeTotal > 0
        ? Math.round(((incomeTotal - expenseTotal) / incomeTotal) * 100)
        : null;

    return {
      incomeTotal,
      expenseTotal,
      incomeCount,
      expenseCount,
      transferCount,
      netBalance,
      savingsRate,
    };
  }, [periodTransactions]);

  const categoryBreakdown = useMemo<CategoryAggregate[]>(() => {
    const filtered = periodTransactions.filter(
      (tx) => tx.type === breakdownType,
    );
    const grandTotal = filtered.reduce((sum, tx) => sum + tx.amount, 0);
    if (grandTotal === 0) return [];

    const grouped = new Map<
      string,
      { categoryId: string; name: string; amount: number; count: number }
    >();

    for (const tx of filtered) {
      const existing = grouped.get(tx.categoryId);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        const liveCat = categories.find((c) => c.id === tx.categoryId);
        grouped.set(tx.categoryId, {
          categoryId: tx.categoryId,
          name: liveCat?.name ?? tx.categoryName,
          amount: tx.amount,
          count: 1,
        });
      }
    }

    return Array.from(grouped.values())
      .sort((a, b) => b.amount - a.amount)
      .map((item) => ({
        ...item,
        percentage: Math.round((item.amount / grandTotal) * 100),
        colorHex: categoryColorLookup.get(item.categoryId) ?? '#7A7167',
      }));
  }, [periodTransactions, breakdownType, categories, categoryColorLookup]);

  const donutSlices = useMemo<DonutSlice[]>(
    () =>
      categoryBreakdown.map((item) => ({
        id: item.categoryId,
        label: item.name,
        value: item.amount,
        percentage: item.percentage,
        color: item.colorHex,
        secondaryLabel: `${item.count} ${item.count === 1 ? 'reg.' : 'regs.'}`,
      })),
    [categoryBreakdown],
  );

  const breakdownTotal = useMemo(
    () => categoryBreakdown.reduce((sum, item) => sum + item.amount, 0),
    [categoryBreakdown],
  );

  const assetBarSegments = useMemo<ProportionalSegment[]>(
    () =>
      consolidation.assetBuckets.map((b) => ({
        id: b.key,
        label: b.label,
        value: b.amountCOP,
        color: b.colorHex,
        meta:
          b.key === 'crypto' && b.amountUSD && b.amountUSD > 0
            ? formatUSD(b.amountUSD)
            : `${b.count} ${b.count === 1 ? 'cuenta' : 'cuentas'}`,
      })),
    [consolidation.assetBuckets],
  );

  const assetPieSlices = useMemo<DonutSlice[]>(
    () =>
      consolidation.assetBuckets.map((b) => ({
        id: b.key,
        label: b.label,
        value: b.amountCOP,
        percentage: b.percentage,
        color: b.colorHex,
        secondaryLabel:
          b.key === 'crypto' && b.amountUSD && b.amountUSD > 0
            ? formatUSD(b.amountUSD)
            : `${b.count} ${b.count === 1 ? 'prod.' : 'prods.'}`,
      })),
    [consolidation.assetBuckets],
  );

  const recentTransactions = useMemo(
    () => periodTransactions.slice(0, 6),
    [periodTransactions],
  );

  const activeMonthKey = period.anchorDate.slice(0, 7);

  const budgetSnapshot = useMemo(() => {
    const spentMap = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.monthKey !== activeMonthKey) continue;
      spentMap.set(tx.categoryId, (spentMap.get(tx.categoryId) ?? 0) + tx.amount);
    }

    const items = budgets
      .map((budget) => {
        const liveCat = categories.find((c) => c.id === budget.categoryId);
        const spent = spentMap.get(budget.categoryId) ?? 0;
        const pct =
          budget.monthlyLimit > 0
            ? Math.round((spent / budget.monthlyLimit) * 100)
            : 0;
        const health: 'healthy' | 'warning' | 'exceeded' =
          spent > budget.monthlyLimit
            ? 'exceeded'
            : pct >= budget.alertThresholdPct
              ? 'warning'
              : 'healthy';
        return {
          budget,
          name: liveCat?.name ?? budget.categoryName,
          spent,
          pct,
          health,
        };
      })
      .sort((a, b) => b.pct - a.pct || b.spent - a.spent);

    const alertCount = items.filter((i) => i.health !== 'healthy').length;
    const exceededCount = items.filter((i) => i.health === 'exceeded').length;
    return { items, alertCount, exceededCount };
  }, [budgets, categories, transactions, activeMonthKey]);

  const goalSnapshot = useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const active = goals
      .filter((g) => g.status === 'active')
      .map((goal) => {
        const linked = goal.linkedAccountId
          ? accMap.get(goal.linkedAccountId)
          : undefined;
        const savedCOP = linked
          ? resolveAccountLiveValuation(linked, usdToCopRate, binancePrices)
              .valueCOP
          : goal.currentAmount;
        const pct =
          goal.targetAmount > 0
            ? Math.round((savedCOP / goal.targetAmount) * 100)
            : 0;
        return {
          goal,
          savedCOP,
          pct,
          linkedName: linked?.name ?? '',
        };
      });

    const totalSaved = active.reduce((sum, g) => sum + g.savedCOP, 0);
    const totalTarget = active.reduce((sum, g) => sum + g.goal.targetAmount, 0);
    const globalPct =
      totalTarget > 0
        ? Math.min(100, Math.round((totalSaved / totalTarget) * 100))
        : 0;

    return { active, totalSaved, totalTarget, globalPct };
  }, [goals, accounts, usdToCopRate, binancePrices]);

  const balanceStateLabel =
    periodTransactions.length === 0
      ? 'Sin movimientos registrados'
      : metrics.incomeCount === 0 &&
          metrics.expenseCount === 0 &&
          metrics.transferCount > 0
        ? 'Solo traslados entre cuentas'
        : metrics.netBalance > 0
          ? `Superávit ${periodTitleSuffix}`
          : metrics.netBalance < 0
            ? `Déficit ${periodTitleSuffix}`
            : 'Período equilibrado';

  return (
    <div className="space-y-7">
      {/* Page Title & Global Period Navigator */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Consolidado patrimonial y flujo · {periodBounds.label} · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Resumen financiero
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PeriodNavigator period={period} onChangePeriod={onChangePeriod} />
          <button
            type="button"
            onClick={() => onOpenDataTransfer('export')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
            <span>PDF / Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomizeOpen((prev) => !prev)}
            aria-expanded={customizeOpen}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              customizeOpen
                ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                : 'text-[#1C1917] bg-white hover:bg-[#F3EFE8] border-[#E5DFD5]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Personalizar</span>
          </button>
        </div>
      </div>

      {/* Onboarding Starter Checklist (shown until completed or dismissed) */}
      {!loading &&
        onboardingState &&
        !onboardingState.checklistDismissed &&
        (onboardingState.tourCompleted ||
          (accounts.length === 0 && transactions.length === 0)) &&
        onReplayTour &&
        onDismissChecklist &&
        onNavigateAnalyst && (
          <OnboardingChecklistCard
            accountsCount={accounts.length}
            transactionsCount={transactions.length}
            visitedAccounts={onboardingState.visitedAccounts}
            visitedAnalyst={onboardingState.visitedAnalyst}
            onAddAccount={onOpenNewAccount}
            onAddTransaction={onOpenNewTransaction}
            onOpenAccounts={onNavigateAccounts}
            onOpenAnalyst={onNavigateAnalyst}
            onReplayTour={onReplayTour}
            onDismiss={onDismissChecklist}
          />
        )}

      {/* Summary Layout & Density Customizer Panel */}
      {customizeOpen && (
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFEAE1]">
            <div>
              <h2 className="text-sm font-semibold text-[#1C1917]">
                Personaliza tu resumen
              </h2>
              <p className="text-xs text-[#6B645C]">
                Elige qué bloques ver, ordénalos a tu gusto y ajusta la densidad visual.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDensity('comfortable')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    density === 'comfortable'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C]'
                  }`}
                >
                  Cómoda
                </button>
                <button
                  type="button"
                  onClick={() => setDensity('compact')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    density === 'compact'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C]'
                  }`}
                >
                  Compacta
                </button>
              </div>
              <button
                type="button"
                onClick={() => persistLayout(DEFAULT_SUMMARY_LAYOUT)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {layoutConfig.map((item, idx) => (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-opacity ${
                  item.visible
                    ? 'bg-white border-[#E5DFD5] text-[#1C1917]'
                    : 'bg-[#FAF8F5] border-[#EFEAE1] text-[#8C847A] opacity-70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleBlockVisibility(item.id)}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1"
                >
                  {item.visible ? (
                    <Eye className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-[#8C847A] shrink-0" />
                  )}
                  <span className="font-medium truncate">
                    {SUMMARY_BLOCK_LABELS[item.id]}
                  </span>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveBlock(idx, -1)}
                    aria-label={`Subir ${SUMMARY_BLOCK_LABELS[item.id]}`}
                    className="p-1 text-[#6B645C] hover:text-[#1C1917] disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === layoutConfig.length - 1}
                    onClick={() => moveBlock(idx, 1)}
                    aria-label={`Bajar ${SUMMARY_BLOCK_LABELS[item.id]}`}
                    className="p-1 text-[#6B645C] hover:text-[#1C1917] disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {layoutConfig
        .filter((item) => item.visible)
        .map((item) => (
          <Fragment key={item.id}>
            {item.id === 'health' && !loading && (
              <FinancialHealthCard
                report={financialHealth}
                onAction={handleHealthAction}
              />
            )}

            {/* 4 Tactile KPI Cards with Sparklines & Month-over-Month Deltas */}
            {item.id === 'kpis' && (loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="surface-card rounded-xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-3.5 w-24 bg-[#EFECE6] rounded" />
              <div className="h-7 w-36 bg-[#EFECE6] rounded" />
              <div className="h-8 w-full bg-[#F5F2EC] rounded" />
            </div>
          ))}
        </div>
      ) : (
        <motion.section
          key={`kpis-${period.mode}-${period.anchorDate}`}
          initial={{ opacity: 0.65, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Indicadores del período"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {/* Balance Neto */}
          <div className="surface-card-interactive rounded-xl p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Balance neto
                </p>
                <span className="text-[11px] text-[#8C847A] whitespace-nowrap">
                  {periodBounds.shortLabel}
                </span>
              </div>
              <p
                className={`num-tabular text-2xl font-semibold tracking-tight mt-1.5 ${
                  metrics.netBalance > 0
                    ? 'text-[#166534]'
                    : metrics.netBalance < 0
                      ? 'text-[#B91C1C]'
                      : 'text-[#1C1917]'
                }`}
              >
                {formatCOP(metrics.netBalance, {
                  showSign: metrics.netBalance !== 0,
                })}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">{balanceStateLabel}</p>
            </div>
            <SparklineMiniChart
              values={sparklineData.netSeries}
              strokeColor={metrics.netBalance < 0 ? '#B91C1C' : '#1B4D3E'}
              ariaLabel={`Tendencia de balance neto (${sparklineData.seriesCaption})`}
            />
          </div>

          {/* Ingresos */}
          <div className="surface-card-interactive rounded-xl p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">Ingresos</p>
                {sparklineData.incomeDelta.deltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 num-tabular text-[11px] font-medium ${
                      sparklineData.incomeDelta.deltaPct >= 0
                        ? 'text-[#166534]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {sparklineData.incomeDelta.deltaPct >= 0 ? (
                      <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    )}
                    {sparklineData.incomeDelta.deltaPct > 0 ? '+' : ''}
                    {sparklineData.incomeDelta.deltaPct}%
                  </span>
                )}
              </div>
              <p className="num-tabular text-2xl font-semibold tracking-tight text-[#166534] mt-1.5">
                {metrics.incomeTotal > 0
                  ? formatCOP(metrics.incomeTotal, { type: 'income' })
                  : '$ 0'}
              </p>
              <p className="text-xs text-[#6B645C] mt-1 num-tabular">
                {metrics.incomeCount}{' '}
                {metrics.incomeCount === 1 ? 'movimiento' : 'movimientos'}
              </p>
            </div>
            <SparklineMiniChart
              values={sparklineData.incomeSeries}
              strokeColor="#166534"
              ariaLabel="Tendencia de ingresos últimos 6 meses"
            />
          </div>

          {/* Gastos */}
          <div className="surface-card-interactive rounded-xl p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">Gastos</p>
                {sparklineData.expenseDelta.deltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 num-tabular text-[11px] font-medium ${
                      sparklineData.expenseDelta.deltaPct <= 0
                        ? 'text-[#166534]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {sparklineData.expenseDelta.deltaPct > 0 ? (
                      <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    )}
                    {sparklineData.expenseDelta.deltaPct > 0 ? '+' : ''}
                    {sparklineData.expenseDelta.deltaPct}%
                  </span>
                )}
              </div>
              <p className="num-tabular text-2xl font-semibold tracking-tight text-[#B91C1C] mt-1.5">
                {metrics.expenseTotal > 0
                  ? formatCOP(metrics.expenseTotal, { type: 'expense' })
                  : '$ 0'}
              </p>
              <p className="text-xs text-[#6B645C] mt-1 num-tabular">
                {metrics.expenseCount}{' '}
                {metrics.expenseCount === 1 ? 'movimiento' : 'movimientos'}
              </p>
            </div>
            <SparklineMiniChart
              values={sparklineData.expenseSeries}
              strokeColor="#C85A4B"
              ariaLabel="Tendencia de gastos últimos 6 meses"
            />
          </div>

          {/* Ahorro neto */}
          <div className="surface-card-interactive rounded-xl p-5 flex flex-col justify-between gap-3">
            <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#6B645C]">
                Ahorro neto
              </p>
              <span className="text-[11px] text-[#8C847A] whitespace-nowrap">
                {sparklineData.seriesCaption}
              </span>
            </div>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-1.5">
              {metrics.savingsRate !== null ? `${metrics.savingsRate}%` : '—'}
            </p>
            <p className="text-xs text-[#6B645C] mt-1">
              {metrics.savingsRate !== null
                ? 'Sobre el total de ingresos'
                : 'Registra ingresos para calcular'}
            </p>
          </div>
          <SparklineMiniChart
            values={sparklineData.savingsSeries}
            strokeColor="#4B5E6D"
            ariaLabel={`Tendencia de tasa de ahorro (${sparklineData.seriesCaption})`}
          />
        </div>
      </motion.section>
      ))}

      {/* Compact Weekly Pulse & Projection Quick Strip */}
      {item.id === 'pulse' && !loading && (
        <div className="surface-card rounded-xl px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#6B645C]">
                Últimos 7 días ({weeklyDigest.rangeLabel})
                {alertCount > 0 && (
                  <span className="text-[#B91C1C] font-medium">
                    {' '}
                    · {alertCount}{' '}
                    {alertCount === 1 ? 'alerta activa' : 'alertas activas'}
                  </span>
                )}
              </p>
              <p className="text-sm text-[#1C1917] leading-snug">
                Gastaste{' '}
                <span className="font-semibold num-tabular">
                  {formatCOP(weeklyDigest.totalExpense)}
                </span>
                {weeklyDigest.expenseDeltaPct !== null && (
                  <span
                    className={`ml-1.5 text-xs font-medium num-tabular ${
                      weeklyDigest.expenseDeltaCOP <= 0
                        ? 'text-[#166534]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    ({weeklyDigest.expenseDeltaPct > 0 ? '+' : ''}
                    {weeklyDigest.expenseDeltaPct}% vs. semana anterior)
                  </span>
                )}
                {weeklyDigest.topCategory && (
                  <span className="text-xs text-[#6B645C]">
                    {' '}
                    · Mayor rubro: {weeklyDigest.topCategory.name}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAlerts('digest')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Resumen y alertas</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNavigatePlanner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <TrendingUp
                className="w-3.5 h-3.5 text-[#1B4D3E]"
                aria-hidden="true"
              />
              <span>Proyección 6/12 meses</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive Cash Flow Evolution Chart (Días / Semanas / Meses synced with global period) */}
      {item.id === 'cashflow' && !loading && (
        <CashFlowTrendChart
          transactions={transactions}
          period={period}
          onChangePeriod={onChangePeriod}
        />
      )}

      {/* Main Content: Empty state or 2-column Interactive Donut + Recent Movements */}
      {item.id === 'breakdown' && (!loading && periodTransactions.length === 0 ? (
        <section className="surface-card rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            Aún no hay movimientos en {periodBounds.label}
          </h2>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto leading-relaxed mb-6">
            Registra tu primer ingreso o gasto del período para ver la dona interactiva por categoría y el balance neto en tiempo real.
          </p>
          <button
            type="button"
            onClick={onOpenNewTransaction}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Registrar primer movimiento</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 cols: Interactive Donut + Synced Category Breakdown */}
          <section className="lg:col-span-7 surface-card rounded-xl p-5 sm:p-6 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#EFEAE1]">
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                  Distribución por categoría
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Pasa el cursor o toca una porción · Haz clic para filtrar movimientos
                </p>
              </div>

              <div className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setBreakdownType('expense');
                    setHoveredCategoryId(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    breakdownType === 'expense'
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  Gastos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBreakdownType('income');
                    setHoveredCategoryId(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    breakdownType === 'income'
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  Ingresos
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-6 space-y-5 animate-pulse">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between">
                      <div className="h-4 w-32 bg-[#EFECE6] rounded" />
                      <div className="h-4 w-24 bg-[#EFECE6] rounded" />
                    </div>
                    <div className="h-2 w-full bg-[#F5F2EC] rounded" />
                  </div>
                ))}
              </div>
            ) : categoryBreakdown.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <p className="text-sm text-[#6B645C]">
                  No hay {breakdownType === 'expense' ? 'gastos' : 'ingresos'}{' '}
                  registrados en {periodBounds.label}.
                </p>
              </div>
            ) : (
              <div className="pt-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center flex-1">
                {/* Interactive Donut */}
                <div className="md:col-span-5 flex flex-col items-center justify-center">
                  <InteractiveDonutChart
                    slices={donutSlices}
                    totalValue={breakdownTotal}
                    totalLabel={
                      breakdownType === 'expense'
                        ? 'Total gastos'
                        : 'Total ingresos'
                    }
                    activeId={hoveredCategoryId}
                    onHoverChange={setHoveredCategoryId}
                    onSelectSlice={(slice) =>
                      onSelectCategoryFilter(slice.id, breakdownType)
                    }
                    size={212}
                    thickness={26}
                  />
                </div>

                {/* Synced Interactive List */}
                <div
                  className="md:col-span-7 divide-y divide-[#F0ECE4] max-h-[310px] overflow-y-auto pr-1"
                  onMouseLeave={() => setHoveredCategoryId(null)}
                >
                  {categoryBreakdown.map((item) => {
                    const isActive = hoveredCategoryId === item.categoryId;
                    const isDimmed = hoveredCategoryId !== null && !isActive;

                    return (
                      <button
                        key={item.categoryId}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredCategoryId(item.categoryId)
                        }
                        onFocus={() => setHoveredCategoryId(item.categoryId)}
                        onClick={() =>
                          onSelectCategoryFilter(item.categoryId, breakdownType)
                        }
                        className={`w-full py-3 px-2.5 text-left rounded-lg transition-all cursor-pointer group ${
                          isActive
                            ? 'bg-[#F7F4EE]'
                            : 'hover:bg-[#FAF8F5]'
                        } ${isDimmed ? 'opacity-55' : 'opacity-100'}`}
                      >
                        <div className="flex items-baseline justify-between gap-3 mb-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-[3px] shrink-0 transition-transform"
                              style={{
                                backgroundColor: item.colorHex,
                                transform: isActive ? 'scale(1.2)' : 'scale(1)',
                              }}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                              {item.name}
                            </span>
                            <span className="text-[11px] text-[#8C847A] num-tabular shrink-0">
                              · {item.count}
                            </span>
                          </div>

                          <div className="flex items-baseline gap-2 shrink-0">
                            <span className="num-tabular text-xs sm:text-sm font-medium text-[#1C1917]">
                              {formatCOP(item.amount)}
                            </span>
                            <span className="num-tabular text-xs text-[#6B645C] w-8 text-right">
                              {item.percentage}%
                            </span>
                          </div>
                        </div>

                        <div className="h-1.5 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(item.percentage, 3)}%`,
                              backgroundColor: item.colorHex,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Right 5 cols: Recent Transactions */}
          <section className="lg:col-span-5 surface-card rounded-xl p-5 sm:p-6 flex flex-col">
            <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-[#EFEAE1]">
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                Movimientos recientes
              </h2>
              <button
                type="button"
                onClick={onViewAllTransactions}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                <span>Ver todos</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {loading ? (
              <div className="py-4 space-y-4 animate-pulse">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex justify-between py-1.5">
                    <div className="space-y-1.5">
                      <div className="h-4 w-36 bg-[#EFECE6] rounded" />
                      <div className="h-3 w-24 bg-[#F5F2EC] rounded" />
                    </div>
                    <div className="h-4 w-20 bg-[#EFECE6] rounded" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-[#F0ECE4] mt-1 flex-1">
                {recentTransactions.map((tx) => {
                  const isTransfer = tx.type === 'transfer';
                  const liveCategory = isTransfer
                    ? null
                    : categories.find((c) => c.id === tx.categoryId);
                  const fromName = tx.accountId
                    ? (accountNameMap.get(tx.accountId) ?? tx.accountName)
                    : '';
                  const toName = tx.toAccountId
                    ? (accountNameMap.get(tx.toAccountId) ?? tx.toAccountName)
                    : '';
                  const subtitleLabel = isTransfer
                    ? fromName && toName
                      ? `${fromName} → ${toName}`
                      : 'Entre cuentas'
                    : (liveCategory?.name ?? tx.categoryName);
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#FAF8F5] -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1C1917] truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-[#6B645C] mt-0.5 truncate">
                          <span className="num-tabular">
                            {formatShortDate(tx.date)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{subtitleLabel}</span>
                        </p>
                      </div>
                      <span
                        className={`num-tabular text-sm font-medium whitespace-nowrap shrink-0 ${
                          tx.type === 'income'
                            ? 'text-[#166534]'
                            : tx.type === 'transfer'
                              ? 'text-[#4B5E6D]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatCOP(tx.amount, { type: tx.type })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ))}

      {/* Upcoming 7-Day Payments & Liquidity Readiness Strip */}
      {item.id === 'weeklyPayments' && !loading && (
        <section
          aria-label="Calendario de pagos esta semana"
          className="surface-card rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-center shrink-0 mt-0.5">
              <CalendarClock
                className="w-4 h-4 text-[#1B4D3E]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#6B645C]">
                Compromisos próximos 7 días · Calendario de pagos
              </p>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-0.5">
                <span className="font-editorial text-lg font-medium num-tabular text-[#1C1917]">
                  {formatCOP(weeklyPaymentSnapshot.totalDueCOP)}
                </span>
                {weeklyPaymentSnapshot.count === 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs text-[#166534] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Sin vencimientos esta semana
                  </span>
                ) : weeklyPaymentSnapshot.covered ? (
                  <span className="inline-flex items-center gap-1 text-xs text-[#166534] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {weeklyPaymentSnapshot.count}{' '}
                    {weeklyPaymentSnapshot.count === 1 ? 'pago' : 'pagos'} ·
                    cubierto con tu liquidez
                    {weeklyPaymentSnapshot.overdueCount > 0
                      ? ` (${weeklyPaymentSnapshot.overdueCount} vencido${weeklyPaymentSnapshot.overdueCount > 1 ? 's' : ''})`
                      : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-[#B91C1C] font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    Faltan {formatCOP(weeklyPaymentSnapshot.shortfallCOP)} en
                    liquidez para cubrir esta semana
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateCalendar}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>Abrir calendario</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* Monthly Budgets & Savings Goals 2-Column Strip */}
      {item.id === 'planning' && !loading && (
        <section
          aria-label="Presupuestos y metas de ahorro"
          className="grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          {/* Presupuestos del mes */}
          <div className="surface-card rounded-xl p-5 sm:p-6 flex flex-col">
            <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#EFEAE1]">
              <div>
                <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                  Presupuestos de {formatMonthLabel(activeMonthKey)}
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  {budgetSnapshot.items.length === 0
                    ? 'Controla topes de gasto por categoría'
                    : budgetSnapshot.alertCount > 0
                      ? `${budgetSnapshot.alertCount} ${budgetSnapshot.alertCount === 1 ? 'categoría en alerta' : 'categorías en alerta'}`
                      : `${budgetSnapshot.items.length} ${budgetSnapshot.items.length === 1 ? 'categoría en control' : 'categorías en control'}`}
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateBudgets}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Ver presupuestos</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {budgetSnapshot.items.length === 0 ? (
              <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-[#6B645C] leading-relaxed">
                  Fija límites mensuales en COP para tus categorías clave y recibe avisos visuales antes de pasarte.
                </p>
                <button
                  type="button"
                  onClick={onNavigateBudgets}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Configurar</span>
                </button>
              </div>
            ) : (
              <div className="pt-4 space-y-3.5 flex-1">
                {budgetSnapshot.items.slice(0, 4).map((item) => {
                  const barColor =
                    item.health === 'exceeded'
                      ? '#B91C1C'
                      : item.health === 'warning'
                        ? '#B45309'
                        : '#1B4D3E';
                  return (
                    <button
                      key={item.budget.id}
                      type="button"
                      onClick={onNavigateBudgets}
                      className="w-full text-left group space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                          {item.health !== 'healthy' && (
                            <AlertTriangle
                              className={`w-3.5 h-3.5 shrink-0 ${
                                item.health === 'exceeded'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#B45309]'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="num-tabular shrink-0 text-[#1C1917] font-medium">
                          {formatCOP(item.spent)}{' '}
                          <span className="text-[#8C847A] font-normal">
                            / {formatCOP(item.budget.monthlyLimit)} ({item.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="relative h-1.5 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(item.pct, item.spent > 0 ? 2 : 0))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-px bg-[#1C1917]/30"
                          style={{ left: `${item.budget.alertThresholdPct}%` }}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Metas de ahorro */}
          <div className="surface-card rounded-xl p-5 sm:p-6 flex flex-col">
            <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#EFEAE1]">
              <div>
                <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                  Metas de ahorro
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5 num-tabular">
                  {goalSnapshot.active.length === 0
                    ? 'Define tus objetivos en COP'
                    : `${formatCOP(goalSnapshot.totalSaved)} de ${formatCOP(goalSnapshot.totalTarget)} · ${goalSnapshot.globalPct}%`}
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateGoals}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Ver metas</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {goalSnapshot.active.length === 0 ? (
              <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-[#6B645C] leading-relaxed">
                  Crea una meta para tu fondo de emergencia, viaje o proyecto y vincúlala a una Cajita Nu o llévala manualmente.
                </p>
                <button
                  type="button"
                  onClick={onNavigateGoals}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Crear meta</span>
                </button>
              </div>
            ) : (
              <div className="pt-4 space-y-3.5 flex-1">
                {goalSnapshot.active.slice(0, 4).map((item) => (
                  <button
                    key={item.goal.id}
                    type="button"
                    onClick={onNavigateGoals}
                    className="w-full text-left group space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                        <span
                          className="w-2 h-2 rounded-[2px] shrink-0"
                          style={{ backgroundColor: item.goal.colorHex }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.goal.name}</span>
                        {item.linkedName && (
                          <span className="text-[11px] text-[#8C847A] font-normal truncate hidden sm:inline">
                            · {item.linkedName}
                          </span>
                        )}
                      </span>
                      <span className="num-tabular shrink-0 text-[#1C1917] font-medium">
                        {formatCOP(item.savedCOP)}{' '}
                        <span className="text-[#8C847A] font-normal">
                          / {formatCOP(item.goal.targetAmount)} ({item.pct}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(item.pct, item.savedCOP > 0 ? 2 : 0))}%`,
                          backgroundColor:
                            item.pct >= 100 ? '#166534' : item.goal.colorHex,
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Consolidated Portfolio Card with Interactive Proportional Asset Bar */}
      {item.id === 'portfolio' && !loading && (
        <section
          aria-label="Consolidado de productos financieros"
          className="surface-card rounded-xl overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[#EFEAE1] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                Patrimonio y consolidado de productos
              </h2>
              <p className="text-xs text-[#6B645C]">
                {accounts.length > 0
                  ? `${accounts.length} ${accounts.length === 1 ? 'producto activo' : 'productos activos'} · ${usdtCopQuote ? 'USDT/COP Binance' : 'Tasa USD'}: ${formatCOP(usdToCopRate)}`
                  : 'Registra tus cuentas de ahorro, Cajitas Nu, Binance, tarjetas o préstamos'}
              </p>
            </div>

            {accounts.length > 0 ? (
              <button
                type="button"
                onClick={onNavigateAccounts}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                <span>Ver todas las cuentas</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenNewAccount}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#1B4D3E] border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Agregar cuenta</span>
              </button>
            )}
          </div>

          {accounts.length > 0 || consolidation.standaloneDebtsCOP > 0 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]">
                <div className="px-6 py-4">
                  <p className="text-xs text-[#6B645C]">Patrimonio neto</p>
                  <p
                    className={`num-tabular text-xl font-semibold mt-1 ${
                      consolidation.netWorthCOP > 0
                        ? 'text-[#166534]'
                        : consolidation.netWorthCOP < 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#1C1917]'
                    }`}
                  >
                    {formatCOP(consolidation.netWorthCOP, {
                      showSign: consolidation.netWorthCOP !== 0,
                    })}
                  </p>
                  <p className="text-xs text-[#8C847A] mt-0.5">
                    Activos menos pasivos
                  </p>
                </div>

                <div className="px-6 py-4">
                  <p className="text-xs text-[#6B645C]">Total activos</p>
                  <p className="num-tabular text-xl font-semibold text-[#166534] mt-1">
                    {formatCOP(consolidation.totalAssetsCOP)}
                  </p>
                  <p className="text-xs text-[#8C847A] mt-0.5 truncate">
                    Ahorro · Liquidez · Binance / Cripto
                  </p>
                </div>

                <div className="px-6 py-4">
                  <p className="text-xs text-[#6B645C]">Total pasivos</p>
                  <p
                    className={`num-tabular text-xl font-semibold mt-1 ${
                      consolidation.totalLiabilitiesCOP > 0
                        ? 'text-[#B91C1C]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    {formatCOP(consolidation.totalLiabilitiesCOP)}
                  </p>
                  <p className="text-xs text-[#8C847A] mt-0.5 truncate">
                    {consolidation.creditCardsLimitCOP > 0
                      ? `Cupo disponible en tarjetas: ${formatCOP(consolidation.creditCardsAvailableCOP)}`
                      : 'Tarjetas, préstamos y deudas'}
                  </p>
                </div>

                <div className="px-6 py-4">
                  <p className="text-xs text-[#6B645C]">
                    Rendimientos a la fecha
                  </p>
                  <p
                    className={`num-tabular text-xl font-semibold mt-1 ${
                      consolidation.totalYieldEarnedCOP > 0
                        ? 'text-[#166534]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    {consolidation.totalYieldEarnedCOP > 0
                      ? formatCOP(consolidation.totalYieldEarnedCOP, {
                          type: 'income',
                        })
                      : '$ 0'}
                  </p>
                  <p className="text-xs text-[#8C847A] mt-0.5 truncate num-tabular">
                    {consolidation.yieldingAccountCount > 0
                      ? `${consolidation.yieldingAccountCount} ${consolidation.yieldingAccountCount === 1 ? 'producto' : 'productos'}${consolidation.totalYieldEarnedUSD > 0 ? ` · incluye ${formatUSD(consolidation.totalYieldEarnedUSD)}` : ''}`
                      : 'Configúralo al crear o editar tus productos'}
                  </p>
                </div>
              </div>

              {assetBarSegments.length > 0 && (
                <div className="px-6 py-5 border-t border-[#EFEAE1] bg-[#FAF8F5]/70 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-medium text-[#6B645C]">
                      Composición de activos · toca cualquier segmento para abrir Cuentas
                    </p>

                    <div
                      role="tablist"
                      aria-label="Tipo de gráfico del patrimonio consolidado"
                      className="inline-flex items-center p-0.5 bg-[#EFEAE1] border border-[#E5DFD5] rounded-lg"
                    >
                      {(
                        [
                          { id: 'pie', label: 'Torta' },
                          { id: 'donut', label: 'Dona' },
                          { id: 'bar', label: 'Barra' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={portfolioChartView === opt.id}
                          onClick={() => {
                            setPortfolioChartView(opt.id);
                            setHoveredAssetBucket(null);
                          }}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                            portfolioChartView === opt.id
                              ? 'bg-white text-[#1C1917] shadow-xs'
                              : 'text-[#6B645C] hover:text-[#1C1917]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {portfolioChartView === 'bar' ? (
                    <ProportionalBarChart
                      segments={assetBarSegments}
                      onSelectSegment={() => onNavigateAccounts()}
                    />
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center pt-1">
                      <div className="md:col-span-4 flex justify-center">
                        <InteractiveDonutChart
                          slices={assetPieSlices}
                          totalValue={consolidation.totalAssetsCOP}
                          totalLabel="Total activos"
                          activeId={hoveredAssetBucket}
                          onHoverChange={setHoveredAssetBucket}
                          onSelectSlice={() => onNavigateAccounts()}
                          variant={portfolioChartView}
                          size={196}
                          thickness={24}
                        />
                      </div>

                      <div
                        className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3"
                        onMouseLeave={() => setHoveredAssetBucket(null)}
                      >
                        {consolidation.assetBuckets.map((bucket) => {
                          const isHovered = hoveredAssetBucket === bucket.key;
                          return (
                            <button
                              key={bucket.key}
                              type="button"
                              onMouseEnter={() =>
                                setHoveredAssetBucket(bucket.key)
                              }
                              onFocus={() => setHoveredAssetBucket(bucket.key)}
                              onClick={onNavigateAccounts}
                              className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                                isHovered
                                  ? 'bg-white border-[#1B4D3E]/50 shadow-xs'
                                  : 'bg-white/80 border-[#E5DFD5] hover:border-[#D5CCBF]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] truncate">
                                  <span
                                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                                    style={{ backgroundColor: bucket.colorHex }}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{bucket.label}</span>
                                </span>
                                <span className="num-tabular text-xs font-medium text-[#6B645C] shrink-0">
                                  {bucket.percentage}%
                                </span>
                              </div>
                              <p className="num-tabular text-sm font-semibold text-[#1C1917]">
                                {formatCOP(bucket.amountCOP)}
                              </p>
                              <p className="text-[11px] text-[#8C847A] truncate">
                                {bucket.key === 'crypto' &&
                                bucket.amountUSD &&
                                bucket.amountUSD > 0
                                  ? `${formatUSD(bucket.amountUSD)} · ${bucket.count} ${bucket.count === 1 ? 'activo' : 'activos'}`
                                  : `${bucket.count} ${bucket.count === 1 ? 'producto' : 'productos'}`}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="px-6 py-5 text-sm text-[#6B645C] flex flex-wrap items-center justify-between gap-4">
              <span>
                Aún no has agregado cuentas bancarias, Cajitas Nu, tarjetas de crédito ni productos de Binance.
              </span>
              <button
                type="button"
                onClick={onOpenNewAccount}
                className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Configurar ahora
              </button>
            </div>
          )}
        </section>
      )}
          </Fragment>
        ))}
    </div>
  );
}
