import type { Transaction } from '../types/finance';
import {
  formatMonthLabel,
  formatShortDate,
  getTodayDateKey,
  shiftMonthKey,
} from './format';
import {
  addDays,
  daysBetweenInclusive,
  getWeekStartMonday,
  getWeekdayShort,
  isDateInPeriod,
  resolvePeriodBounds,
  shiftPeriod,
  type PeriodMode,
  type PeriodSelection,
} from './periodFilter';

export type TimeRangeKey = '1M' | '3M' | '6M' | '1Y';
export type ChartGroupBy = 'day' | 'week' | 'month';

export interface MonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
  savingsRate: number | null;
  txCount: number;
}

export interface DailyCumulativePoint {
  day: number;
  dateKey: string;
  label: string;
  dailyIncome: number;
  dailyExpense: number;
  cumIncome: number;
  cumExpense: number;
  cumNet: number;
}

export interface TrendBucketPoint {
  key: string;
  shortLabel: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
  savingsRate: number | null;
  txCount: number;
  isActive: boolean;
  targetPeriod: PeriodSelection;
}

export interface DailyRangeCumulativePoint {
  dateKey: string;
  shortLabel: string;
  fullLabel: string;
  dailyIncome: number;
  dailyExpense: number;
  cumIncome: number;
  cumExpense: number;
  cumNet: number;
  isActive: boolean;
  targetPeriod: PeriodSelection;
}

export type PeriodChartSeries =
  | {
      kind: 'bars';
      subtitle: string;
      clickHint: string;
      buckets: TrendBucketPoint[];
      totals: { income: number; expense: number; net: number };
    }
  | {
      kind: 'cumulative';
      subtitle: string;
      clickHint: string;
      points: DailyRangeCumulativePoint[];
      totals: { income: number; expense: number; net: number };
    };

export interface KpiDelta {
  deltaPct: number | null;
  previousValue: number;
  hasPreviousData: boolean;
}

export interface PeriodSparklineBundle {
  netSeries: number[];
  incomeSeries: number[];
  expenseSeries: number[];
  savingsSeries: number[];
  incomeDelta: KpiDelta;
  expenseDelta: KpiDelta;
  seriesCaption: string;
}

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

export function formatShortMonthTag(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  const short = SHORT_MONTHS[idx] ?? mStr;
  return `${short} ${yStr.slice(2)}`;
}

export function formatCompactCOP(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '−' : '';

  if (abs >= 1_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}B`;
  }
  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    const str = val >= 10 ? val.toFixed(0) : val.toFixed(1).replace(/\.0$/, '');
    return `${sign}$${str.replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return `${sign}$${val}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function getDefaultGroupByForPeriod(mode: PeriodMode): ChartGroupBy {
  if (mode === 'day' || mode === 'week') return 'day';
  if (mode === 'month') return 'week';
  return 'month';
}

export function buildMonthlyTrendSeries(
  transactions: Transaction[],
  endMonthKey: string,
  monthCount: number,
): MonthlyTrendPoint[] {
  const keys: string[] = [];
  for (let i = monthCount - 1; i >= 0; i--) {
    keys.push(shiftMonthKey(endMonthKey, -i));
  }

  const buckets = new Map<
    string,
    { income: number; expense: number; txCount: number }
  >();
  for (const key of keys) {
    buckets.set(key, { income: 0, expense: 0, txCount: 0 });
  }

  for (const tx of transactions) {
    const bucket = buckets.get(tx.monthKey);
    if (!bucket) continue;
    if (tx.type === 'income') {
      bucket.income += tx.amount;
      bucket.txCount += 1;
    } else if (tx.type === 'expense') {
      bucket.expense += tx.amount;
      bucket.txCount += 1;
    }
  }

  return keys.map((key) => {
    const bucket = buckets.get(key) ?? { income: 0, expense: 0, txCount: 0 };
    const net = bucket.income - bucket.expense;
    const savingsRate =
      bucket.income > 0
        ? Math.round(((bucket.income - bucket.expense) / bucket.income) * 100)
        : null;

    return {
      monthKey: key,
      shortLabel: formatShortMonthTag(key),
      fullLabel: formatMonthLabel(key),
      income: bucket.income,
      expense: bucket.expense,
      net,
      savingsRate,
      txCount: bucket.txCount,
    };
  });
}

export function buildDailyMonthSeries(
  transactions: Transaction[],
  monthKey: string,
): DailyCumulativePoint[] {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const daysInMonth = new Date(year, month, 0).getDate();

  const dailyMap = new Map<number, { income: number; expense: number }>();
  for (const tx of transactions) {
    if (tx.monthKey !== monthKey) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const dayNum = Number(tx.date.slice(8, 10));
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > daysInMonth) continue;
    const prev = dailyMap.get(dayNum) ?? { income: 0, expense: 0 };
    if (tx.type === 'income') prev.income += tx.amount;
    else prev.expense += tx.amount;
    dailyMap.set(dayNum, prev);
  }

  let cumIncome = 0;
  let cumExpense = 0;
  const points: DailyCumulativePoint[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const entry = dailyMap.get(d) ?? { income: 0, expense: 0 };
    cumIncome += entry.income;
    cumExpense += entry.expense;
    const dayStr = String(d).padStart(2, '0');
    points.push({
      day: d,
      dateKey: `${monthKey}-${dayStr}`,
      label: `Día ${d}`,
      dailyIncome: entry.income,
      dailyExpense: entry.expense,
      cumIncome,
      cumExpense,
      cumNet: cumIncome - cumExpense,
    });
  }

  return points;
}

export function computeKpiDelta(current: number, previous: number): KpiDelta {
  if (previous === 0) {
    return {
      deltaPct: null,
      previousValue: previous,
      hasPreviousData: false,
    };
  }
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return {
    deltaPct: pct,
    previousValue: previous,
    hasPreviousData: true,
  };
}

function summarizeRange(
  transactions: Transaction[],
  startDate: string,
  endDate: string,
): { income: number; expense: number; net: number; savingsRate: number | null; txCount: number } {
  let income = 0;
  let expense = 0;
  let txCount = 0;
  for (const tx of transactions) {
    if (tx.date < startDate || tx.date > endDate) continue;
    if (tx.type === 'income') {
      income += tx.amount;
      txCount += 1;
    } else if (tx.type === 'expense') {
      expense += tx.amount;
      txCount += 1;
    }
  }
  const net = income - expense;
  const savingsRate =
    income > 0 ? Math.round(((income - expense) / income) * 100) : null;
  return { income, expense, net, savingsRate, txCount };
}

export function buildChartSeriesForPeriod(
  transactions: Transaction[],
  period: PeriodSelection,
  groupBy: ChartGroupBy,
): PeriodChartSeries {
  const bounds = resolvePeriodBounds(period);
  const today = getTodayDateKey();

  // 1. GROUP BY DAYS
  if (groupBy === 'day') {
    // For single day or single week: crisp 7-day grouped bars!
    if (period.mode === 'day' || period.mode === 'week') {
      const startDate =
        period.mode === 'day' ? addDays(period.anchorDate, -6) : bounds.startDate;
      const dayKeys: string[] = [];
      for (let i = 0; i < 7; i++) {
        dayKeys.push(addDays(startDate, i));
      }

      const dayMap = new Map<
        string,
        { income: number; expense: number; txCount: number }
      >();
      for (const dk of dayKeys) {
        dayMap.set(dk, { income: 0, expense: 0, txCount: 0 });
      }
      for (const tx of transactions) {
        const entry = dayMap.get(tx.date);
        if (!entry) continue;
        if (tx.type === 'income') {
          entry.income += tx.amount;
          entry.txCount += 1;
        } else if (tx.type === 'expense') {
          entry.expense += tx.amount;
          entry.txCount += 1;
        }
      }

      let totalIncome = 0;
      let totalExpense = 0;
      const buckets: TrendBucketPoint[] = dayKeys.map((dk) => {
        const entry = dayMap.get(dk) ?? { income: 0, expense: 0, txCount: 0 };
        totalIncome += entry.income;
        totalExpense += entry.expense;
        const net = entry.income - entry.expense;
        const savingsRate =
          entry.income > 0
            ? Math.round(((entry.income - entry.expense) / entry.income) * 100)
            : null;
        const wd = getWeekdayShort(dk);
        const dayNum = Number(dk.slice(8, 10));
        return {
          key: dk,
          shortLabel: `${wd} ${dayNum}`,
          fullLabel: `${wd} ${formatShortDate(dk)}`,
          income: entry.income,
          expense: entry.expense,
          net,
          savingsRate,
          txCount: entry.txCount,
          isActive:
            period.mode === 'day'
              ? dk === period.anchorDate
              : dk === today && bounds.isCurrent,
          targetPeriod: { mode: 'day', anchorDate: dk },
        };
      });

      return {
        kind: 'bars',
        subtitle:
          period.mode === 'day'
            ? `Últimos 7 días hasta ${bounds.label}`
            : `Día a día en la semana ${bounds.label}`,
        clickHint: 'Haz clic en un día para ver su detalle',
        buckets,
        totals: {
          income: totalIncome,
          expense: totalExpense,
          net: totalIncome - totalExpense,
        },
      };
    }

    // For month / 3m / 6m / 1y grouped by day: smooth cumulative area/line chart!
    const totalDays = daysBetweenInclusive(bounds.startDate, bounds.endDate);
    const dailyMap = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      if (!isDateInPeriod(tx.date, bounds)) continue;
      if (tx.type !== 'income' && tx.type !== 'expense') continue;
      const prev = dailyMap.get(tx.date) ?? { income: 0, expense: 0 };
      if (tx.type === 'income') prev.income += tx.amount;
      else prev.expense += tx.amount;
      dailyMap.set(tx.date, prev);
    }

    let cumIncome = 0;
    let cumExpense = 0;
    const points: DailyRangeCumulativePoint[] = [];
    for (let i = 0; i < totalDays; i++) {
      const dk = addDays(bounds.startDate, i);
      const entry = dailyMap.get(dk) ?? { income: 0, expense: 0 };
      cumIncome += entry.income;
      cumExpense += entry.expense;
      const wd = getWeekdayShort(dk);
      points.push({
        dateKey: dk,
        shortLabel:
          period.mode === 'month' ? `Día ${Number(dk.slice(8, 10))}` : formatShortDate(dk),
        fullLabel: `${wd} ${formatShortDate(dk)} ${dk.slice(0, 4)}`,
        dailyIncome: entry.income,
        dailyExpense: entry.expense,
        cumIncome,
        cumExpense,
        cumNet: cumIncome - cumExpense,
        isActive: dk === period.anchorDate,
        targetPeriod: { mode: 'day', anchorDate: dk },
      });
    }

    return {
      kind: 'cumulative',
      subtitle: `Flujo acumulado día a día en ${bounds.label}`,
      clickHint: 'Toca cualquier punto del gráfico para abrir ese día',
      points,
      totals: {
        income: cumIncome,
        expense: cumExpense,
        net: cumIncome - cumExpense,
      },
    };
  }

  // 2. GROUP BY WEEKS
  if (groupBy === 'week') {
    const activeWeekStart = getWeekStartMonday(period.anchorDate);
    let weekStarts: string[] = [];
    let subtitle = '';

    if (period.mode === 'month') {
      // All weeks overlapping the selected month
      let cursor = getWeekStartMonday(bounds.startDate);
      while (cursor <= bounds.endDate) {
        weekStarts.push(cursor);
        cursor = addDays(cursor, 7);
      }
      subtitle = `Semanas de ${bounds.label}`;
    } else if (period.mode === 'day' || period.mode === 'week') {
      // Trailing 8 weeks ending on active week
      for (let i = 7; i >= 0; i--) {
        weekStarts.push(addDays(activeWeekStart, -i * 7));
      }
      subtitle = `Últimas 8 semanas hasta ${formatShortDate(addDays(activeWeekStart, 6))}`;
    } else if (period.mode === '3m') {
      // Exact weeks spanning the 3-month period (usually 13–14 weeks)
      let cursor = getWeekStartMonday(bounds.startDate);
      while (cursor <= bounds.endDate) {
        weekStarts.push(cursor);
        cursor = addDays(cursor, 7);
      }
      subtitle = `Evolución semanal en ${bounds.label}`;
    } else {
      // 6m or 1y: trailing 16 weeks ending at the period's end week so bars stay clean & tappable
      const endWeekStart = getWeekStartMonday(
        bounds.isCurrent ? today : bounds.endDate,
      );
      for (let i = 15; i >= 0; i--) {
        weekStarts.push(addDays(endWeekStart, -i * 7));
      }
      subtitle = `Últimas 16 semanas hasta ${formatShortDate(addDays(endWeekStart, 6))}`;
    }

    let totalIncome = 0;
    let totalExpense = 0;
    const buckets: TrendBucketPoint[] = weekStarts.map((ws, idx) => {
      const we = addDays(ws, 6);
      // Clip to month bounds only when viewing a single month so totals match the month card
      const rangeStart =
        period.mode === 'month' && ws < bounds.startDate ? bounds.startDate : ws;
      const rangeEnd =
        period.mode === 'month' && we > bounds.endDate ? bounds.endDate : we;

      const stats = summarizeRange(transactions, rangeStart, rangeEnd);
      totalIncome += stats.income;
      totalExpense += stats.expense;

      const shortLabel =
        period.mode === 'month'
          ? `Sem ${idx + 1}`
          : weekStarts.length <= 10
            ? formatShortDate(ws)
            : `${Number(ws.slice(8, 10))}/${Number(ws.slice(5, 7))}`;

      return {
        key: ws,
        shortLabel,
        fullLabel: `Semana ${formatShortDate(ws)} – ${formatShortDate(we)}`,
        income: stats.income,
        expense: stats.expense,
        net: stats.net,
        savingsRate: stats.savingsRate,
        txCount: stats.txCount,
        isActive: ws === activeWeekStart,
        targetPeriod: { mode: 'week', anchorDate: ws },
      };
    });

    return {
      kind: 'bars',
      subtitle,
      clickHint: 'Haz clic en una semana para filtrarla en toda la app',
      buckets,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        net: totalIncome - totalExpense,
      },
    };
  }

  // 3. GROUP BY MONTHS
  const endMonthKey = period.anchorDate.slice(0, 7);
  const monthCount =
    period.mode === '3m' ? 3 : period.mode === '1y' ? 12 : 6;
  const monthlySeries = buildMonthlyTrendSeries(
    transactions,
    endMonthKey,
    monthCount,
  );

  let totalIncome = 0;
  let totalExpense = 0;
  const buckets: TrendBucketPoint[] = monthlySeries.map((pt) => {
    totalIncome += pt.income;
    totalExpense += pt.expense;
    const targetAnchor =
      pt.monthKey === today.slice(0, 7) ? today : `${pt.monthKey}-01`;
    return {
      key: pt.monthKey,
      shortLabel: pt.shortLabel,
      fullLabel: pt.fullLabel,
      income: pt.income,
      expense: pt.expense,
      net: pt.net,
      savingsRate: pt.savingsRate,
      txCount: pt.txCount,
      isActive: pt.monthKey === endMonthKey,
      targetPeriod: { mode: 'month', anchorDate: targetAnchor },
    };
  });

  return {
    kind: 'bars',
    subtitle:
      monthCount === 3
        ? `Comparativa mensual (${bounds.label})`
        : monthCount === 12
          ? `Últimos 12 meses hasta ${formatMonthLabel(endMonthKey)}`
          : `Últimos 6 meses hasta ${formatMonthLabel(endMonthKey)}`,
    clickHint: 'Haz clic en un mes para abrirlo en toda la app',
    buckets,
    totals: {
      income: totalIncome,
      expense: totalExpense,
      net: totalIncome - totalExpense,
    },
  };
}

export function buildPeriodSparklines(
  transactions: Transaction[],
  period: PeriodSelection,
): PeriodSparklineBundle {
  const count =
    period.mode === 'day'
      ? 7
      : period.mode === 'week'
        ? 8
        : period.mode === 'month'
          ? 6
          : period.mode === '3m'
            ? 4
            : period.mode === '6m'
              ? 4
              : 3;

  const points: Array<{
    income: number;
    expense: number;
    net: number;
    savingsRate: number;
  }> = [];

  for (let offset = count - 1; offset >= 0; offset--) {
    const p = offset === 0 ? period : shiftPeriod(period, -offset);
    const b = resolvePeriodBounds(p);
    const stats = summarizeRange(transactions, b.startDate, b.endDate);
    points.push({
      income: stats.income,
      expense: stats.expense,
      net: stats.net,
      savingsRate: stats.savingsRate ?? 0,
    });
  }

  const curr = points[points.length - 1];
  const prev = points[points.length - 2];

  const seriesCaption =
    period.mode === 'day'
      ? '7 días'
      : period.mode === 'week'
        ? '8 sem.'
        : period.mode === 'month'
          ? '6 meses'
          : period.mode === '3m'
            ? '4 trim.'
            : period.mode === '6m'
              ? '4 sem.'
              : '3 años';

  return {
    netSeries: points.map((p) => p.net),
    incomeSeries: points.map((p) => p.income),
    expenseSeries: points.map((p) => p.expense),
    savingsSeries: points.map((p) => p.savingsRate),
    incomeDelta: computeKpiDelta(curr?.income ?? 0, prev?.income ?? 0),
    expenseDelta: computeKpiDelta(curr?.expense ?? 0, prev?.expense ?? 0),
    seriesCaption,
  };
}
