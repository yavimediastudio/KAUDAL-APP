import {
  Calendar,
  CheckCircle2,
  Link2,
  Pencil,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  SCHEMA_LIMITS,
  type FinancialAccount,
  type SavingsGoal,
} from '../types/finance';
import {
  formatCOP,
  formatFullDate,
  resolveAccountLiveValuation,
} from '../utils/format';
import { ProgressRingChart } from './charts/ProgressRingChart';

type GoalStatusFilter = 'active' | 'completed' | 'all';

interface GoalsViewProps {
  goals: SavingsGoal[];
  accounts: FinancialAccount[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  loading: boolean;
  onOpenNewGoal: () => void;
  onEditGoal: (goal: SavingsGoal) => void;
  onOpenContribution: (goal: SavingsGoal) => void;
  onCompleteGoal: (goal: SavingsGoal, currentSavedCOP: number) => void;
  onRequestDeleteGoal: (goal: SavingsGoal) => void;
}

interface EvaluatedGoal {
  goal: SavingsGoal;
  linkedAccount: FinancialAccount | null;
  isLiveLinked: boolean;
  savedCOP: number;
  remainingCOP: number;
  pct: number;
  estimatedMonths: number | null;
  monthsUntilTarget: number | null;
  requiredMonthlyCOP: number | null;
}

function computeMonthsUntilDate(targetDate: string): number | null {
  if (!SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) return null;
  const [y, m, d] = targetDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.ceil(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays <= 0) return 0;
  return Math.max(1, Math.ceil(diffDays / 30.4375));
}

export function GoalsView({
  goals,
  accounts,
  usdToCopRate,
  binancePrices,
  loading,
  onOpenNewGoal,
  onEditGoal,
  onOpenContribution,
  onCompleteGoal,
  onRequestDeleteGoal,
}: GoalsViewProps) {
  const [filter, setFilter] = useState<GoalStatusFilter>('active');

  const accountMap = useMemo(() => {
    const map = new Map<string, FinancialAccount>();
    for (const acc of accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [accounts]);

  const evaluatedGoals = useMemo<EvaluatedGoal[]>(() => {
    return goals.map((goal) => {
      const linkedAccount = goal.linkedAccountId
        ? (accountMap.get(goal.linkedAccountId) ?? null)
        : null;
      const isLiveLinked = goal.status === 'active' && Boolean(linkedAccount);

      const savedCOP = isLiveLinked && linkedAccount
        ? resolveAccountLiveValuation(linkedAccount, usdToCopRate, binancePrices)
            .valueCOP
        : goal.currentAmount;

      const remainingCOP = Math.max(0, goal.targetAmount - savedCOP);
      const pct =
        goal.targetAmount > 0
          ? Math.round((savedCOP / goal.targetAmount) * 100)
          : 0;

      const estimatedMonths =
        goal.status === 'active' &&
        remainingCOP > 0 &&
        goal.monthlyContribution > 0
          ? Math.ceil(remainingCOP / goal.monthlyContribution)
          : null;

      const monthsUntilTarget =
        goal.status === 'active' && goal.targetDate
          ? computeMonthsUntilDate(goal.targetDate)
          : null;

      const requiredMonthlyCOP =
        goal.status === 'active' &&
        remainingCOP > 0 &&
        monthsUntilTarget !== null &&
        monthsUntilTarget > 0
          ? Math.ceil(remainingCOP / monthsUntilTarget)
          : null;

      return {
        goal,
        linkedAccount,
        isLiveLinked,
        savedCOP,
        remainingCOP,
        pct,
        estimatedMonths,
        monthsUntilTarget,
        requiredMonthlyCOP,
      };
    });
  }, [goals, accountMap, usdToCopRate, binancePrices]);

  const activeGoals = useMemo(
    () => evaluatedGoals.filter((item) => item.goal.status === 'active'),
    [evaluatedGoals],
  );
  const completedGoals = useMemo(
    () => evaluatedGoals.filter((item) => item.goal.status === 'completed'),
    [evaluatedGoals],
  );

  const summary = useMemo(() => {
    let activeSaved = 0;
    let activeTarget = 0;
    let activeRemaining = 0;
    let plannedMonthly = 0;

    for (const item of activeGoals) {
      activeSaved += item.savedCOP;
      activeTarget += item.goal.targetAmount;
      activeRemaining += item.remainingCOP;
      plannedMonthly += item.goal.monthlyContribution;
    }

    const globalPct =
      activeTarget > 0
        ? Math.min(100, Math.round((activeSaved / activeTarget) * 100))
        : 0;

    return {
      activeSaved,
      activeTarget,
      activeRemaining,
      plannedMonthly,
      globalPct,
    };
  }, [activeGoals]);

  const filteredGoals = useMemo(() => {
    if (filter === 'active') return activeGoals;
    if (filter === 'completed') return completedGoals;
    return evaluatedGoals;
  }, [filter, activeGoals, completedGoals, evaluatedGoals]);

  return (
    <div className="space-y-8">
      {/* Page Title & Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Objetivos con seguimiento manual o saldo en vivo · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Metas de ahorro
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenNewGoal}
          className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nueva meta</span>
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      {loading ? (
        <div className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EFEAE1]">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="p-6 space-y-3 animate-pulse">
              <div className="h-3.5 w-28 bg-[#EFECE6] rounded" />
              <div className="h-7 w-36 bg-[#EFECE6] rounded" />
              <div className="h-3 w-24 bg-[#F5F2EC] rounded" />
            </div>
          ))}
        </div>
      ) : (
        <section
          aria-label="Resumen de metas de ahorro"
          className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]"
        >
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Ahorrado en metas activas
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#166534] mt-2">
              {formatCOP(summary.activeSaved)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {activeGoals.length}{' '}
              {activeGoals.length === 1 ? 'meta activa' : 'metas activas'}
              {completedGoals.length > 0
                ? ` · ${completedGoals.length} ${completedGoals.length === 1 ? 'lograda' : 'logradas'}`
                : ''}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Objetivo total activo
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {formatCOP(summary.activeTarget)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {activeGoals.length > 0
                ? `${summary.globalPct}% completado en conjunto`
                : 'Sin metas activas'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Faltante por ahorrar
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {formatCOP(summary.activeRemaining)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              {summary.activeRemaining === 0 && activeGoals.length > 0
                ? 'Objetivos activos cubiertos'
                : 'Saldo restante hacia tus metas'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Aporte mensual planeado
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {formatCOP(summary.plannedMonthly)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {summary.plannedMonthly > 0 && summary.activeRemaining > 0
                ? `~${Math.ceil(summary.activeRemaining / summary.plannedMonthly)} meses al ritmo actual`
                : 'Define un aporte mensual por meta'}
            </p>
          </div>
        </section>
      )}

      {/* Visual Progress Panel */}
      {!loading && activeGoals.length > 0 && (
        <section
          aria-label="Avance visual de metas de ahorro"
          className="surface-card rounded-xl p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-4 flex items-center gap-5 lg:border-r lg:border-[#EFEAE1] lg:pr-6">
              <ProgressRingChart
                percentage={summary.globalPct}
                size={120}
                strokeWidth={11}
                accentColor="#1B4D3E"
                label="logrado"
                ariaLabel={`Avance combinado de metas activas: ${summary.globalPct}%`}
              />
              <div className="space-y-1.5 min-w-0">
                <h2 className="font-editorial text-lg font-medium text-[#1C1917] leading-snug">
                  Avance combinado
                </h2>
                <p className="text-xs text-[#6B645C]">
                  Acumulado:{' '}
                  <span className="num-tabular font-semibold text-[#166534]">
                    {formatCOP(summary.activeSaved)}
                  </span>
                </p>
                <p className="text-xs text-[#6B645C]">
                  Faltante:{' '}
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {formatCOP(summary.activeRemaining)}
                  </span>
                </p>
                <p className="text-[11px] text-[#8C847A] pt-1">
                  Haz clic en cualquier meta para registrar un aporte.
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Progreso de metas activas
                </p>
                <span className="text-[11px] text-[#8C847A] num-tabular">
                  {activeGoals.length}{' '}
                  {activeGoals.length === 1 ? 'activa' : 'activas'}
                </span>
              </div>

              <div className="space-y-2.5">
                {activeGoals.slice(0, 5).map((item) => {
                  const barColor =
                    item.pct >= 100 ? '#166534' : item.goal.colorHex;
                  return (
                    <button
                      key={item.goal.id}
                      type="button"
                      onClick={() => onOpenContribution(item.goal)}
                      className="w-full text-left group p-2.5 -mx-2.5 rounded-lg hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                        <span className="inline-flex items-center gap-2 font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                          <span
                            className="w-2 h-2 rounded-[2px] shrink-0"
                            style={{ backgroundColor: item.goal.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.goal.name}</span>
                        </span>
                        <span className="num-tabular shrink-0 text-[#1C1917] font-medium">
                          {formatCOP(item.savedCOP)}{' '}
                          <span className="text-[#8C847A] font-normal">
                            / {formatCOP(item.goal.targetAmount)} ({item.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(item.pct, item.savedCOP > 0 ? 2 : 0))}%`,
                            backgroundColor: barColor,
                          }}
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

      {/* Goals List or Empty State */}
      {!loading && goals.length === 0 ? (
        <section className="surface-card rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            Aún no has creado metas de ahorro
          </h2>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto leading-relaxed mb-6">
            Define metas claras como tu fondo de emergencia, un viaje o la cuota inicial. Puedes registrar aportes manuales o vincular cada meta a una Cajita Nu o cuenta de ahorros.
          </p>
          <button
            type="button"
            onClick={onOpenNewGoal}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Crear primera meta</span>
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg">
              {(
                [
                  { id: 'active', label: `Activas (${activeGoals.length})` },
                  {
                    id: 'completed',
                    label: `Logradas (${completedGoals.length})`,
                  },
                  { id: 'all', label: `Todas (${evaluatedGoals.length})` },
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
            ) : filteredGoals.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-[#6B645C]">
                  {filter === 'active'
                    ? 'No tienes metas activas en este momento.'
                    : 'Aún no hay metas marcadas como logradas.'}
                </p>
              </div>
            ) : (
              filteredGoals.map((item) => {
                const isCompleted = item.goal.status === 'completed';
                const reachedTarget = !isCompleted && item.pct >= 100;
                const barColor =
                  isCompleted || reachedTarget ? '#166534' : item.goal.colorHex;

                return (
                  <article key={item.goal.id} className="p-6">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-[3px] shrink-0"
                            style={{ backgroundColor: item.goal.colorHex }}
                            aria-hidden="true"
                          />
                          <h2 className="font-editorial text-xl font-medium text-[#1C1917] leading-snug truncate">
                            {item.goal.name}
                          </h2>
                        </div>

                        <p className="text-xs text-[#6B645C] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isCompleted || reachedTarget
                                ? 'text-[#166534]'
                                : 'text-[#1B4D3E]'
                            }`}
                          >
                            {isCompleted || reachedTarget ? (
                              <CheckCircle2
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            ) : (
                              <Target
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {isCompleted
                                ? 'Meta lograda'
                                : reachedTarget
                                  ? 'Objetivo alcanzado'
                                  : 'En progreso'}
                            </span>
                          </span>

                          <span aria-hidden="true">·</span>

                          {item.isLiveLinked && item.linkedAccount ? (
                            <span className="inline-flex items-center gap-1 text-[#1C1917]">
                              <Link2
                                className="w-3.5 h-3.5 text-[#1B4D3E]"
                                aria-hidden="true"
                              />
                              <span>
                                Vinculada a {item.linkedAccount.name} (saldo en vivo)
                              </span>
                            </span>
                          ) : item.goal.linkedAccountName && isCompleted ? (
                            <span>Cuenta: {item.goal.linkedAccountName}</span>
                          ) : (
                            <span>Seguimiento manual</span>
                          )}

                          {item.goal.targetDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 num-tabular">
                                <Calendar
                                  className="w-3.5 h-3.5 text-[#8C847A]"
                                  aria-hidden="true"
                                />
                                <span>
                                  Fecha: {formatFullDate(item.goal.targetDate)}
                                </span>
                              </span>
                            </>
                          )}
                        </p>

                        {/* Smart Pace Projection Line */}
                        {!isCompleted && item.remainingCOP > 0 && (
                          <p className="text-xs text-[#8C847A] mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 num-tabular">
                            {item.estimatedMonths !== null && (
                              <span>
                                Aporte planeado:{' '}
                                <span className="text-[#1C1917] font-medium">
                                  {formatCOP(item.goal.monthlyContribution)}/mes
                                </span>{' '}
                                (~{item.estimatedMonths}{' '}
                                {item.estimatedMonths === 1 ? 'mes' : 'meses'})
                              </span>
                            )}
                            {item.estimatedMonths !== null &&
                              item.requiredMonthlyCOP !== null && (
                                <span aria-hidden="true">·</span>
                              )}
                            {item.requiredMonthlyCOP !== null && (
                              <span>
                                Para llegar a la fecha requiere{' '}
                                <span className="text-[#1C1917] font-medium">
                                  {formatCOP(item.requiredMonthlyCOP)}/mes
                                </span>
                              </span>
                            )}
                            {item.monthsUntilTarget === 0 && (
                              <span className="text-[#B45309] font-medium">
                                Fecha objetivo cumplida o vencida
                              </span>
                            )}
                          </p>
                        )}

                        {item.goal.notes && (
                          <p className="text-xs text-[#8C847A] mt-2 leading-relaxed max-w-2xl">
                            {item.goal.notes}
                          </p>
                        )}
                      </div>

                      {/* Aligned COP Figures */}
                      <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 lg:text-right pt-1">
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Acumulado</p>
                          <p className="num-tabular text-sm sm:text-base font-semibold text-[#166534] mt-0.5 whitespace-nowrap">
                            {formatCOP(item.savedCOP)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Faltante</p>
                          <p className="num-tabular text-sm sm:text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                            {formatCOP(item.remainingCOP)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Objetivo</p>
                          <p className="num-tabular text-sm sm:text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                            {formatCOP(item.goal.targetAmount)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs text-[#6B645C] mb-1.5">
                        <span>Avance de la meta</span>
                        <span
                          className={`num-tabular font-medium ${
                            isCompleted || reachedTarget
                              ? 'text-[#166534]'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {item.pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.min(100, Math.max(item.pct, item.savedCOP > 0 ? 2 : 0))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      {!isCompleted ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenContribution(item.goal)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {item.isLiveLinked
                                ? 'Trasladar ahorro'
                                : 'Aportar'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onCompleteGoal(item.goal, item.savedCOP)
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                              reachedTarget
                                ? 'text-[#166534] bg-[#F2F8F4] border-[#166534]/30 hover:bg-[#E7F3EB]'
                                : 'text-[#6B645C] bg-white border-[#E5DFD5] hover:text-[#1C1917] hover:bg-[#FAF8F5]'
                            }`}
                          >
                            <CheckCircle2
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            <span>Marcar lograda</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#8C847A]">
                          Meta archivada como cumplida
                        </span>
                      )}

                      <div className="inline-flex items-center gap-1">
                        {!isCompleted && (
                          <button
                            type="button"
                            onClick={() => onEditGoal(item.goal)}
                            aria-label={`Editar meta ${item.goal.name}`}
                            className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Pencil
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            <span>Editar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRequestDeleteGoal(item.goal)}
                          aria-label={`Eliminar meta ${item.goal.name}`}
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
    </div>
  );
}
