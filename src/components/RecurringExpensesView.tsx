import {
  Briefcase,
  Check,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORY_COLOR_MAP,
  RECURRING_FREQUENCIES,
  RECURRING_FREQUENCY_MAP,
  toMonthlyRecurringAmount,
  type Category,
  type RecurringExpense,
  type RecurringFrequency,
  type RecurringSection,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatMonthLabel,
  formatShortDate,
  getCurrentMonthKey,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';
import {
  resolvePeriodBounds,
  scaleMonthlyToPeriod,
  type PeriodSelection,
} from '../utils/periodFilter';
import { PeriodNavigator } from './PeriodNavigator';
import { ProgressRingChart } from './charts/ProgressRingChart';
import { ProportionalBarChart } from './charts/ProportionalBarChart';

type RecurringSectionFilter = 'all' | RecurringSection;
type RecurringStatusFilter = 'active' | 'pending' | 'paid' | 'paused' | 'all';
type RecurringPriceFilter = 'all' | 'fixed' | 'variable';
type RecurringSortKey = 'billing_day' | 'amount_desc' | 'amount_asc' | 'name';

interface RecurringExpensesViewProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  recurringExpenses: RecurringExpense[];
  categories: Category[];
  loading: boolean;
  onOpenNew: (defaultSection?: RecurringSection) => void;
  onEdit: (item: RecurringExpense) => void;
  onToggleActive: (item: RecurringExpense) => Promise<void>;
  onRecordPayment: (
    item: RecurringExpense,
    options: {
      date: string;
      amount: number;
      recordInTransactions: boolean;
      updateEstimate?: boolean;
    },
  ) => Promise<void>;
  onRequestDelete: (item: RecurringExpense) => void;
}

function getDefaultDateForMonth(monthKey: string, billingDay: number): string {
  const todayKey = getTodayDateKey();
  if (monthKey === getCurrentMonthKey()) {
    return todayKey;
  }
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const maxDay = new Date(year, month, 0).getDate();
  const clamped = Math.min(maxDay, Math.max(1, billingDay));
  return `${yStr}-${mStr}-${String(clamped).padStart(2, '0')}`;
}

export function RecurringExpensesView({
  period,
  onChangePeriod,
  recurringExpenses,
  categories,
  loading,
  onOpenNew,
  onEdit,
  onToggleActive,
  onRecordPayment,
  onRequestDelete,
}: RecurringExpensesViewProps) {
  const monthKey = period.anchorDate.slice(0, 7);
  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const [sectionFilter, setSectionFilter] =
    useState<RecurringSectionFilter>('all');
  const [statusFilter, setStatusFilter] =
    useState<RecurringStatusFilter>('active');
  const [priceFilter, setPriceFilter] = useState<RecurringPriceFilter>('all');
  const [frequencyFilter, setFrequencyFilter] = useState<
    'all' | RecurringFrequency
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<RecurringSortKey>('billing_day');

  // Inline payment confirmation state (one row at a time)
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmountDisplay, setPayAmountDisplay] = useState('');
  const [payDate, setPayDate] = useState('');
  const [recordInTransactions, setRecordInTransactions] = useState(true);
  const [updateEstimate, setUpdateEstimate] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const currentMonthKey = getCurrentMonthKey();
  const todayDayOfMonth = new Date().getDate();
  const isCurrentMonth = monthKey === currentMonthKey;
  const isPastMonth = monthKey < currentMonthKey;

  const categoryColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(
        cat.id,
        CATEGORY_COLOR_MAP[cat.colorToken]?.swatchHex ?? '#7A7167',
      );
    }
    return map;
  }, [categories]);

  const sectionSummary = useMemo(() => {
    const summary = {
      all: { totalCount: 0, activeCount: 0, monthlyCOP: 0, pendingCount: 0 },
      personal: {
        totalCount: 0,
        activeCount: 0,
        monthlyCOP: 0,
        pendingCount: 0,
      },
      work: { totalCount: 0, activeCount: 0, monthlyCOP: 0, pendingCount: 0 },
    };

    for (const item of recurringExpenses) {
      const bucket = item.section === 'work' ? summary.work : summary.personal;
      summary.all.totalCount += 1;
      bucket.totalCount += 1;
      if (!item.active) continue;
      const monthlyEq = toMonthlyRecurringAmount(item.amount, item.frequency);
      summary.all.activeCount += 1;
      summary.all.monthlyCOP += monthlyEq;
      bucket.activeCount += 1;
      bucket.monthlyCOP += monthlyEq;
      if (item.lastPaidMonth !== monthKey) {
        summary.all.pendingCount += 1;
        bucket.pendingCount += 1;
      }
    }

    return summary;
  }, [recurringExpenses, monthKey]);

  const sectionScopedItems = useMemo(() => {
    if (sectionFilter === 'all') return recurringExpenses;
    return recurringExpenses.filter((item) => item.section === sectionFilter);
  }, [recurringExpenses, sectionFilter]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let pausedCount = 0;
    let variableActiveCount = 0;
    let variableNoEstimateCount = 0;
    let monthlyEquivalentTotal = 0;
    let paidThisMonthTotal = 0;
    let pendingThisMonthTotal = 0;
    let paidThisMonthCount = 0;
    let pendingThisMonthCount = 0;
    let pendingVariableNoEstimate = 0;
    let autoDebitCount = 0;

    let nextUpcoming: { item: RecurringExpense; daysUntil: number } | null =
      null;

    for (const item of sectionScopedItems) {
      if (!item.active) {
        pausedCount += 1;
        continue;
      }

      activeCount += 1;
      if (item.autoDebit) autoDebitCount += 1;
      if (item.variableAmount) {
        variableActiveCount += 1;
        if (item.amount === 0) variableNoEstimateCount += 1;
      }
      const monthlyEq = toMonthlyRecurringAmount(item.amount, item.frequency);
      monthlyEquivalentTotal += monthlyEq;

      const isPaidInMonth = item.lastPaidMonth === monthKey;
      if (isPaidInMonth) {
        paidThisMonthCount += 1;
        paidThisMonthTotal +=
          item.lastPaidAmount > 0 ? item.lastPaidAmount : item.amount;
      } else {
        pendingThisMonthCount += 1;
        pendingThisMonthTotal += item.amount;
        if (item.variableAmount && item.amount === 0) {
          pendingVariableNoEstimate += 1;
        }

        const daysUntil = item.billingDay - todayDayOfMonth;
        if (
          !nextUpcoming ||
          (daysUntil >= 0 &&
            (nextUpcoming.daysUntil < 0 || daysUntil < nextUpcoming.daysUntil)) ||
          (daysUntil < 0 &&
            nextUpcoming.daysUntil < 0 &&
            item.billingDay < nextUpcoming.item.billingDay)
        ) {
          nextUpcoming = { item, daysUntil };
        }
      }
    }

    const cycleTotal = paidThisMonthTotal + pendingThisMonthTotal;
    const paidProgressPct =
      cycleTotal > 0 ? Math.round((paidThisMonthTotal / cycleTotal) * 100) : 0;

    return {
      activeCount,
      pausedCount,
      variableActiveCount,
      variableNoEstimateCount,
      monthlyEquivalentTotal,
      annualProjection: monthlyEquivalentTotal * 12,
      paidThisMonthTotal,
      pendingThisMonthTotal,
      paidThisMonthCount,
      pendingThisMonthCount,
      pendingVariableNoEstimate,
      paidProgressPct,
      autoDebitCount,
      nextUpcoming,
    };
  }, [sectionScopedItems, monthKey, todayDayOfMonth]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<
      string,
      { categoryId: string; name: string; monthlyCOP: number; count: number }
    >();
    let grandTotal = 0;

    for (const item of sectionScopedItems) {
      if (!item.active) continue;
      const monthly = toMonthlyRecurringAmount(item.amount, item.frequency);
      grandTotal += monthly;
      const key = item.categoryId || item.categoryName;
      const prev = totals.get(key);
      if (prev) {
        prev.monthlyCOP += monthly;
        prev.count += 1;
      } else {
        totals.set(key, {
          categoryId: item.categoryId,
          name: item.categoryName,
          monthlyCOP: monthly,
          count: 1,
        });
      }
    }

    return Array.from(totals.values())
      .sort((a, b) => b.monthlyCOP - a.monthlyCOP)
      .map((row) => ({
        ...row,
        sharePct:
          grandTotal > 0 ? Math.round((row.monthlyCOP / grandTotal) * 100) : 0,
        swatchHex: categoryColorById.get(row.categoryId) ?? '#7A7167',
      }));
  }, [sectionScopedItems, categoryColorById]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = sectionScopedItems.filter((item) => {
      const isPaidInMonth = item.lastPaidMonth === monthKey;
      if (statusFilter === 'active' && !item.active) return false;
      if (statusFilter === 'paused' && item.active) return false;
      if (statusFilter === 'pending' && (!item.active || isPaidInMonth)) {
        return false;
      }
      if (statusFilter === 'paid' && (!item.active || !isPaidInMonth)) {
        return false;
      }
      if (priceFilter === 'fixed' && item.variableAmount) return false;
      if (priceFilter === 'variable' && !item.variableAmount) return false;
      if (frequencyFilter !== 'all' && item.frequency !== frequencyFilter) {
        return false;
      }
      if (q) {
        const sectionKeywords =
          item.section === 'work'
            ? 'trabajo laboral oficina negocio'
            : 'personal hogar';
        const haystack =
          `${item.name} ${item.provider} ${item.categoryName} ${item.accountName} ${item.notes} ${item.variableAmount ? 'variable' : 'fijo'} ${sectionKeywords}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'amount_desc') return b.amount - a.amount;
      if (sortBy === 'amount_asc') return a.amount - b.amount;
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'es');
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.billingDay !== b.billingDay) return a.billingDay - b.billingDay;
      return a.name.localeCompare(b.name, 'es');
    });

    return list;
  }, [
    sectionScopedItems,
    statusFilter,
    priceFilter,
    frequencyFilter,
    searchQuery,
    sortBy,
    monthKey,
  ]);

  const openInlinePay = (item: RecurringExpense) => {
    setPayingId(item.id);
    const seedAmount =
      item.amount > 0
        ? item.amount
        : item.lastPaidAmount > 0
          ? item.lastPaidAmount
          : 0;
    setPayAmountDisplay(
      seedAmount > 0 ? formatCOPDigits(String(seedAmount)) : '',
    );
    setPayDate(getDefaultDateForMonth(monthKey, item.billingDay));
    setRecordInTransactions(true);
    setUpdateEstimate(item.variableAmount && item.amount === 0);
  };

  const handleConfirmInlinePay = async (item: RecurringExpense) => {
    const parsed = parseCOPInput(payAmountDisplay);
    if (parsed <= 0 || !payDate) return;
    setPayBusy(true);
    try {
      await onRecordPayment(item, {
        date: payDate,
        amount: parsed,
        recordInTransactions,
        updateEstimate: item.variableAmount ? updateEstimate : false,
      });
      setPayingId(null);
    } finally {
      setPayBusy(false);
    }
  };

  const handleToggle = async (item: RecurringExpense) => {
    setTogglingId(item.id);
    try {
      await onToggleActive(item);
    } finally {
      setTogglingId(null);
    }
  };

  const describeDueStatus = (
    item: RecurringExpense,
  ): { text: string; toneClass: string } => {
    if (!item.active) {
      return { text: 'Pausado', toneClass: 'text-[#8C847A]' };
    }
    if (item.lastPaidMonth === monthKey) {
      return {
        text: item.lastPaidDate
          ? `Pagado el ${formatShortDate(item.lastPaidDate)}`
          : 'Pagado este mes',
        toneClass: 'text-[#166534] font-medium',
      };
    }
    if (isPastMonth) {
      return {
        text: 'Sin registro ese mes',
        toneClass: 'text-[#8C847A]',
      };
    }
    if (!isCurrentMonth) {
      return {
        text: `Programado día ${String(item.billingDay).padStart(2, '0')}`,
        toneClass: 'text-[#6B645C]',
      };
    }
    const diff = item.billingDay - todayDayOfMonth;
    if (diff === 0) {
      return { text: 'Vence hoy', toneClass: 'text-[#925E18] font-medium' };
    }
    if (diff < 0) {
      const daysAgo = Math.abs(diff);
      return {
        text: `Vencido hace ${daysAgo} ${daysAgo === 1 ? 'día' : 'días'}`,
        toneClass: 'text-[#B91C1C] font-medium',
      };
    }
    return {
      text: `Vence en ${diff} ${diff === 1 ? 'día' : 'días'}`,
      toneClass: diff <= 5 ? 'text-[#925E18] font-medium' : 'text-[#6B645C]',
    };
  };

  const scaledMetrics = useMemo(
    () => scaleMonthlyToPeriod(metrics.monthlyEquivalentTotal, period.mode),
    [metrics.monthlyEquivalentTotal, period.mode],
  );

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Compromisos fijos y suscripciones · {periodBounds.label} · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Gastos recurrentes
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start xl:self-auto">
          <PeriodNavigator period={period} onChangePeriod={onChangePeriod} />

          <button
            type="button"
            onClick={() =>
              onOpenNew(sectionFilter === 'all' ? undefined : sectionFilter)
            }
            className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>
              {sectionFilter === 'work'
                ? 'Nuevo gasto de trabajo'
                : 'Nuevo gasto recurrente'}
            </span>
          </button>
        </div>
      </div>

      {/* Section Switcher: Todos · Personal · Trabajo */}
      <nav
        aria-label="Secciones de gastos recurrentes"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        {(
          [
            {
              id: 'all' as const,
              label: 'Todos los gastos',
              subtitle: 'Personal + Trabajo',
              icon: Layers,
              stats: sectionSummary.all,
            },
            {
              id: 'personal' as const,
              label: 'Personal',
              subtitle: 'Hogar, servicios y suscripciones',
              icon: User,
              stats: sectionSummary.personal,
            },
            {
              id: 'work' as const,
              label: 'Trabajo',
              subtitle: 'Herramientas, oficina y operación',
              icon: Briefcase,
              stats: sectionSummary.work,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isSelected = sectionFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionFilter(tab.id)}
              aria-pressed={isSelected}
              className={`text-left px-5 py-4 rounded-xl border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-white border-[#1B4D3E] shadow-xs'
                  : 'bg-[#FAF8F5] border-[#E5DFD5] hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-[#1B4D3E]' : 'text-[#8C847A]'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`font-editorial text-lg font-medium truncate ${
                      isSelected ? 'text-[#1C1917]' : 'text-[#4A443D]'
                    }`}
                  >
                    {tab.label}
                  </span>
                </span>
                <span className="text-xs num-tabular text-[#8C847A] shrink-0">
                  {tab.stats.activeCount} activo
                  {tab.stats.activeCount === 1 ? '' : 's'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-[11px] text-[#8C847A] truncate">
                  {tab.subtitle}
                </p>
                <p className="num-tabular text-sm font-semibold text-[#1C1917] shrink-0">
                  {formatCOP(
                    scaleMonthlyToPeriod(tab.stats.monthlyCOP, period.mode)
                      .amountCOP,
                  )}
                  <span className="text-[11px] font-normal text-[#8C847A]">
                    {scaledMetrics.unitSuffix}
                  </span>
                </p>
              </div>
            </button>
          );
        })}
      </nav>

      {/* 4-Column KPI Strip */}
      {loading ? (
        <div className="bg-white border border-[#E5DFD5] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E5DFD5]">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="p-6 space-y-3 animate-pulse">
              <div className="h-3.5 w-24 bg-[#EFECE6] rounded" />
              <div className="h-7 w-36 bg-[#EFECE6] rounded" />
              <div className="h-3 w-28 bg-[#F5F2EC] rounded" />
            </div>
          ))}
        </div>
      ) : (
        <section
          aria-label="Resumen de gastos recurrentes"
          className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]"
        >
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              {scaledMetrics.title}
              {sectionFilter === 'work'
                ? ' · Trabajo'
                : sectionFilter === 'personal'
                  ? ' · Personal'
                  : ''}
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {metrics.variableActiveCount > 0 ? '~ ' : ''}
              {formatCOP(scaledMetrics.amountCOP)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {period.mode === 'month'
                ? metrics.variableNoEstimateCount > 0
                  ? `${metrics.variableNoEstimateCount} variable${metrics.variableNoEstimateCount === 1 ? '' : 's'} sin estimado · Anual ${formatCOP(metrics.annualProjection)}`
                  : `Diario: ${formatCOP(Math.round(metrics.monthlyEquivalentTotal / 30))} · Anual: ${formatCOP(metrics.annualProjection)}`
                : `Base mensual: ${formatCOP(metrics.monthlyEquivalentTotal)} · Anual: ${formatCOP(metrics.annualProjection)}`}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Pendiente en {formatMonthLabel(monthKey)}
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                metrics.pendingThisMonthCount > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#166534]'
              }`}
            >
              {metrics.pendingThisMonthTotal > 0
                ? formatCOP(metrics.pendingThisMonthTotal)
                : metrics.pendingVariableNoEstimate > 0
                  ? 'Variable'
                  : formatCOP(0)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {metrics.pendingThisMonthCount} pendiente
              {metrics.pendingThisMonthCount === 1 ? '' : 's'} de{' '}
              {metrics.activeCount} activo{metrics.activeCount === 1 ? '' : 's'}
              {metrics.pendingVariableNoEstimate > 0
                ? ` (${metrics.pendingVariableNoEstimate} sin estimado)`
                : ''}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Pagado en {formatMonthLabel(monthKey)}
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#166534] mt-2">
              {formatCOP(metrics.paidThisMonthTotal)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {metrics.paidThisMonthCount} registrado
              {metrics.paidThisMonthCount === 1 ? '' : 's'} ·{' '}
              {metrics.paidProgressPct}% cubierto
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Próximo vencimiento
            </p>
            {metrics.nextUpcoming ? (
              <>
                <p className="text-lg font-editorial font-medium text-[#1C1917] mt-2 truncate">
                  {metrics.nextUpcoming.item.name}
                </p>
                <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
                  Día{' '}
                  {String(metrics.nextUpcoming.item.billingDay).padStart(2, '0')}{' '}
                  ·{' '}
                  {metrics.nextUpcoming.item.variableAmount
                    ? metrics.nextUpcoming.item.amount > 0
                      ? `~ ${formatCOP(metrics.nextUpcoming.item.amount)} (variable)`
                      : 'Monto variable'
                    : formatCOP(metrics.nextUpcoming.item.amount)}
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-editorial font-medium text-[#166534] mt-2">
                  {metrics.activeCount > 0 ? 'Todo al día' : '—'}
                </p>
                <p className="text-xs text-[#6B645C] mt-1.5">
                  {metrics.activeCount > 0
                    ? 'Sin cobros pendientes este mes'
                    : 'Registra tus gastos fijos'}
                </p>
              </>
            )}
          </div>
        </section>
      )}

      {/* Interactive Visual Overview: Monthly Coverage Ring + Section & Price Type Bars */}
      {!loading && recurringExpenses.length > 0 && (
        <section
          aria-label="Resumen visual de gastos recurrentes"
          className="surface-card rounded-xl p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left: Coverage Ring for Selected Month */}
            <div className="lg:col-span-4 flex items-center gap-5 lg:border-r lg:border-[#EFEAE1] lg:pr-6">
              <ProgressRingChart
                percentage={metrics.paidProgressPct}
                size={116}
                strokeWidth={11}
                accentColor="#1B4D3E"
                label="cubierto"
                ariaLabel={`Avance de pagos recurrentes cubiertos en ${formatMonthLabel(monthKey)}: ${metrics.paidProgressPct}%`}
              />
              <div className="space-y-1 min-w-0">
                <h2 className="font-editorial text-lg font-medium text-[#1C1917] leading-snug">
                  Avance de {formatMonthLabel(monthKey).split(' ')[0]}
                </h2>
                <p className="text-xs text-[#6B645C] num-tabular">
                  {metrics.paidThisMonthCount} de {metrics.activeCount} pagos
                  registrados
                </p>
                <p className="text-xs text-[#166534] num-tabular font-medium">
                  Pagado: {formatCOP(metrics.paidThisMonthTotal)}
                </p>
              </div>
            </div>

            {/* Right: Interactive Proportional Comparisons */}
            <div className="lg:col-span-8 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#6B645C] mb-2">
                  Personal frente a Trabajo (haz clic para filtrar sección)
                </p>
                <ProportionalBarChart
                  activeId={sectionFilter === 'all' ? null : sectionFilter}
                  segments={[
                    {
                      id: 'personal',
                      label: 'Personal',
                      value: sectionSummary.personal.monthlyCOP,
                      color: '#1B4D3E',
                      meta: `${sectionSummary.personal.activeCount} activos`,
                    },
                    {
                      id: 'work',
                      label: 'Trabajo',
                      value: sectionSummary.work.monthlyCOP,
                      color: '#4B5E6D',
                      meta: `${sectionSummary.work.activeCount} activos`,
                    },
                  ]}
                  onSelectSegment={(seg) => {
                    const next = seg.id as RecurringSectionFilter;
                    setSectionFilter((prev) => (prev === next ? 'all' : next));
                  }}
                />
              </div>

              <div className="pt-3 border-t border-[#EFEAE1]">
                <p className="text-xs font-medium text-[#6B645C] mb-2">
                  Precio fijo frente a variable (haz clic para filtrar)
                </p>
                <ProportionalBarChart
                  activeId={priceFilter === 'all' ? null : priceFilter}
                  segments={[
                    {
                      id: 'fixed',
                      label: 'Precio fijo',
                      value: sectionScopedItems.filter(
                        (i) => i.active && !i.variableAmount,
                      ).length,
                      color: '#7A7167',
                    },
                    {
                      id: 'variable',
                      label: 'Precio variable',
                      value: sectionScopedItems.filter(
                        (i) => i.active && i.variableAmount,
                      ).length,
                      color: '#B47B34',
                    },
                  ]}
                  formatValue={(val) =>
                    `${val} ${val === 1 ? 'gasto' : 'gastos'}`
                  }
                  onSelectSegment={(seg) => {
                    const next = seg.id as RecurringPriceFilter;
                    setPriceFilter((prev) => (prev === next ? 'all' : next));
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Empty State or Full Ledger */}
      {!loading && sectionScopedItems.length === 0 ? (
        <section className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            {sectionFilter === 'work'
              ? 'Aún no tienes gastos recurrentes de trabajo'
              : sectionFilter === 'personal'
                ? 'Aún no tienes gastos recurrentes personales'
                : 'Aún no tienes gastos recurrentes registrados'}
          </h2>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto leading-relaxed mb-6">
            {sectionFilter === 'work'
              ? 'Lleva aquí tus herramientas, licencias de software, internet laboral, seguridad social, contador u oficina para separar tus costos de trabajo de tus finanzas personales.'
              : 'Centraliza arriendo, servicios públicos, internet, plan celular, gimnasio y suscripciones para saber exactamente cuánto necesitas cada mes y registrar cada pago en un clic.'}
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenNew(sectionFilter === 'all' ? undefined : sectionFilter)
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>
              {sectionFilter === 'work'
                ? 'Registrar primer gasto de trabajo'
                : sectionFilter === 'personal'
                  ? 'Registrar gasto personal'
                  : 'Registrar primer gasto recurrente'}
            </span>
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Filters Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center p-1 bg-[#F3EFE8] rounded-lg self-start">
              {(
                [
                  { id: 'active', label: `Activos (${metrics.activeCount})` },
                  {
                    id: 'pending',
                    label: `Pendientes (${metrics.pendingThisMonthCount})`,
                  },
                  {
                    id: 'paid',
                    label: `Pagados (${metrics.paidThisMonthCount})`,
                  },
                  { id: 'paused', label: `Pausados (${metrics.pausedCount})` },
                  {
                    id: 'all',
                    label: `Todos (${sectionScopedItems.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search
                  className="w-3.5 h-3.5 text-[#8C847A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar gasto o proveedor..."
                  className="h-9 pl-8 pr-3 w-full sm:w-52 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] outline-none"
                />
              </div>

              <select
                aria-label="Filtrar por tipo de monto"
                value={priceFilter}
                onChange={(e) =>
                  setPriceFilter(e.target.value as RecurringPriceFilter)
                }
                className="h-9 px-2.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] outline-none cursor-pointer"
              >
                <option value="all">Precio: Todos</option>
                <option value="fixed">Precio fijo</option>
                <option value="variable">Monto variable</option>
              </select>

              <select
                aria-label="Filtrar por frecuencia"
                value={frequencyFilter}
                onChange={(e) =>
                  setFrequencyFilter(
                    e.target.value as 'all' | RecurringFrequency,
                  )
                }
                className="h-9 px-2.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] outline-none cursor-pointer"
              >
                <option value="all">Todas las frecuencias</option>
                {RECURRING_FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Ordenar gastos recurrentes"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as RecurringSortKey)}
                className="h-9 px-2.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] outline-none cursor-pointer"
              >
                <option value="billing_day">Orden: Día de cobro</option>
                <option value="amount_desc">Orden: Mayor monto</option>
                <option value="amount_asc">Orden: Menor monto</option>
                <option value="name">Orden: Nombre A–Z</option>
              </select>
            </div>
          </div>

          {/* Recurring Expense Ledger */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl divide-y divide-[#E5DFD5]">
            {loading ? (
              <div className="p-6 space-y-5 animate-pulse">
                {[0, 1, 2].map((slot) => (
                  <div key={slot} className="flex items-center justify-between">
                    <div className="space-y-2">
                      <div className="h-4 w-44 bg-[#EFECE6] rounded" />
                      <div className="h-3 w-64 bg-[#F5F2EC] rounded" />
                    </div>
                    <div className="h-5 w-24 bg-[#EFECE6] rounded" />
                  </div>
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-[#6B645C]">
                  No hay gastos recurrentes que coincidan con este filtro.
                </p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const isPaidInMonth = item.lastPaidMonth === monthKey;
                const dueMeta = describeDueStatus(item);
                const freqMeta = RECURRING_FREQUENCY_MAP[item.frequency];
                const monthlyEq = toMonthlyRecurringAmount(
                  item.amount,
                  item.frequency,
                );
                const swatchHex =
                  categoryColorById.get(item.categoryId) ?? '#7A7167';
                const isInlinePaying = payingId === item.id;

                return (
                  <article
                    key={item.id}
                    className={`p-5 sm:p-6 transition-colors ${
                      !item.active ? 'opacity-70 bg-[#FAF8F5]/50' : ''
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Billing Day Tile + Details */}
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex flex-col items-center justify-center shrink-0">
                          <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#8C847A] leading-none">
                            Día
                          </span>
                          <span className="font-editorial text-lg font-medium text-[#1C1917] num-tabular leading-tight mt-0.5">
                            {String(item.billingDay).padStart(2, '0')}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                            <h2 className="font-editorial text-lg sm:text-xl font-medium text-[#1C1917] leading-snug">
                              {item.name}
                            </h2>
                            {item.provider && (
                              <span className="text-xs text-[#6B645C]">
                                {item.provider}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 text-xs text-[#6B645C] flex flex-wrap items-center gap-x-2 gap-y-1">
                            {sectionFilter === 'all' && (
                              <>
                                <span
                                  className={`inline-flex items-center gap-1 font-medium ${
                                    item.section === 'work'
                                      ? 'text-[#1B4D3E]'
                                      : 'text-[#6B645C]'
                                  }`}
                                >
                                  {item.section === 'work' ? (
                                    <Briefcase
                                      className="w-3 h-3"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <User
                                      className="w-3 h-3"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>
                                    {item.section === 'work'
                                      ? 'Trabajo'
                                      : 'Personal'}
                                  </span>
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: swatchHex }}
                                aria-hidden="true"
                              />
                              <span>{item.categoryName}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{freqMeta.label}</span>
                            {item.variableAmount && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#925E18] font-medium">
                                  Monto variable
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.autoDebit
                                ? 'Débito automático'
                                : 'Pago manual'}
                            </span>
                            {item.accountName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#4A443D]">
                                  {item.accountName}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className={dueMeta.toneClass}>
                              {dueMeta.text}
                            </span>
                          </div>

                          {item.notes && (
                            <p className="text-xs text-[#8C847A] mt-1.5 leading-relaxed max-w-2xl">
                              {item.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right: Amount & Actions */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-4 shrink-0">
                        <div className="lg:text-right">
                          {item.variableAmount ? (
                            isPaidInMonth && item.lastPaidAmount > 0 ? (
                              <>
                                <p className="num-tabular text-base sm:text-lg font-semibold text-[#166534] whitespace-nowrap">
                                  {formatCOP(item.lastPaidAmount)}
                                </p>
                                <p className="text-[11px] text-[#8C847A] whitespace-nowrap">
                                  pagado este mes · variable
                                </p>
                              </>
                            ) : item.amount > 0 ? (
                              <>
                                <p className="num-tabular text-base sm:text-lg font-semibold text-[#1C1917] whitespace-nowrap">
                                  ~ {formatCOP(item.amount)}
                                </p>
                                <p className="num-tabular text-[11px] text-[#925E18] whitespace-nowrap">
                                  {item.frequency !== 'monthly'
                                    ? `≈ ${formatCOP(monthlyEq)} / mes · variable`
                                    : 'estimado · variable'}
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="text-base sm:text-lg font-editorial font-medium text-[#925E18] whitespace-nowrap">
                                  Variable
                                </p>
                                <p className="text-[11px] text-[#8C847A] whitespace-nowrap">
                                  se define al pagar
                                </p>
                              </>
                            )
                          ) : (
                            <>
                              <p className="num-tabular text-base sm:text-lg font-semibold text-[#1C1917] whitespace-nowrap">
                                {formatCOP(item.amount)}
                              </p>
                              {item.frequency !== 'monthly' ? (
                                <p className="num-tabular text-[11px] text-[#8C847A] whitespace-nowrap">
                                  ≈ {formatCOP(monthlyEq)} / mes
                                </p>
                              ) : (
                                <p className="text-[11px] text-[#8C847A]">
                                  precio fijo
                                </p>
                              )}
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.active && !isPaidInMonth && !isInlinePaying && (
                            <button
                              type="button"
                              onClick={() => openInlinePay(item)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Registrar pago</span>
                            </button>
                          )}

                          {item.active && isPaidInMonth && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#166534]">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pagado</span>
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={togglingId === item.id}
                            onClick={() => {
                              void handleToggle(item);
                            }}
                            title={item.active ? 'Pausar gasto' : 'Reactivar gasto'}
                            className="h-9 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {item.active ? (
                              <>
                                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Pausar</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Activar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`Editar ${item.name}`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onRequestDelete(item)}
                            aria-label={`Eliminar ${item.name}`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Inline Payment Confirmation Strip */}
                    {isInlinePaying && (
                      <div className="mt-4 pt-4 border-t border-[#EFEAE2] bg-[#FAF8F5] -mx-5 sm:-mx-6 px-5 sm:px-6 -mb-5 sm:-mb-6 pb-5 rounded-b-xl">
                        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-md">
                            <div>
                              <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                                {item.variableAmount
                                  ? 'Valor exacto de la factura (COP)'
                                  : 'Monto pagado (COP)'}
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder={
                                  item.variableAmount
                                    ? 'Ingresa valor este mes'
                                    : '0'
                                }
                                value={payAmountDisplay}
                                onChange={(e) =>
                                  setPayAmountDisplay(
                                    formatCOPDigits(e.target.value),
                                  )
                                }
                                className="w-full h-9 px-3 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                                Fecha de pago
                              </label>
                              <input
                                type="date"
                                value={payDate}
                                onChange={(e) => setPayDate(e.target.value)}
                                className="w-full h-9 px-3 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex flex-col gap-1.5">
                              <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={recordInTransactions}
                                  onChange={(e) =>
                                    setRecordInTransactions(e.target.checked)
                                  }
                                  className="h-4 w-4 accent-[#1B4D3E] cursor-pointer"
                                />
                                <span>
                                  Reflejar gasto en Movimientos
                                  {item.accountName
                                    ? ` (${item.accountName})`
                                    : ''}
                                </span>
                              </label>

                              {item.variableAmount && (
                                <label className="inline-flex items-center gap-2 text-xs text-[#6B645C] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={updateEstimate}
                                    onChange={(e) =>
                                      setUpdateEstimate(e.target.checked)
                                    }
                                    className="h-4 w-4 accent-[#1B4D3E] cursor-pointer"
                                  />
                                  <span>
                                    Actualizar estimado de referencia con este valor
                                  </span>
                                </label>
                              )}
                            </div>

                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={payBusy}
                                onClick={() => setPayingId(null)}
                                className="h-9 px-3 inline-flex items-center gap-1 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] rounded-lg cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Cancelar</span>
                              </button>
                              <button
                                type="button"
                                disabled={
                                  payBusy ||
                                  parseCOPInput(payAmountDisplay) <= 0 ||
                                  !payDate
                                }
                                onClick={() => {
                                  void handleConfirmInlinePay(item);
                                }}
                                className="h-9 px-4 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {payBusy ? 'Registrando...' : 'Confirmar pago'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Category Distribution Breakdown */}
      {!loading && categoryBreakdown.length > 0 && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-[#E5DFD5]">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                Distribución mensual por categoría
                {sectionFilter === 'work'
                  ? ' · Trabajo'
                  : sectionFilter === 'personal'
                    ? ' · Personal'
                    : ''}
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Equivalente mensual de tus {metrics.activeCount} gastos recurrentes{' '}
                {sectionFilter === 'work'
                  ? 'de trabajo activos'
                  : sectionFilter === 'personal'
                    ? 'personales activos'
                    : 'activos'}
              </p>
            </div>
            <p className="num-tabular text-sm font-semibold text-[#1C1917]">
              {formatCOP(metrics.monthlyEquivalentTotal)} / mes
            </p>
          </div>

          <div className="mt-4 space-y-3.5">
            {categoryBreakdown.map((row) => (
              <div key={row.categoryId || row.name} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.swatchHex }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[#1C1917] truncate">
                      {row.name}
                    </span>
                    <span className="text-[#8C847A] num-tabular">
                      ({row.count})
                    </span>
                  </div>
                  <div className="flex items-baseline gap-3 shrink-0 num-tabular">
                    <span className="font-medium text-[#1C1917]">
                      {formatCOP(row.monthlyCOP)}
                    </span>
                    <span className="text-[#8C847A] w-9 text-right">
                      {row.sharePct}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full bg-[#F3EFE8] rounded-sm overflow-hidden">
                  <div
                    className="h-full rounded-sm transition-all duration-200"
                    style={{
                      width: `${Math.max(2, row.sharePct)}%`,
                      backgroundColor: row.swatchHex,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
