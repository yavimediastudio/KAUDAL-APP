import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORY_COLOR_MAP,
  type Category,
  type CategoryBudget,
  type FlowType,
  type Transaction,
} from '../types/finance';
import { formatCOP, formatMonthLabel } from '../utils/format';
import { MonthNavigator } from './MonthNavigator';
import { ProgressRingChart } from './charts/ProgressRingChart';

type BudgetStatusFilter = 'all' | 'alerts' | 'exceeded' | 'healthy';
type BudgetHealthState = 'healthy' | 'warning' | 'exceeded';

interface BudgetsViewProps {
  selectedMonthKey: string;
  onChangeMonthKey: (nextMonthKey: string) => void;
  budgets: CategoryBudget[];
  categories: Category[];
  transactions: Transaction[];
  loading: boolean;
  onOpenNewBudget: (defaultCategoryId?: string) => void;
  onEditBudget: (budget: CategoryBudget) => void;
  onRequestDeleteBudget: (budget: CategoryBudget) => void;
  onInspectCategoryExpenses: (categoryId: string, type: FlowType) => void;
}

interface EvaluatedBudget {
  budget: CategoryBudget;
  displayName: string;
  colorHex: string;
  spent: number;
  txCount: number;
  remaining: number;
  overBy: number;
  pct: number;
  health: BudgetHealthState;
}

export function BudgetsView({
  selectedMonthKey,
  onChangeMonthKey,
  budgets,
  categories,
  transactions,
  loading,
  onOpenNewBudget,
  onEditBudget,
  onRequestDeleteBudget,
  onInspectCategoryExpenses,
}: BudgetsViewProps) {
  const [filter, setFilter] = useState<BudgetStatusFilter>('all');

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  // Aggregate expense spending per category for the selected month
  const monthlySpendByCategory = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.monthKey !== selectedMonthKey) continue;
      const existing = map.get(tx.categoryId);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        map.set(tx.categoryId, { amount: tx.amount, count: 1 });
      }
    }
    return map;
  }, [transactions, selectedMonthKey]);

  const evaluatedBudgets = useMemo<EvaluatedBudget[]>(() => {
    return budgets
      .map((budget) => {
        const liveCategory = categoryMap.get(budget.categoryId);
        const stats = monthlySpendByCategory.get(budget.categoryId);
        const spent = stats?.amount ?? 0;
        const txCount = stats?.count ?? 0;
        const pct =
          budget.monthlyLimit > 0
            ? Math.round((spent / budget.monthlyLimit) * 100)
            : 0;
        const remaining = Math.max(0, budget.monthlyLimit - spent);
        const overBy = Math.max(0, spent - budget.monthlyLimit);
        const health: BudgetHealthState =
          spent > budget.monthlyLimit
            ? 'exceeded'
            : pct >= budget.alertThresholdPct
              ? 'warning'
              : 'healthy';

        return {
          budget,
          displayName: liveCategory?.name ?? budget.categoryName,
          colorHex: liveCategory
            ? (CATEGORY_COLOR_MAP[liveCategory.colorToken]?.swatchHex ??
              '#7A7167')
            : '#7A7167',
          spent,
          txCount,
          remaining,
          overBy,
          pct,
          health,
        };
      })
      .sort((a, b) => b.pct - a.pct || b.spent - a.spent);
  }, [budgets, categoryMap, monthlySpendByCategory]);

  const summary = useMemo(() => {
    let totalLimit = 0;
    let totalSpent = 0;
    let warningCount = 0;
    let exceededCount = 0;
    let healthyCount = 0;

    for (const item of evaluatedBudgets) {
      totalLimit += item.budget.monthlyLimit;
      totalSpent += item.spent;
      if (item.health === 'exceeded') exceededCount += 1;
      else if (item.health === 'warning') warningCount += 1;
      else healthyCount += 1;
    }

    const totalRemaining = totalLimit - totalSpent;
    const globalPct =
      totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

    return {
      totalLimit,
      totalSpent,
      totalRemaining,
      globalPct,
      warningCount,
      exceededCount,
      healthyCount,
      alertTotal: warningCount + exceededCount,
    };
  }, [evaluatedBudgets]);

  const filteredBudgets = useMemo(() => {
    if (filter === 'all') return evaluatedBudgets;
    if (filter === 'alerts') {
      return evaluatedBudgets.filter((b) => b.health !== 'healthy');
    }
    if (filter === 'exceeded') {
      return evaluatedBudgets.filter((b) => b.health === 'exceeded');
    }
    return evaluatedBudgets.filter((b) => b.health === 'healthy');
  }, [evaluatedBudgets, filter]);

  // Expense categories without a budget yet (sorted by current month spend desc)
  const unbudgetedCategories = useMemo(() => {
    const budgetedSet = new Set(budgets.map((b) => b.categoryId));
    return expenseCategories
      .filter((c) => !budgetedSet.has(c.id))
      .map((cat) => {
        const stats = monthlySpendByCategory.get(cat.id);
        return {
          category: cat,
          colorHex:
            CATEGORY_COLOR_MAP[cat.colorToken]?.swatchHex ?? '#7A7167',
          spent: stats?.amount ?? 0,
          count: stats?.count ?? 0,
        };
      })
      .sort((a, b) => b.spent - a.spent || a.category.name.localeCompare(b.category.name, 'es'));
  }, [expenseCategories, budgets, monthlySpendByCategory]);

  const alertItems = useMemo(
    () => evaluatedBudgets.filter((b) => b.health !== 'healthy'),
    [evaluatedBudgets],
  );

  const monthLabel = formatMonthLabel(selectedMonthKey);
  const canCreateMore = unbudgetedCategories.length > 0;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Control mensual por categoría · {monthLabel} · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Presupuestos mensuales
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start xl:self-auto">
          <MonthNavigator
            monthKey={selectedMonthKey}
            onChangeMonth={onChangeMonthKey}
          />
          <button
            type="button"
            onClick={() => onOpenNewBudget()}
            disabled={!canCreateMore && !loading}
            className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Nuevo presupuesto</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {loading ? (
        <div className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EFEAE1]">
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
          aria-label="Resumen de presupuestos del mes"
          className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]"
        >
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Presupuestado del mes
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {formatCOP(summary.totalLimit)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {budgets.length}{' '}
              {budgets.length === 1
                ? 'categoría presupuestada'
                : 'categorías presupuestadas'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Ejecutado en {monthLabel.toLowerCase()}
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                summary.globalPct > 100
                  ? 'text-[#B91C1C]'
                  : summary.globalPct >= 80
                    ? 'text-[#B45309]'
                    : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(summary.totalSpent)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {budgets.length > 0
                ? `${summary.globalPct}% del tope combinado`
                : 'Sin topes configurados'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              {summary.totalRemaining >= 0
                ? 'Margen disponible'
                : 'Excedido del tope'}
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                summary.totalRemaining < 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#166534]'
              }`}
            >
              {formatCOP(Math.abs(summary.totalRemaining))}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              {summary.totalRemaining < 0
                ? 'Por encima de los topes fijados'
                : 'Disponible antes de alcanzar el límite'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Estado de alertas
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                summary.exceededCount > 0
                  ? 'text-[#B91C1C]'
                  : summary.warningCount > 0
                    ? 'text-[#B45309]'
                    : 'text-[#166534]'
              }`}
            >
              {budgets.length === 0
                ? '—'
                : summary.alertTotal === 0
                  ? 'Todo en control'
                  : `${summary.alertTotal} ${summary.alertTotal === 1 ? 'alerta' : 'alertas'}`}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {budgets.length === 0
                ? 'Define tu primer tope'
                : `${summary.exceededCount} exced. · ${summary.warningCount} cerca · ${summary.healthyCount} ok`}
            </p>
          </div>
        </section>
      )}

      {/* Active Alerts Notice (hairline bordered, no thick left bar) */}
      {!loading && alertItems.length > 0 && (
        <section
          aria-label="Alertas activas de presupuesto"
          className="rounded-xl border border-[#E6C9A8] bg-[#FDF8F2] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                summary.exceededCount > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#B45309]'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#1C1917]">
                {summary.exceededCount > 0
                  ? `${summary.exceededCount} ${summary.exceededCount === 1 ? 'categoría superó' : 'categorías superaron'} su presupuesto mensual`
                  : `${summary.warningCount} ${summary.warningCount === 1 ? 'categoría está cerca' : 'categorías están cerca'} de su tope mensual`}
              </p>
              <p className="text-xs text-[#6B645C] mt-0.5 truncate">
                {alertItems
                  .slice(0, 4)
                  .map((item) => `${item.displayName} (${item.pct}%)`)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFilter('alerts')}
            className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap self-start sm:self-center shrink-0"
          >
            Filtrar alertas
          </button>
        </section>
      )}

      {/* Visual Execution Overview */}
      {!loading && budgets.length > 0 && (
        <section
          aria-label="Avance visual de presupuestos"
          className="surface-card rounded-xl p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-4 flex items-center gap-5 lg:border-r lg:border-[#EFEAE1] lg:pr-6">
              <ProgressRingChart
                percentage={Math.min(100, summary.globalPct)}
                size={120}
                strokeWidth={11}
                accentColor={
                  summary.globalPct > 100
                    ? '#B91C1C'
                    : summary.globalPct >= 80
                      ? '#B45309'
                      : '#1B4D3E'
                }
                label="consumido"
                ariaLabel={`Ejecución global del presupuesto: ${summary.globalPct}%`}
              />
              <div className="space-y-1.5 min-w-0">
                <h2 className="font-editorial text-lg font-medium text-[#1C1917] leading-snug">
                  Ritmo de {monthLabel}
                </h2>
                <p className="text-xs text-[#6B645C]">
                  Gastado:{' '}
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {formatCOP(summary.totalSpent)}
                  </span>
                </p>
                <p className="text-xs text-[#6B645C]">
                  Tope:{' '}
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {formatCOP(summary.totalLimit)}
                  </span>
                </p>
                <p className="text-[11px] text-[#8C847A] pt-1">
                  {summary.totalRemaining >= 0
                    ? `Quedan ${formatCOP(summary.totalRemaining)} disponibles`
                    : `Excedido en ${formatCOP(Math.abs(summary.totalRemaining))}`}
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Mayor consumo porcentual del mes (haz clic para ver gastos)
                </p>
                <span className="text-[11px] text-[#8C847A] num-tabular">
                  Top {Math.min(5, evaluatedBudgets.length)}
                </span>
              </div>

              <div className="space-y-2.5">
                {evaluatedBudgets.slice(0, 5).map((item) => {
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
                      onClick={() =>
                        onInspectCategoryExpenses(
                          item.budget.categoryId,
                          'expense',
                        )
                      }
                      className="w-full text-left group p-2.5 -mx-2.5 rounded-lg hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                        <span className="inline-flex items-center gap-2 font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                          <span
                            className="w-2 h-2 rounded-[2px] shrink-0"
                            style={{ backgroundColor: item.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.displayName}</span>
                        </span>
                        <span className="num-tabular shrink-0 text-[#1C1917] font-medium">
                          {formatCOP(item.spent)}{' '}
                          <span className="text-[#8C847A] font-normal">
                            / {formatCOP(item.budget.monthlyLimit)} ({item.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="relative h-2 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(item.pct, item.spent > 0 ? 2 : 0))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-px bg-[#1C1917]/35"
                          style={{ left: `${item.budget.alertThresholdPct}%` }}
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Budget List or Empty State */}
      {!loading && budgets.length === 0 ? (
        <section className="surface-card rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            Aún no has fijado presupuestos mensuales
          </h2>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto leading-relaxed mb-6">
            Asigna un tope mensual en pesos a tus categorías de gasto (como Mercado, Restaurantes o Transporte) y recibe alertas claras antes de pasarte.
          </p>
          <button
            type="button"
            onClick={() => onOpenNewBudget()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Crear primer presupuesto</span>
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg">
              {(
                [
                  { id: 'all', label: `Todos (${evaluatedBudgets.length})` },
                  { id: 'alerts', label: `En alerta (${summary.alertTotal})` },
                  {
                    id: 'exceeded',
                    label: `Excedidos (${summary.exceededCount})`,
                  },
                  {
                    id: 'healthy',
                    label: `En control (${summary.healthyCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-card rounded-xl divide-y divide-[#EFEAE1]">
            {loading ? (
              <div className="p-6 space-y-6 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-3">
                    <div className="flex justify-between">
                      <div className="h-5 w-44 bg-[#EFECE6] rounded" />
                      <div className="h-5 w-28 bg-[#EFECE6] rounded" />
                    </div>
                    <div className="h-2 w-full bg-[#F5F2EC] rounded" />
                  </div>
                ))}
              </div>
            ) : filteredBudgets.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-[#6B645C]">
                  No hay presupuestos en este filtro para {monthLabel.toLowerCase()}.
                </p>
              </div>
            ) : (
              filteredBudgets.map((item) => {
                const barColor =
                  item.health === 'exceeded'
                    ? '#B91C1C'
                    : item.health === 'warning'
                      ? '#B45309'
                      : '#1B4D3E';
                const statusText =
                  item.health === 'exceeded'
                    ? `Excedido en ${formatCOP(item.overBy)}`
                    : item.health === 'warning'
                      ? 'Cerca del límite'
                      : 'En control';
                const statusColorClass =
                  item.health === 'exceeded'
                    ? 'text-[#B91C1C]'
                    : item.health === 'warning'
                      ? 'text-[#B45309]'
                      : 'text-[#166534]';

                return (
                  <article key={item.budget.id} className="p-6">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-[3px] shrink-0"
                            style={{ backgroundColor: item.colorHex }}
                            aria-hidden="true"
                          />
                          <h2 className="font-editorial text-xl font-medium text-[#1C1917] leading-snug truncate">
                            {item.displayName}
                          </h2>
                        </div>

                        <p className="text-xs text-[#6B645C] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${statusColorClass}`}
                          >
                            {item.health === 'healthy' ? (
                              <CheckCircle2
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                            <span>{statusText}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="num-tabular">
                            {item.txCount}{' '}
                            {item.txCount === 1 ? 'gasto' : 'gastos'} en{' '}
                            {monthLabel.toLowerCase()}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="num-tabular">
                            Alerta al {item.budget.alertThresholdPct}%
                          </span>
                        </p>

                        {item.budget.notes && (
                          <p className="text-xs text-[#8C847A] mt-2 leading-relaxed max-w-2xl">
                            {item.budget.notes}
                          </p>
                        )}
                      </div>

                      {/* Aligned COP Figures */}
                      <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 lg:text-right pt-1">
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Gastado</p>
                          <p
                            className={`num-tabular text-sm sm:text-base font-semibold mt-0.5 whitespace-nowrap ${
                              item.health === 'exceeded'
                                ? 'text-[#B91C1C]'
                                : 'text-[#1C1917]'
                            }`}
                          >
                            {formatCOP(item.spent)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">
                            {item.overBy > 0 ? 'Excedente' : 'Disponible'}
                          </p>
                          <p
                            className={`num-tabular text-sm sm:text-base font-medium mt-0.5 whitespace-nowrap ${
                              item.overBy > 0
                                ? 'text-[#B91C1C]'
                                : 'text-[#166534]'
                            }`}
                          >
                            {item.overBy > 0
                              ? formatCOP(item.overBy)
                              : formatCOP(item.remaining)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">
                            Tope mensual
                          </p>
                          <p className="num-tabular text-sm sm:text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                            {formatCOP(item.budget.monthlyLimit)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Progress bar with threshold tick marker */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs text-[#6B645C] mb-1.5">
                        <span>Consumo mensual</span>
                        <span
                          className={`num-tabular font-medium ${statusColorClass}`}
                        >
                          {item.pct}%
                        </span>
                      </div>
                      <div className="relative h-2 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.min(100, Math.max(item.pct, item.spent > 0 ? 2 : 0))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                        <div
                          title={`Umbral de alerta: ${item.budget.alertThresholdPct}%`}
                          className="absolute top-0 bottom-0 w-0.5 bg-[#1C1917]/30"
                          style={{ left: `${item.budget.alertThresholdPct}%` }}
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onInspectCategoryExpenses(
                            item.budget.categoryId,
                            'expense',
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1B4D3E] hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Ver gastos de esta categoría</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditBudget(item.budget)}
                          aria-label={`Editar presupuesto de ${item.displayName}`}
                          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteBudget(item.budget)}
                          aria-label={`Eliminar presupuesto de ${item.displayName}`}
                          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Unbudgeted Categories Quick Setup */}
      {!loading && unbudgetedCategories.length > 0 && (
        <section
          aria-label="Categorías de gasto sin presupuesto"
          className="surface-card rounded-xl overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[#EFEAE1] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                Categorías sin tope asignado
              </h2>
              <p className="text-xs text-[#6B645C]">
                Gastos registrados en {monthLabel.toLowerCase()} que aún no tienen límite mensual
              </p>
            </div>
            <span className="text-xs text-[#8C847A] num-tabular">
              {unbudgetedCategories.length} disponibles
            </span>
          </div>

          <div className="divide-y divide-[#F0ECE4]">
            {unbudgetedCategories.map((entry) => (
              <div
                key={entry.category.id}
                className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8F5] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    style={{ backgroundColor: entry.colorHex }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1C1917] truncate">
                      {entry.category.name}
                    </p>
                    <p className="text-xs text-[#8C847A] num-tabular">
                      {entry.spent > 0
                        ? `${formatCOP(entry.spent)} en ${entry.count} ${entry.count === 1 ? 'gasto' : 'gastos'} este mes`
                        : 'Sin gastos este mes'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenNewBudget(entry.category.id)}
                  className="px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Fijar tope
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
