import {
  ChevronDown,
  ChevronUp,
  Flame,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { subscribeToDebtPayments } from '../services/financeService';
import type {
  Debt,
  DebtPayment,
  FinancialAccount,
  Receivable,
} from '../types/finance';
import {
  formatCOP,
  formatFullDate,
  formatShortDate,
  getTodayDateKey,
} from '../utils/format';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import { DebtPayoffSimulator } from './DebtPayoffSimulator';
import { PeriodNavigator } from './PeriodNavigator';
import { ReceivablesPanel } from './ReceivablesPanel';
import { ProgressRingChart } from './charts/ProgressRingChart';

type DebtFilter = 'active' | 'paid' | 'all';
type DebtsWorkspaceTab = 'debts' | 'receivables' | 'simulator';

interface DebtsViewProps {
  userId: string;
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  debts: Debt[];
  accounts: FinancialAccount[];
  receivables: Receivable[];
  usdToCopRate: number;
  loading: boolean;
  receivablesLoading: boolean;
  onOpenNewDebt: () => void;
  onEditDebt: (debt: Debt) => void;
  onRequestDeleteDebt: (debt: Debt) => void;
  onOpenPaymentModal: (debt: Debt) => void;
  onRequestDeletePayment: (debt: Debt, payment: DebtPayment) => void;
  onOpenNewReceivable: () => void;
  onEditReceivable: (item: Receivable) => void;
  onOpenReceivableCollection: (item: Receivable) => void;
  onRequestDeleteReceivable: (item: Receivable) => void;
  onShowToast: (text: string, tone?: 'neutral' | 'error') => void;
  onStreamError: (err: Error) => void;
}

interface DebtPaymentHistoryProps {
  userId: string;
  debt: Debt;
  onRequestDeletePayment: (debt: Debt, payment: DebtPayment) => void;
  onStreamError: (err: Error) => void;
}

function DebtPaymentHistory({
  userId,
  debt,
  onRequestDeletePayment,
  onStreamError,
}: DebtPaymentHistoryProps) {
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    const unsubscribe = subscribeToDebtPayments(
      userId,
      debt.id,
      (next) => {
        setPayments(next);
        setLoaded(true);
      },
      onStreamError,
    );
    return unsubscribe;
  }, [userId, debt.id, onStreamError]);

  if (!loaded) {
    return (
      <div className="pt-4 mt-4 border-t border-[#F0ECE4] space-y-2.5 animate-pulse">
        <div className="h-3.5 w-32 bg-[#EFECE6] rounded" />
        <div className="h-8 w-full bg-[#F5F2EC] rounded" />
      </div>
    );
  }

  return (
    <div className="pt-4 mt-4 border-t border-[#F0ECE4]">
      <div className="flex items-center justify-between gap-4 mb-3">
        <p className="text-xs font-medium text-[#6B645C]">
          Historial de abonos ({payments.length})
        </p>
      </div>

      {payments.length === 0 ? (
        <p className="text-xs text-[#8C847A] py-2">
          Aún no has registrado abonos para esta deuda.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFECE6] text-[11px] font-medium text-[#8C847A]">
                <th className="py-2 pr-3 whitespace-nowrap">Fecha</th>
                <th className="py-2 px-3">Detalle</th>
                <th className="py-2 px-3 text-right whitespace-nowrap">
                  Abono (COP)
                </th>
                <th className="py-2 pl-3 text-right whitespace-nowrap">
                  Acción
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F2EC] text-xs">
              {payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-[#FAF8F5]">
                  <td className="py-2.5 pr-3 num-tabular text-[#6B645C] whitespace-nowrap align-top">
                    {formatShortDate(payment.date)}
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <p className="text-[#1C1917]">
                      {payment.notes || 'Abono registrado'}
                    </p>
                    {payment.linkedTransactionId && (
                      <p className="text-[11px] text-[#6B645C] mt-0.5">
                        Reflejado como gasto en Movimientos
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right num-tabular font-medium text-[#166534] whitespace-nowrap align-top">
                    {formatCOP(payment.amount)}
                  </td>
                  <td className="py-2.5 pl-3 text-right whitespace-nowrap align-top">
                    <button
                      type="button"
                      onClick={() => onRequestDeletePayment(debt, payment)}
                      aria-label={`Eliminar abono de ${formatCOP(payment.amount)}`}
                      className="h-7 w-7 inline-flex items-center justify-center rounded text-[#8C847A] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function DebtsView({
  userId,
  period,
  onChangePeriod,
  debts,
  accounts,
  receivables,
  usdToCopRate,
  loading,
  receivablesLoading,
  onOpenNewDebt,
  onEditDebt,
  onRequestDeleteDebt,
  onOpenPaymentModal,
  onRequestDeletePayment,
  onOpenNewReceivable,
  onEditReceivable,
  onOpenReceivableCollection,
  onRequestDeleteReceivable,
  onShowToast,
  onStreamError,
}: DebtsViewProps) {
  const [activeTab, setActiveTab] = useState<DebtsWorkspaceTab>('debts');
  const [filter, setFilter] = useState<DebtFilter>('active');
  const [expandedDebtIds, setExpandedDebtIds] = useState<Record<string, boolean>>(
    {},
  );

  const pendingReceivablesCount = useMemo(
    () => receivables.filter((r) => r.status === 'pending').length,
    [receivables],
  );

  const today = getTodayDateKey();
  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const dueInPeriod = useMemo(() => {
    let count = 0;
    let remainingTotal = 0;
    for (const d of debts) {
      if (d.status !== 'active' || !d.dueDate) continue;
      if (isDateInPeriod(d.dueDate, periodBounds)) {
        count += 1;
        remainingTotal += Math.max(0, d.totalAmount - d.paidAmount);
      }
    }
    return { count, remainingTotal };
  }, [debts, periodBounds]);

  const metrics = useMemo(() => {
    let totalCommitted = 0;
    let totalPaid = 0;
    let activeCount = 0;
    let paidCount = 0;

    for (const debt of debts) {
      totalCommitted += debt.totalAmount;
      totalPaid += debt.paidAmount;
      if (debt.status === 'active') activeCount += 1;
      else paidCount += 1;
    }

    const totalPending = Math.max(0, totalCommitted - totalPaid);
    const overallProgress =
      totalCommitted > 0 ? Math.round((totalPaid / totalCommitted) * 100) : 0;

    return {
      totalCommitted,
      totalPaid,
      totalPending,
      activeCount,
      paidCount,
      overallProgress,
    };
  }, [debts]);

  const filteredDebts = useMemo(() => {
    if (filter === 'all') return debts;
    return debts.filter((d) => d.status === filter);
  }, [debts, filter]);

  const toggleExpand = (debtId: string) => {
    setExpandedDebtIds((prev) => ({
      ...prev,
      [debtId]: !prev[debtId],
    }));
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Deudas, cuentas por cobrar y estrategia de pago · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Deudas y cobros
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start xl:self-auto">
          {activeTab === 'debts' && (
            <PeriodNavigator period={period} onChangePeriod={onChangePeriod} />
          )}
          {activeTab === 'receivables' ? (
            <button
              type="button"
              onClick={onOpenNewReceivable}
              className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nuevo cobro</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenNewDebt}
              className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nueva deuda</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Section Segmented Navigation */}
      <div className="flex flex-wrap gap-2 p-1.5 bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('debts')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'debts'
              ? 'bg-white text-[#1B4D3E] shadow-2xs'
              : 'text-[#6B645C] hover:text-[#1C1917]'
          }`}
        >
          <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Mis deudas ({metrics.activeCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('receivables')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'receivables'
              ? 'bg-white text-[#1B4D3E] shadow-2xs'
              : 'text-[#6B645C] hover:text-[#1C1917]'
          }`}
        >
          <HandCoins className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Me deben ({pendingReceivablesCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'simulator'
              ? 'bg-white text-[#1B4D3E] shadow-2xs'
              : 'text-[#6B645C] hover:text-[#1C1917]'
          }`}
        >
          <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Plan Bola de nieve / Avalancha</span>
        </button>
      </div>

      {activeTab === 'receivables' && (
        <ReceivablesPanel
          receivables={receivables}
          loading={receivablesLoading}
          onOpenNewReceivable={onOpenNewReceivable}
          onEditReceivable={onEditReceivable}
          onOpenCollectionModal={onOpenReceivableCollection}
          onRequestDeleteReceivable={onRequestDeleteReceivable}
          onShowToast={onShowToast}
        />
      )}

      {activeTab === 'simulator' && (
        <DebtPayoffSimulator
          accounts={accounts}
          debts={debts}
          usdToCopRate={usdToCopRate}
          onOpenNewDebt={onOpenNewDebt}
        />
      )}

      {activeTab === 'debts' && (
      <>
      {/* KPI Strip */}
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
          aria-label="Resumen de deudas"
          className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]"
        >
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Saldo pendiente total
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                metrics.totalPending > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#166534]'
              }`}
            >
              {formatCOP(metrics.totalPending)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              {metrics.totalPending > 0
                ? 'Por amortizar en obligaciones activas'
                : 'Al día, sin saldo pendiente'}
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">Total abonado</p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#166534] mt-2">
              {formatCOP(metrics.totalPaid)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              Sobre{' '}
              <span className="num-tabular">
                {formatCOP(metrics.totalCommitted)}
              </span>{' '}
              registrados
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Deudas activas
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {metrics.activeCount}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {metrics.paidCount}{' '}
              {metrics.paidCount === 1 ? 'saldada' : 'saldadas'} ·{' '}
              {debts.length} en total
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Avance de pago
            </p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#1C1917] mt-2">
              {debts.length > 0 ? `${metrics.overallProgress}%` : '—'}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              {debts.length > 0
                ? 'Proporción total amortizada'
                : 'Registra tu primera deuda'}
            </p>
          </div>
        </section>
      )}

      {/* Visual Payoff Progress Ring + Interactive Active Debt Bars */}
      {!loading && debts.length > 0 && (
        <section
          aria-label="Progreso visual de pago de deudas"
          className="surface-card rounded-xl p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-4 flex items-center gap-5 lg:border-r lg:border-[#EFEAE1] lg:pr-6">
              <ProgressRingChart
                percentage={metrics.overallProgress}
                size={120}
                strokeWidth={11}
                accentColor="#1B4D3E"
                label="abonado"
                ariaLabel={`Avance global de pago de deudas: ${metrics.overallProgress}%`}
              />
              <div className="space-y-1.5 min-w-0">
                <h2 className="font-editorial text-lg font-medium text-[#1C1917] leading-snug">
                  Avance de amortización
                </h2>
                <p className="text-xs text-[#6B645C]">
                  Abonado:{' '}
                  <span className="num-tabular font-semibold text-[#166534]">
                    {formatCOP(metrics.totalPaid)}
                  </span>
                </p>
                <p className="text-xs text-[#6B645C]">
                  Pendiente:{' '}
                  <span className="num-tabular font-semibold text-[#B91C1C]">
                    {formatCOP(metrics.totalPending)}
                  </span>
                </p>
                <p className="text-[11px] text-[#8C847A] pt-1">
                  {dueInPeriod.count > 0
                    ? `${dueInPeriod.count} ${dueInPeriod.count === 1 ? 'vence' : 'vencen'} en ${periodBounds.shortLabel} (${formatCOP(dueInPeriod.remainingTotal)})`
                    : `Sin vencimientos en ${periodBounds.shortLabel}`}
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Distribución por obligación (haz clic para registrar abono)
                </p>
                <span className="text-[11px] text-[#8C847A] num-tabular">
                  {metrics.activeCount}{' '}
                  {metrics.activeCount === 1 ? 'activa' : 'activas'}
                </span>
              </div>

              {debts.filter((d) => d.status === 'active').length === 0 ? (
                <p className="text-xs text-[#166534] bg-[#FAF8F5] border border-[#EFEAE1] rounded-lg px-4 py-3">
                  Todas tus deudas registradas se encuentran completamente saldadas.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {debts
                    .filter((d) => d.status === 'active')
                    .map((debt) => ({
                      debt,
                      remaining: Math.max(0, debt.totalAmount - debt.paidAmount),
                      paidPct:
                        debt.totalAmount > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (debt.paidAmount / debt.totalAmount) * 100,
                              ),
                            )
                          : 0,
                    }))
                    .sort((a, b) => b.remaining - a.remaining)
                    .slice(0, 5)
                    .map(({ debt, remaining, paidPct }) => (
                      <button
                        key={debt.id}
                        type="button"
                        onClick={() => onOpenPaymentModal(debt)}
                        className="w-full text-left group p-2.5 -mx-2.5 rounded-lg hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                      >
                        <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                          <span className="font-medium text-[#1C1917] truncate group-hover:text-[#1B4D3E] transition-colors">
                            {debt.title}
                            {debt.creditor ? (
                              <span className="font-normal text-[#8C847A]">
                                {' '}
                                · {debt.creditor}
                              </span>
                            ) : null}
                          </span>
                          <span className="num-tabular shrink-0 text-[#1C1917] font-medium">
                            {formatCOP(remaining)}{' '}
                            <span className="text-[#8C847A] font-normal">
                              ({paidPct}% pagado)
                            </span>
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#EFEAE1] rounded-full overflow-hidden flex">
                          <div
                            className="h-full bg-[#1B4D3E] rounded-l-full transition-all duration-300"
                            style={{ width: `${paidPct}%` }}
                          />
                          <div
                            className="h-full bg-[#C85A4B]/75 transition-all duration-300"
                            style={{ width: `${100 - paidPct}%` }}
                          />
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Filter Toolbar + Debt List */}
      {!loading && debts.length === 0 ? (
        <section className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            Aún no tienes deudas registradas
          </h2>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto leading-relaxed mb-6">
            Lleva el control de tarjetas, créditos o préstamos que debes, registra abonos parciales y consulta en todo momento tu saldo pendiente real.
          </p>
          <button
            type="button"
            onClick={onOpenNewDebt}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Registrar primera deuda</span>
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg">
              {(
                [
                  { id: 'active', label: `Activas (${metrics.activeCount})` },
                  { id: 'paid', label: `Saldadas (${metrics.paidCount})` },
                  { id: 'all', label: `Todas (${debts.length})` },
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

          {/* Single-elevation container for debt rows */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl divide-y divide-[#E5DFD5]">
            {loading ? (
              <div className="p-6 space-y-6 animate-pulse">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="space-y-3">
                    <div className="flex justify-between">
                      <div className="h-5 w-48 bg-[#EFECE6] rounded" />
                      <div className="h-5 w-28 bg-[#EFECE6] rounded" />
                    </div>
                    <div className="h-2 w-full bg-[#F5F2EC] rounded" />
                  </div>
                ))}
              </div>
            ) : filteredDebts.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-[#6B645C]">
                  {filter === 'active'
                    ? 'No tienes deudas activas pendientes en este momento.'
                    : 'Aún no tienes deudas marcadas como saldadas.'}
                </p>
              </div>
            ) : (
              filteredDebts.map((debt) => {
                const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
                const progressPct =
                  debt.totalAmount > 0
                    ? Math.min(
                        100,
                        Math.round((debt.paidAmount / debt.totalAmount) * 100),
                      )
                    : 0;
                const isOverdue =
                  debt.status === 'active' &&
                  Boolean(debt.dueDate) &&
                  debt.dueDate < today;
                const isExpanded = Boolean(expandedDebtIds[debt.id]);

                return (
                  <article key={debt.id} className="p-6">
                    {/* Top Row: Identity & Figures */}
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h2 className="font-editorial text-xl font-medium text-[#1C1917] leading-snug">
                          {debt.title}
                        </h2>
                        <p className="text-xs text-[#6B645C] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{debt.creditor}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Inicio{' '}
                            <span className="num-tabular">
                              {formatShortDate(debt.startDate)}
                            </span>
                          </span>
                          {debt.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  isOverdue
                                    ? 'text-[#B91C1C] font-medium'
                                    : undefined
                                }
                              >
                                {isOverdue ? 'Vencida el ' : 'Vence el '}
                                {formatFullDate(debt.dueDate)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              debt.status === 'paid'
                                ? 'text-[#166534] font-medium'
                                : 'text-[#6B645C]'
                            }
                          >
                            {debt.status === 'paid' ? 'Saldada' : 'Activa'}
                          </span>
                        </p>
                        {debt.notes && (
                          <p className="text-xs text-[#8C847A] mt-2 leading-relaxed max-w-2xl">
                            {debt.notes}
                          </p>
                        )}
                      </div>

                      {/* Aligned COP Figures */}
                      <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 lg:text-right pt-1">
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Pendiente</p>
                          <p
                            className={`num-tabular text-sm sm:text-base font-semibold mt-0.5 whitespace-nowrap ${
                              remaining > 0
                                ? 'text-[#B91C1C]'
                                : 'text-[#166534]'
                            }`}
                          >
                            {formatCOP(remaining)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Abonado</p>
                          <p className="num-tabular text-sm sm:text-base font-medium text-[#166534] mt-0.5 whitespace-nowrap">
                            {formatCOP(debt.paidAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#8C847A]">Original</p>
                          <p className="num-tabular text-sm sm:text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                            {formatCOP(debt.totalAmount)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Amortization Progress Bar */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs text-[#6B645C] mb-1.5">
                        <span>Progreso de amortización</span>
                        <span className="num-tabular font-medium text-[#1C1917]">
                          {progressPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#F3EFE8] rounded-sm overflow-hidden">
                        <div
                          className="h-full rounded-sm transition-all duration-200"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor:
                              debt.status === 'paid' ? '#166534' : '#1B4D3E',
                          }}
                        />
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {debt.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onOpenPaymentModal(debt)}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Registrar abono
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleExpand(debt.id)}
                          aria-expanded={isExpanded}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span>
                            {isExpanded
                              ? 'Ocultar abonos'
                              : 'Ver historial de abonos'}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditDebt(debt)}
                          aria-label={`Editar deuda ${debt.title}`}
                          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteDebt(debt)}
                          aria-label={`Eliminar deuda ${debt.title}`}
                          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </div>

                    {/* Expandable Payment History */}
                    {isExpanded && (
                      <DebtPaymentHistory
                        userId={userId}
                        debt={debt}
                        onRequestDeletePayment={onRequestDeletePayment}
                        onStreamError={onStreamError}
                      />
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}
      </>
      )}
    </div>
  );
}
