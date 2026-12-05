import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  Plus,
  Repeat,
  Scissors,
  Settings2,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  RECURRING_FREQUENCY_MAP,
  type Debt,
  type FinancialAccount,
  type RecurringExpense,
  type Transaction,
  type TransactionInput,
} from '../types/finance';
import {
  computePortfolioConsolidation,
  formatCOP,
  formatCOPDigits,
  formatFullDate,
  formatShortDate,
  getCurrentMonthKey,
  getTodayDateKey,
  isLiabilityKind,
  parseCOPInput,
  shiftMonthKey,
  toCOP,
} from '../utils/format';
import { EntityLogoBadge } from './EntityLogoBadge';
import { MonthNavigator } from './MonthNavigator';

type CalendarFilter = 'all' | 'recurring' | 'cards' | 'debts';

type CalendarEventKind =
  | 'recurring'
  | 'card_payment'
  | 'card_cutoff'
  | 'debt_due';

interface CalendarEvent {
  id: string;
  kind: CalendarEventKind;
  dateKey: string; // YYYY-MM-DD
  title: string;
  subtitle: string;
  amountCOP: number; // 0 for card_cutoff or variable recurring without estimate
  isVariableAmount?: boolean;
  isPaid: boolean;
  isOverdue: boolean;
  daysFromToday: number;
  recurring?: RecurringExpense;
  account?: FinancialAccount;
  debt?: Debt;
}

interface PaymentCalendarViewProps {
  selectedMonthKey: string;
  onChangeMonthKey: (nextMonthKey: string) => void;
  recurringExpenses: RecurringExpense[];
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  loading: boolean;
  onRecordRecurringPayment: (
    item: RecurringExpense,
    options: {
      date: string;
      amount: number;
      recordInTransactions: boolean;
      updateEstimate?: boolean;
    },
  ) => Promise<void>;
  onRecordCardPayment: (input: TransactionInput) => Promise<void>;
  onOpenDebtPayment: (debt: Debt) => void;
  onUpdateCardDates: (
    account: FinancialAccount,
    statementDay: number,
    paymentDueDay: number,
  ) => Promise<void>;
  onOpenNewRecurring: () => void;
  onOpenNewDebt: () => void;
  onEditAccount: (account: FinancialAccount) => void;
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildDateKey(year: number, month1Based: number, day: number): string {
  const clamped = Math.min(Math.max(1, day), daysInMonth(year, month1Based));
  return `${year}-${pad2(month1Based)}-${pad2(clamped)}`;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateKeyLocal(fromKey);
  const b = parseDateKeyLocal(toKey);
  const msPerDay = 86_400_000;
  return Math.round((b.getTime() - a.getTime()) / msPerDay);
}

function addDaysToKey(dateKey: string, delta: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getRecurringDaysForMonth(
  item: RecurringExpense,
  year: number,
  month1Based: number,
): number[] {
  const maxDay = daysInMonth(year, month1Based);
  const baseDay = Math.min(Math.max(1, item.billingDay), maxDay);

  if (item.frequency === 'biweekly') {
    const secondDay =
      baseDay <= 15
        ? Math.min(baseDay + 15, maxDay)
        : Math.max(1, baseDay - 15);
    return Array.from(new Set([baseDay, secondDay])).sort((a, b) => a - b);
  }

  if (item.frequency === 'weekly') {
    const first = ((Math.max(1, item.billingDay) - 1) % 7) + 1;
    const days: number[] = [];
    for (let d = first; d <= maxDay; d += 7) {
      days.push(d);
    }
    return days;
  }

  return [baseDay];
}

function buildEventsForMonth(params: {
  monthKey: string;
  todayKey: string;
  recurringExpenses: RecurringExpense[];
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  usdToCopRate: number;
}): CalendarEvent[] {
  const {
    monthKey,
    todayKey,
    recurringExpenses,
    accounts,
    debts,
    transactions,
    usdToCopRate,
  } = params;
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month1Based = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month1Based)) return [];

  const events: CalendarEvent[] = [];

  // Map credit card payments (transfers into card) recorded in this month
  const paidCardIdsInMonth = new Set<string>();
  for (const tx of transactions) {
    if (
      tx.type === 'transfer' &&
      tx.monthKey === monthKey &&
      tx.toAccountId
    ) {
      paidCardIdsInMonth.add(tx.toAccountId);
    }
  }

  // 1. Active recurring expenses
  for (const item of recurringExpenses) {
    if (!item.active) continue;
    const days = getRecurringDaysForMonth(item, year, month1Based);
    const freqLabel =
      RECURRING_FREQUENCY_MAP[item.frequency]?.shortLabel ?? 'Mensual';

    for (const day of days) {
      const dateKey = buildDateKey(year, month1Based, day);
      const daysDelta = diffDays(todayKey, dateKey);

      let isPaid = false;
      if (item.frequency === 'weekly' || item.frequency === 'biweekly') {
        if (item.lastPaidDate && item.lastPaidDate.startsWith(monthKey)) {
          isPaid = Math.abs(diffDays(item.lastPaidDate, dateKey)) <= 4;
        }
      } else {
        isPaid = item.lastPaidMonth === monthKey;
      }

      const estimatedAmount =
        item.amount > 0
          ? item.amount
          : item.lastPaidAmount > 0
            ? item.lastPaidAmount
            : 0;

      events.push({
        id: `rec-${item.id}-${dateKey}`,
        kind: 'recurring',
        dateKey,
        title: item.name,
        subtitle: [
          freqLabel,
          item.provider || item.categoryName,
          item.autoDebit ? 'Débito automático' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        amountCOP: estimatedAmount,
        isVariableAmount: item.variableAmount,
        isPaid,
        isOverdue: !isPaid && daysDelta < 0,
        daysFromToday: daysDelta,
        recurring: item,
      });
    }
  }

  // 2. Credit cards: statement cutoff & payment due dates
  for (const acc of accounts) {
    if (acc.kind !== 'credit_card') continue;
    const balanceCOP = toCOP(acc.balance, acc.currency, usdToCopRate);

    if (acc.statementDay >= 1 && acc.statementDay <= 31) {
      const dateKey = buildDateKey(year, month1Based, acc.statementDay);
      events.push({
        id: `cc-cut-${acc.id}-${dateKey}`,
        kind: 'card_cutoff',
        dateKey,
        title: `Corte · ${acc.name}`,
        subtitle: `${acc.institution} · Cierre de extracto`,
        amountCOP: 0,
        isPaid: true,
        isOverdue: false,
        daysFromToday: diffDays(todayKey, dateKey),
        account: acc,
      });
    }

    if (acc.paymentDueDay >= 1 && acc.paymentDueDay <= 31) {
      const dateKey = buildDateKey(year, month1Based, acc.paymentDueDay);
      const daysDelta = diffDays(todayKey, dateKey);
      const alreadyPaidThisMonth =
        balanceCOP <= 0 || paidCardIdsInMonth.has(acc.id);

      events.push({
        id: `cc-pay-${acc.id}-${dateKey}`,
        kind: 'card_payment',
        dateKey,
        title: `Pago · ${acc.name}`,
        subtitle:
          balanceCOP > 0
            ? `${acc.institution} · Saldo usado actual`
            : `${acc.institution} · Sin saldo pendiente`,
        amountCOP: balanceCOP,
        isPaid: alreadyPaidThisMonth,
        isOverdue: !alreadyPaidThisMonth && daysDelta < 0 && balanceCOP > 0,
        daysFromToday: daysDelta,
        account: acc,
      });
    }
  }

  // 3. Active debts with dueDate in this month
  for (const debt of debts) {
    if (debt.status !== 'active' || !debt.dueDate) continue;
    if (!debt.dueDate.startsWith(monthKey)) continue;
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    const daysDelta = diffDays(todayKey, debt.dueDate);

    events.push({
      id: `debt-${debt.id}-${debt.dueDate}`,
      kind: 'debt_due',
      dateKey: debt.dueDate,
      title: debt.title,
      subtitle: `Deuda con ${debt.creditor}`,
      amountCOP: remaining,
      isPaid: remaining <= 0,
      isOverdue: remaining > 0 && daysDelta < 0,
      daysFromToday: daysDelta,
      debt,
    });
  }

  events.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    const order: Record<CalendarEventKind, number> = {
      debt_due: 1,
      card_payment: 2,
      recurring: 3,
      card_cutoff: 4,
    };
    return order[a.kind] - order[b.kind];
  });

  return events;
}

function getRelativeDayLabel(daysFromToday: number): string {
  if (daysFromToday === 0) return 'Hoy';
  if (daysFromToday === 1) return 'Mañana';
  if (daysFromToday > 1) return `En ${daysFromToday} días`;
  const past = Math.abs(daysFromToday);
  return past === 1 ? 'Venció ayer' : `Vencido hace ${past} días`;
}

export function PaymentCalendarView({
  selectedMonthKey,
  onChangeMonthKey,
  recurringExpenses,
  accounts,
  debts,
  transactions,
  usdToCopRate,
  binancePrices,
  loading,
  onRecordRecurringPayment,
  onRecordCardPayment,
  onOpenDebtPayment,
  onUpdateCardDates,
  onOpenNewRecurring,
  onOpenNewDebt,
  onEditAccount,
}: PaymentCalendarViewProps) {
  const todayKey = getTodayDateKey();
  const currentMonthKey = getCurrentMonthKey();

  const [filter, setFilter] = useState<CalendarFilter>('all');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() =>
    selectedMonthKey === currentMonthKey ? todayKey : `${selectedMonthKey}-01`,
  );

  // Quick inline recurring payment form state
  const [payingRecurringId, setPayingRecurringId] = useState<string | null>(null);
  const [recurringPayAmountInput, setRecurringPayAmountInput] = useState('');
  const [recurringPayInTx, setRecurringPayInTx] = useState(true);
  const [submittingRecurringPay, setSubmittingRecurringPay] = useState(false);

  // Quick inline credit card payment form state
  const [payingCardId, setPayingCardId] = useState<string | null>(null);
  const [cardPayAmountInput, setCardPayAmountInput] = useState('');
  const [cardPaySourceId, setCardPaySourceId] = useState('');
  const [submittingCardPay, setSubmittingCardPay] = useState(false);

  // Quick inline credit card dates setup state
  const [editingDatesCardId, setEditingDatesCardId] = useState<string | null>(null);
  const [statementDayDraft, setStatementDayDraft] = useState('');
  const [paymentDueDayDraft, setPaymentDueDayDraft] = useState('');
  const [savingDates, setSavingDates] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Sync selected date when switching months
  useEffect(() => {
    if (!selectedDateKey.startsWith(selectedMonthKey)) {
      setSelectedDateKey(
        selectedMonthKey === currentMonthKey
          ? todayKey
          : `${selectedMonthKey}-01`,
      );
    }
  }, [selectedMonthKey, currentMonthKey, todayKey, selectedDateKey]);

  const liquidAccounts = useMemo(
    () => accounts.filter((acc) => !isLiabilityKind(acc.kind)),
    [accounts],
  );

  const creditCards = useMemo(
    () => accounts.filter((acc) => acc.kind === 'credit_card'),
    [accounts],
  );

  const unconfiguredCards = useMemo(
    () =>
      creditCards.filter(
        (card) => card.statementDay === 0 && card.paymentDueDay === 0,
      ),
    [creditCards],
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

  // Available cash for immediate coverage: liquidity bucket (or liquid+savings if liquidity is 0)
  const immediateLiquidityCOP = consolidation.liquidityCOP;
  const totalCashAndSavingsCOP =
    consolidation.liquidityCOP + consolidation.ahorroCOP;

  // Events for the currently viewed month
  const monthEvents = useMemo(
    () =>
      buildEventsForMonth({
        monthKey: selectedMonthKey,
        todayKey,
        recurringExpenses,
        accounts,
        debts,
        transactions,
        usdToCopRate,
      }),
    [
      selectedMonthKey,
      todayKey,
      recurringExpenses,
      accounts,
      debts,
      transactions,
      usdToCopRate,
    ],
  );

  const filteredMonthEvents = useMemo(() => {
    if (filter === 'all') return monthEvents;
    if (filter === 'recurring') {
      return monthEvents.filter((e) => e.kind === 'recurring');
    }
    if (filter === 'cards') {
      return monthEvents.filter(
        (e) => e.kind === 'card_payment' || e.kind === 'card_cutoff',
      );
    }
    return monthEvents.filter((e) => e.kind === 'debt_due');
  }, [monthEvents, filter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredMonthEvents) {
      const list = map.get(ev.dateKey);
      if (list) list.push(ev);
      else map.set(ev.dateKey, [ev]);
    }
    return map;
  }, [filteredMonthEvents]);

  // Rolling 7-day & overdue queue (independent of month navigation so user always knows what's needed THIS WEEK)
  const upcomingAndOverdue = useMemo(() => {
    const nextMonthKey = shiftMonthKey(currentMonthKey, 1);
    const windowEndKey = addDaysToKey(todayKey, 6);

    const currEvents = buildEventsForMonth({
      monthKey: currentMonthKey,
      todayKey,
      recurringExpenses,
      accounts,
      debts,
      transactions,
      usdToCopRate,
    });
    const nextEvents =
      windowEndKey.slice(0, 7) !== currentMonthKey
        ? buildEventsForMonth({
            monthKey: nextMonthKey,
            todayKey,
            recurringExpenses,
            accounts,
            debts,
            transactions,
            usdToCopRate,
          })
        : [];

    // Also include overdue active debts from earlier months!
    const earlierOverdueDebts: CalendarEvent[] = debts
      .filter(
        (d) =>
          d.status === 'active' &&
          Boolean(d.dueDate) &&
          d.dueDate < `${currentMonthKey}-01`,
      )
      .map((debt) => {
        const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
        return {
          id: `debt-overdue-${debt.id}`,
          kind: 'debt_due' as const,
          dateKey: debt.dueDate,
          title: debt.title,
          subtitle: `Deuda con ${debt.creditor}`,
          amountCOP: remaining,
          isPaid: remaining <= 0,
          isOverdue: remaining > 0,
          daysFromToday: diffDays(todayKey, debt.dueDate),
          debt,
        };
      });

    const combined = [...earlierOverdueDebts, ...currEvents, ...nextEvents];

    const urgentPayables = combined.filter((ev) => {
      if (ev.kind === 'card_cutoff') return false;
      if (ev.isPaid) return false;
      return ev.dateKey <= windowEndKey;
    });

    urgentPayables.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    const overdueCount = urgentPayables.filter((e) => e.isOverdue).length;
    const overdueTotalCOP = urgentPayables
      .filter((e) => e.isOverdue)
      .reduce((sum, e) => sum + e.amountCOP, 0);
    const next7DaysTotalCOP = urgentPayables.reduce(
      (sum, e) => sum + e.amountCOP,
      0,
    );

    // Also collect upcoming cutoffs in next 7 days as helpful notices
    const upcomingCutoffs = combined.filter(
      (ev) =>
        ev.kind === 'card_cutoff' &&
        ev.dateKey >= todayKey &&
        ev.dateKey <= windowEndKey,
    );

    return {
      urgentPayables,
      upcomingCutoffs,
      overdueCount,
      overdueTotalCOP,
      next7DaysTotalCOP,
    };
  }, [
    currentMonthKey,
    todayKey,
    recurringExpenses,
    accounts,
    debts,
    transactions,
    usdToCopRate,
  ]);

  // Monthly totals for selected month
  const monthTotals = useMemo(() => {
    let totalDueCOP = 0;
    let paidCOP = 0;
    let pendingCOP = 0;
    let pendingCount = 0;

    for (const ev of monthEvents) {
      if (ev.kind === 'card_cutoff') continue;
      totalDueCOP += ev.amountCOP;
      if (ev.isPaid) {
        paidCOP += ev.amountCOP;
      } else {
        pendingCOP += ev.amountCOP;
        pendingCount += 1;
      }
    }
    return { totalDueCOP, paidCOP, pendingCOP, pendingCount };
  }, [monthEvents]);

  // Calendar grid cells (Monday-first)
  const calendarCells = useMemo(() => {
    const [yStr, mStr] = selectedMonthKey.split('-');
    const year = Number(yStr);
    const month1Based = Number(mStr);
    const totalDays = daysInMonth(year, month1Based);
    const firstWeekdayJS = new Date(year, month1Based - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingBlanks = (firstWeekdayJS + 6) % 7; // Mon=0..Sun=6

    const cells: Array<{
      dateKey: string | null;
      dayNumber: number | null;
    }> = [];

    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ dateKey: null, dayNumber: null });
    }
    for (let day = 1; day <= totalDays; day += 1) {
      cells.push({
        dateKey: buildDateKey(year, month1Based, day),
        dayNumber: day,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateKey: null, dayNumber: null });
    }
    return cells;
  }, [selectedMonthKey]);

  const selectedDayEvents = eventsByDate.get(selectedDateKey) ?? [];
  const selectedDayTotalCOP = selectedDayEvents
    .filter((e) => e.kind !== 'card_cutoff')
    .reduce((sum, e) => sum + e.amountCOP, 0);

  // Coverage comparison against 7-day cash need
  const weeklyNeedCOP = upcomingAndOverdue.next7DaysTotalCOP;
  const liquidityBalanceForCheck =
    immediateLiquidityCOP > 0 ? immediateLiquidityCOP : totalCashAndSavingsCOP;
  const coverageDiffCOP = liquidityBalanceForCheck - weeklyNeedCOP;
  const hasSufficientLiquidity = coverageDiffCOP >= 0;

  const filterCounts = useMemo(() => {
    let recurring = 0;
    let cards = 0;
    let debtsCount = 0;
    for (const ev of monthEvents) {
      if (ev.kind === 'recurring') recurring += 1;
      else if (ev.kind === 'card_payment' || ev.kind === 'card_cutoff')
        cards += 1;
      else if (ev.kind === 'debt_due') debtsCount += 1;
    }
    return {
      all: monthEvents.length,
      recurring,
      cards,
      debts: debtsCount,
    };
  }, [monthEvents]);

  const openRecurringQuickPay = (item: RecurringExpense) => {
    setInlineError(null);
    setPayingCardId(null);
    setPayingRecurringId(item.id);
    const suggested = item.amount > 0 ? item.amount : item.lastPaidAmount;
    setRecurringPayAmountInput(
      suggested > 0 ? formatCOPDigits(String(Math.round(suggested))) : '',
    );
    setRecurringPayInTx(true);
  };

  const handleSubmitRecurringPay = async (
    e: FormEvent,
    item: RecurringExpense,
  ) => {
    e.preventDefault();
    setInlineError(null);
    const amount = parseCOPInput(recurringPayAmountInput);
    if (amount <= 0) {
      setInlineError('Ingresa un monto mayor a $ 0 para registrar el pago.');
      return;
    }
    setSubmittingRecurringPay(true);
    try {
      await onRecordRecurringPayment(item, {
        date: todayKey,
        amount,
        recordInTransactions: recurringPayInTx,
        updateEstimate: item.variableAmount,
      });
      setPayingRecurringId(null);
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : 'No pudimos registrar este pago recurrente.',
      );
    } finally {
      setSubmittingRecurringPay(false);
    }
  };

  const openCardQuickPay = (card: FinancialAccount) => {
    setInlineError(null);
    setPayingRecurringId(null);
    setPayingCardId(card.id);
    const balCOP = toCOP(card.balance, card.currency, usdToCopRate);
    setCardPayAmountInput(
      balCOP > 0 ? formatCOPDigits(String(Math.round(balCOP))) : '',
    );
    const preferredSource =
      liquidAccounts.find((a) => a.consolidationGroup === 'liquidity') ??
      liquidAccounts[0];
    setCardPaySourceId(preferredSource?.id ?? '');
  };

  const handleSubmitCardPay = async (e: FormEvent, card: FinancialAccount) => {
    e.preventDefault();
    setInlineError(null);
    const amount = parseCOPInput(cardPayAmountInput);
    if (amount <= 0) {
      setInlineError('Ingresa un monto mayor a $ 0.');
      return;
    }
    const sourceAcc = liquidAccounts.find((a) => a.id === cardPaySourceId);
    if (!sourceAcc) {
      setInlineError('Selecciona la cuenta desde la cual pagas la tarjeta.');
      return;
    }
    setSubmittingCardPay(true);
    try {
      await onRecordCardPayment({
        type: 'transfer',
        amount,
        categoryId: '',
        categoryName: 'Entre cuentas',
        accountId: sourceAcc.id,
        accountName: sourceAcc.name,
        toAccountId: card.id,
        toAccountName: card.name,
        description: `Pago tarjeta ${card.name}`,
        date: todayKey,
        notes: 'Pago registrado desde Calendario de pagos',
      });
      setPayingCardId(null);
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : 'No pudimos registrar el pago de la tarjeta.',
      );
    } finally {
      setSubmittingCardPay(false);
    }
  };

  const startEditingCardDates = (card: FinancialAccount) => {
    setInlineError(null);
    setEditingDatesCardId(card.id);
    setStatementDayDraft(card.statementDay > 0 ? String(card.statementDay) : '');
    setPaymentDueDayDraft(
      card.paymentDueDay > 0 ? String(card.paymentDueDay) : '',
    );
  };

  const handleSaveCardDates = async (e: FormEvent, card: FinancialAccount) => {
    e.preventDefault();
    setInlineError(null);
    const sDay = statementDayDraft.trim() ? Number(statementDayDraft.trim()) : 0;
    const pDay = paymentDueDayDraft.trim() ? Number(paymentDueDayDraft.trim()) : 0;
    if (
      (sDay !== 0 && (!Number.isInteger(sDay) || sDay < 1 || sDay > 31)) ||
      (pDay !== 0 && (!Number.isInteger(pDay) || pDay < 1 || pDay > 31))
    ) {
      setInlineError('Ingresa días válidos entre 1 y 31.');
      return;
    }
    if (sDay === 0 && pDay === 0) {
      setInlineError('Ingresa al menos el día de corte o el día límite de pago.');
      return;
    }
    setSavingDates(true);
    try {
      await onUpdateCardDates(card, sDay, pDay);
      setEditingDatesCardId(null);
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar las fechas de la tarjeta.',
      );
    } finally {
      setSavingDates(false);
    }
  };

  const handleJumpToEvent = (ev: CalendarEvent) => {
    const evMonth = ev.dateKey.slice(0, 7);
    if (evMonth !== selectedMonthKey) {
      onChangeMonthKey(evMonth);
    }
    setSelectedDateKey(ev.dateKey);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 bg-[#EFEAE1] rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white border border-[#E5DFD5] rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-96 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight text-[#1C1917]">
            Calendario de pagos y vencimientos
          </h1>
          <p className="text-sm text-[#6B645C] mt-1 max-w-2xl">
            Cruza gastos recurrentes, corte y pago de tarjetas de crédito y vencimientos de deudas para saber cuánto efectivo necesitas disponible esta semana.
          </p>
        </div>

        <MonthNavigator
          monthKey={selectedMonthKey}
          onChangeMonth={onChangeMonthKey}
        />
      </div>

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Resumen de liquidez y compromisos"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {/* KPI 1: Needed this week (next 7 days + overdue) */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B645C]">
              Necesitas esta semana (7 días)
            </span>
            <CalendarClock
              className="w-4 h-4 text-[#1B4D3E] shrink-0"
              aria-hidden="true"
            />
          </div>
          <p className="font-editorial text-2xl font-medium num-tabular text-[#1C1917] mt-2">
            {formatCOP(weeklyNeedCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1.5">
            {upcomingAndOverdue.urgentPayables.length === 0 ? (
              <span className="inline-flex items-center gap-1 text-[#166534] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Sin compromisos pendientes en 7 días
              </span>
            ) : (
              <>
                <span className="num-tabular font-medium text-[#1C1917]">
                  {upcomingAndOverdue.urgentPayables.length}
                </span>{' '}
                {upcomingAndOverdue.urgentPayables.length === 1
                  ? 'pago por cubrir'
                  : 'pagos por cubrir'}
                {upcomingAndOverdue.overdueCount > 0 && (
                  <span className="text-[#B91C1C] font-medium">
                    {' '}
                    · {upcomingAndOverdue.overdueCount} vencido
                    {upcomingAndOverdue.overdueCount > 1 ? 's' : ''}
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        {/* KPI 2: Available Liquidity vs 7-Day Need */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B645C]">
              {immediateLiquidityCOP > 0
                ? 'Liquidez disponible hoy'
                : 'Efectivo y ahorro disponible'}
            </span>
            <Wallet
              className="w-4 h-4 text-[#1B4D3E] shrink-0"
              aria-hidden="true"
            />
          </div>
          <p className="font-editorial text-2xl font-medium num-tabular text-[#1C1917] mt-2">
            {formatCOP(liquidityBalanceForCheck)}
          </p>
          <p className="text-xs mt-1.5">
            {weeklyNeedCOP === 0 ? (
              <span className="text-[#6B645C]">
                Disponible para gastos y ahorro
              </span>
            ) : hasSufficientLiquidity ? (
              <span className="inline-flex items-center gap-1 text-[#166534] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Cubre la semana · sobran{' '}
                <span className="num-tabular">{formatCOP(coverageDiffCOP)}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Faltan{' '}
                <span className="num-tabular">
                  {formatCOP(Math.abs(coverageDiffCOP))}
                </span>{' '}
                en liquidez
              </span>
            )}
          </p>
        </div>

        {/* KPI 3: Total Commitments for Selected Month */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B645C]">
              Compromisos del mes
            </span>
            <CalendarDays
              className="w-4 h-4 text-[#6B645C] shrink-0"
              aria-hidden="true"
            />
          </div>
          <p className="font-editorial text-2xl font-medium num-tabular text-[#1C1917] mt-2">
            {formatCOP(monthTotals.totalDueCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1.5">
            Cubierto:{' '}
            <span className="num-tabular font-medium text-[#166534]">
              {formatCOP(monthTotals.paidCOP)}
            </span>{' '}
            · Pendiente:{' '}
            <span className="num-tabular font-medium text-[#1C1917]">
              {formatCOP(monthTotals.pendingCOP)}
            </span>
          </p>
        </div>

        {/* KPI 4: Overdue / Status */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B645C]">
              Estado contra mora
            </span>
            {upcomingAndOverdue.overdueCount > 0 ? (
              <AlertTriangle
                className="w-4 h-4 text-[#B91C1C] shrink-0"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 text-[#166534] shrink-0"
                aria-hidden="true"
              />
            )}
          </div>
          <p
            className={`font-editorial text-2xl font-medium num-tabular mt-2 ${
              upcomingAndOverdue.overdueCount > 0
                ? 'text-[#B91C1C]'
                : 'text-[#166534]'
            }`}
          >
            {upcomingAndOverdue.overdueCount > 0
              ? `${upcomingAndOverdue.overdueCount} vencido${upcomingAndOverdue.overdueCount > 1 ? 's' : ''}`
              : 'Sin mora'}
          </p>
          <p className="text-xs text-[#6B645C] mt-1.5">
            {upcomingAndOverdue.overdueCount > 0 ? (
              <>
                Saldo atrasado:{' '}
                <span className="num-tabular font-medium text-[#B91C1C]">
                  {formatCOP(upcomingAndOverdue.overdueTotalCOP)}
                </span>
              </>
            ) : upcomingAndOverdue.upcomingCutoffs.length > 0 ? (
              <>
                Próximo corte:{' '}
                <span className="font-medium text-[#1C1917]">
                  {formatShortDate(upcomingAndOverdue.upcomingCutoffs[0].dateKey)}
                </span>
              </>
            ) : (
              'Todos tus compromisos al día'
            )}
          </p>
        </div>
      </section>

      {/* Unconfigured Credit Cards Prompt */}
      {unconfiguredCards.length > 0 && (
        <section className="bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <CreditCard
                className="w-4 h-4 text-[#1B4D3E] mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-[#1C1917]">
                  Configura fechas de corte y pago de tus tarjetas
                </p>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Tienes {unconfiguredCards.length}{' '}
                  {unconfiguredCards.length === 1
                    ? 'tarjeta de crédito'
                    : 'tarjetas de crédito'}{' '}
                  sin fecha en el calendario. Agrégalas aquí en segundos.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unconfiguredCards.map((card) => {
              const isEditing = editingDatesCardId === card.id;
              return (
                <div
                  key={card.id}
                  className="bg-white border border-[#E5DFD5] rounded-lg p-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EntityLogoBadge
                        brandKey={card.brandKey}
                        colorHex={card.colorHex}
                        institution={card.institution}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#1C1917] truncate">
                          {card.name}
                        </p>
                        <p className="text-xs text-[#6B645C] truncate">
                          Saldo usado:{' '}
                          <span className="num-tabular font-medium text-[#1C1917]">
                            {formatCOP(
                              toCOP(card.balance, card.currency, usdToCopRate),
                            )}
                          </span>
                        </p>
                      </div>
                    </div>

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditingCardDates(card)}
                        className="px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Fijar fechas
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => {
                        void handleSaveCardDates(e, card);
                      }}
                      className="mt-3 pt-3 border-t border-[#EFEAE1] space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                            Día de corte (1-31)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            placeholder="Ej. 15"
                            value={statementDayDraft}
                            onChange={(e) =>
                              setStatementDayDraft(
                                e.target.value.replace(/\D/g, '').slice(0, 2),
                              )
                            }
                            className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                            Día límite de pago (1-31)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            placeholder="Ej. 5"
                            value={paymentDueDayDraft}
                            onChange={(e) =>
                              setPaymentDueDayDraft(
                                e.target.value.replace(/\D/g, '').slice(0, 2),
                              )
                            }
                            className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular outline-none"
                          />
                        </div>
                      </div>
                      {inlineError && (
                        <p className="text-xs text-[#B91C1C]">{inlineError}</p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingDatesCardId(null)}
                          disabled={savingDates}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] rounded-lg cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={savingDates}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          {savingDates ? 'Guardando...' : 'Guardar fechas'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Bar & Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar eventos del calendario"
          className="inline-flex items-center bg-[#F3EFE8] p-1 rounded-lg border border-[#E5DFD5] self-start overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'all', label: 'Todos', count: filterCounts.all },
              {
                id: 'recurring',
                label: 'Recurrentes',
                count: filterCounts.recurring,
              },
              { id: 'cards', label: 'Tarjetas', count: filterCounts.cards },
              { id: 'debts', label: 'Deudas', count: filterCounts.debts },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#1C1917] shadow-2xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                {tab.label}{' '}
                <span className="num-tabular text-[#8C847A] ml-0.5">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B645C]">
          <span className="inline-flex items-center gap-1.5">
            <Repeat className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
            Recurrente
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CreditCard
              className="w-3.5 h-3.5 text-[#B45309]"
              aria-hidden="true"
            />
            Pago tarjeta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Scissors
              className="w-3.5 h-3.5 text-[#4B5E6D]"
              aria-hidden="true"
            />
            Corte tarjeta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Landmark
              className="w-3.5 h-3.5 text-[#B91C1C]"
              aria-hidden="true"
            />
            Deuda
          </span>
        </div>
      </div>

      {/* Main 2-Column Workspace: Calendar Grid + Day Detail & 7-Day Agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Monthly Calendar Grid (7 cols) */}
        <section className="lg:col-span-7 surface-card p-4 sm:p-5">
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="text-center text-[11px] font-medium uppercase tracking-wider text-[#8C847A] py-1"
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateKey || cell.dayNumber === null) {
                return (
                  <div
                    key={`blank-${idx}`}
                    className="min-h-[68px] sm:min-h-[86px] rounded-lg bg-[#FAF8F5]/60 border border-transparent"
                  />
                );
              }

              const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedDateKey;
              const hasOverdue = dayEvents.some((e) => e.isOverdue);
              const payableTotal = dayEvents
                .filter((e) => e.kind !== 'card_cutoff' && !e.isPaid)
                .reduce((sum, e) => sum + e.amountCOP, 0);

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(cell.dateKey!)}
                  className={`min-h-[68px] sm:min-h-[86px] p-1.5 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#1B4D3E]/[0.05] border-[#1B4D3E]'
                      : hasOverdue
                        ? 'bg-[#B91C1C]/[0.03] border-[#B91C1C]/30 hover:border-[#B91C1C]/60'
                        : 'bg-white border-[#EFEAE1] hover:border-[#C7BEB2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs num-tabular font-medium inline-flex items-center justify-center w-6 h-6 rounded-md ${
                        isToday
                          ? 'bg-[#1B4D3E] text-white'
                          : isSelected
                            ? 'text-[#1B4D3E] font-semibold'
                            : 'text-[#1C1917]'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>

                    {dayEvents.length > 0 && (
                      <span className="text-[10px] num-tabular text-[#8C847A] sm:hidden">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  {/* Desktop micro-event rows */}
                  <div className="hidden sm:flex flex-col gap-0.5 mt-1 min-w-0">
                    {dayEvents.slice(0, 2).map((ev) => {
                      const toneColor = ev.isOverdue
                        ? 'text-[#B91C1C]'
                        : ev.isPaid && ev.kind !== 'card_cutoff'
                          ? 'text-[#166534] line-through opacity-75'
                          : ev.kind === 'card_payment'
                            ? 'text-[#B45309]'
                            : ev.kind === 'card_cutoff'
                              ? 'text-[#4B5E6D]'
                              : ev.kind === 'debt_due'
                                ? 'text-[#B91C1C]'
                                : 'text-[#1B4D3E]';

                      return (
                        <span
                          key={ev.id}
                          className={`text-[10px] leading-tight truncate font-medium ${toneColor}`}
                        >
                          {ev.kind === 'card_cutoff'
                            ? `Corte ${ev.account?.name ?? ''}`
                            : ev.title}
                        </span>
                      );
                    })}
                    {dayEvents.length > 2 && (
                      <span className="text-[10px] text-[#8C847A] num-tabular">
                        +{dayEvents.length - 2} más
                      </span>
                    )}
                  </div>

                  {/* Mobile compact markers */}
                  {dayEvents.length > 0 && (
                    <div className="flex sm:hidden items-center gap-1 mt-1 flex-wrap">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <span
                          key={ev.id}
                          className={`w-1.5 h-1.5 rounded-full ${
                            ev.isOverdue
                              ? 'bg-[#B91C1C]'
                              : ev.isPaid && ev.kind !== 'card_cutoff'
                                ? 'bg-[#166534]'
                                : ev.kind === 'card_payment'
                                  ? 'bg-[#B45309]'
                                  : ev.kind === 'card_cutoff'
                                    ? 'bg-[#4B5E6D]'
                                    : ev.kind === 'debt_due'
                                      ? 'bg-[#B91C1C]'
                                      : 'bg-[#1B4D3E]'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {payableTotal > 0 && (
                    <span className="hidden sm:block text-[10px] num-tabular text-[#6B645C] truncate mt-0.5">
                      {formatCOP(payableTotal)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {monthEvents.length === 0 && (
            <div className="mt-4 pt-4 border-t border-[#EFEAE1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#6B645C]">
                Aún no tienes compromisos programados para este mes. Agrega gastos recurrentes, fechas en tus tarjetas o vencimientos en tus deudas.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenNewRecurring}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Gasto recurrente
                </button>
                <button
                  type="button"
                  onClick={onOpenNewDebt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Deuda
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Selected Day Detail + Próximos 7 días (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Selected Day Detail Card */}
          <section className="surface-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFEAE1]">
              <div>
                <p className="text-xs font-medium text-[#8C847A]">
                  Día seleccionado
                </p>
                <h2 className="font-editorial text-lg font-medium text-[#1C1917] mt-0.5 capitalize">
                  {formatFullDate(selectedDateKey)}
                </h2>
              </div>
              {selectedDayTotalCOP > 0 && (
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-[#8C847A]">Total del día</p>
                  <p className="text-sm font-semibold num-tabular text-[#1C1917]">
                    {formatCOP(selectedDayTotalCOP)}
                  </p>
                </div>
              )}
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="text-sm text-[#6B645C] py-3">
                Sin vencimientos ni fechas de corte para este día.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFEAE1]">
                {selectedDayEvents.map((ev) => {
                  const isPayingThisRecurring =
                    ev.recurring && payingRecurringId === ev.recurring.id;
                  const isPayingThisCard =
                    ev.account &&
                    ev.kind === 'card_payment' &&
                    payingCardId === ev.account.id;

                  return (
                    <li key={ev.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            {ev.kind === 'recurring' && (
                              <Repeat
                                className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {ev.kind === 'card_payment' && (
                              <CreditCard
                                className="w-3.5 h-3.5 text-[#B45309] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {ev.kind === 'card_cutoff' && (
                              <Scissors
                                className="w-3.5 h-3.5 text-[#4B5E6D] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {ev.kind === 'debt_due' && (
                              <Landmark
                                className="w-3.5 h-3.5 text-[#B91C1C] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="text-[#1C1917] truncate">
                              {ev.title}
                            </span>
                          </div>

                          <p className="text-xs text-[#6B645C] mt-0.5 truncate">
                            {ev.subtitle}
                          </p>

                          {/* Explicit status indicator */}
                          <div className="flex items-center gap-2 mt-1.5 text-[11px]">
                            {ev.kind === 'card_cutoff' ? (
                              <span className="text-[#4B5E6D]">
                                Compras desde mañana pasan al siguiente ciclo
                              </span>
                            ) : ev.isPaid ? (
                              <span className="inline-flex items-center gap-1 text-[#166534] font-medium">
                                <Check className="w-3 h-3" />
                                Cubierto este mes
                              </span>
                            ) : ev.isOverdue ? (
                              <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                                <AlertTriangle className="w-3 h-3" />
                                {getRelativeDayLabel(ev.daysFromToday)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#B45309] font-medium">
                                <Clock className="w-3 h-3" />
                                Pendiente · {getRelativeDayLabel(ev.daysFromToday)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-1.5">
                          {ev.kind !== 'card_cutoff' && (
                            <p className="text-sm font-semibold num-tabular text-[#1C1917]">
                              {ev.amountCOP > 0
                                ? formatCOP(ev.amountCOP)
                                : ev.isVariableAmount
                                  ? 'Variable'
                                  : '$ 0'}
                            </p>
                          )}

                          {/* Contextual action button */}
                          {ev.kind === 'recurring' &&
                            ev.recurring &&
                            !ev.isPaid &&
                            !isPayingThisRecurring && (
                              <button
                                type="button"
                                onClick={() => openRecurringQuickPay(ev.recurring!)}
                                className="px-2.5 py-1 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Registrar pago
                              </button>
                            )}

                          {ev.kind === 'card_payment' &&
                            ev.account &&
                            ev.amountCOP > 0 &&
                            !ev.isPaid &&
                            !isPayingThisCard && (
                              <button
                                type="button"
                                onClick={() => openCardQuickPay(ev.account!)}
                                className="px-2.5 py-1 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Pagar tarjeta
                              </button>
                            )}

                          {ev.kind === 'card_cutoff' && ev.account && (
                            <button
                              type="button"
                              onClick={() => onEditAccount(ev.account!)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] hover:bg-[#EFEAE1] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Settings2 className="w-3 h-3" />
                              Editar tarjeta
                            </button>
                          )}

                          {ev.kind === 'debt_due' && ev.debt && !ev.isPaid && (
                            <button
                              type="button"
                              onClick={() => onOpenDebtPayment(ev.debt!)}
                              className="px-2.5 py-1 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#EFEAE1] border border-[#E5DFD5] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Registrar abono
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Quick Pay for Recurring Expense */}
                      {isPayingThisRecurring && ev.recurring && (
                        <form
                          onSubmit={(e) => {
                            void handleSubmitRecurringPay(e, ev.recurring!);
                          }}
                          className="mt-3 p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-[#1C1917]">
                              Confirmar pago de {ev.recurring.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPayingRecurringId(null)}
                              className="text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
                              aria-label="Cerrar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="relative flex items-center">
                            <span className="absolute left-3 text-xs font-medium text-[#6B645C]">
                              $
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={recurringPayAmountInput}
                              onChange={(e) =>
                                setRecurringPayAmountInput(
                                  formatCOPDigits(e.target.value),
                                )
                              }
                              placeholder="Monto pagado"
                              className="w-full h-9 pl-7 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular outline-none"
                            />
                            <span className="absolute right-3 text-[11px] text-[#8C847A]">
                              COP
                            </span>
                          </div>

                          <label className="flex items-center gap-2 text-xs text-[#6B645C] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={recurringPayInTx}
                              onChange={(e) =>
                                setRecurringPayInTx(e.target.checked)
                              }
                              className="rounded border-[#C7BEB2] accent-[#1B4D3E]"
                            />
                            Registrar también en Movimientos y descontar saldo
                          </label>

                          {inlineError && (
                            <p className="text-xs text-[#B91C1C]">
                              {inlineError}
                            </p>
                          )}

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPayingRecurringId(null)}
                              disabled={submittingRecurringPay}
                              className="px-2.5 py-1.5 text-xs text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={submittingRecurringPay}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg cursor-pointer"
                            >
                              {submittingRecurringPay
                                ? 'Guardando...'
                                : 'Confirmar pago'}
                            </button>
                          </div>
                        </form>
                      )}

                      {/* Inline Quick Pay for Credit Card */}
                      {isPayingThisCard && ev.account && (
                        <form
                          onSubmit={(e) => {
                            void handleSubmitCardPay(e, ev.account!);
                          }}
                          className="mt-3 p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-[#1C1917]">
                              Pagar {ev.account.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPayingCardId(null)}
                              className="text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
                              aria-label="Cerrar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="relative flex items-center">
                              <span className="absolute left-3 text-xs font-medium text-[#6B645C]">
                                $
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={cardPayAmountInput}
                                onChange={(e) =>
                                  setCardPayAmountInput(
                                    formatCOPDigits(e.target.value),
                                  )
                                }
                                placeholder="Monto a pagar"
                                className="w-full h-9 pl-7 pr-3 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular outline-none"
                              />
                            </div>

                            <select
                              value={cardPaySourceId}
                              onChange={(e) => setCardPaySourceId(e.target.value)}
                              className="w-full h-9 px-2.5 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] outline-none"
                            >
                              {liquidAccounts.length === 0 ? (
                                <option value="">Sin cuentas de origen</option>
                              ) : (
                                liquidAccounts.map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    Desde {acc.name}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          {inlineError && (
                            <p className="text-xs text-[#B91C1C]">
                              {inlineError}
                            </p>
                          )}

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPayingCardId(null)}
                              disabled={submittingCardPay}
                              className="px-2.5 py-1.5 text-xs text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={
                                submittingCardPay || liquidAccounts.length === 0
                              }
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg cursor-pointer"
                            >
                              {submittingCardPay
                                ? 'Registrando...'
                                : 'Registrar pago'}
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Rolling 7-Day & Overdue Priority Queue */}
          <section className="surface-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFEAE1]">
              <div>
                <h2 className="text-sm font-semibold text-[#1C1917]">
                  Próximos 7 días y vencidos
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Prioridad inmediata para evitar intereses de mora
                </p>
              </div>
              <span className="text-xs font-semibold num-tabular text-[#1C1917]">
                {formatCOP(weeklyNeedCOP)}
              </span>
            </div>

            {upcomingAndOverdue.urgentPayables.length === 0 ? (
              <div className="py-4 text-center space-y-1">
                <CheckCircle2
                  className="w-5 h-5 text-[#166534] mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[#1C1917]">
                  Semana despejada
                </p>
                <p className="text-xs text-[#6B645C]">
                  No tienes pagos pendientes ni vencidos en los próximos 7 días.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#EFEAE1]">
                {upcomingAndOverdue.urgentPayables.map((ev) => (
                  <li
                    key={ev.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => handleJumpToEvent(ev)}
                      className="min-w-0 text-left flex-1 group cursor-pointer"
                    >
                      <p className="text-sm font-medium text-[#1C1917] group-hover:text-[#1B4D3E] truncate transition-colors">
                        {ev.title}
                      </p>
                      <p className="text-xs mt-0.5 flex items-center gap-1.5">
                        <span
                          className={
                            ev.isOverdue
                              ? 'text-[#B91C1C] font-medium'
                              : ev.daysFromToday <= 2
                                ? 'text-[#B45309] font-medium'
                                : 'text-[#6B645C]'
                          }
                        >
                          {getRelativeDayLabel(ev.daysFromToday)}
                        </span>
                        <span className="text-[#C7BEB2]">·</span>
                        <span className="text-[#8C847A] num-tabular">
                          {formatShortDate(ev.dateKey)}
                        </span>
                      </p>
                    </button>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold num-tabular text-[#1C1917]">
                        {ev.amountCOP > 0
                          ? formatCOP(ev.amountCOP)
                          : 'Variable'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          handleJumpToEvent(ev);
                          if (ev.kind === 'recurring' && ev.recurring) {
                            openRecurringQuickPay(ev.recurring);
                          } else if (ev.kind === 'card_payment' && ev.account) {
                            openCardQuickPay(ev.account);
                          } else if (ev.kind === 'debt_due' && ev.debt) {
                            onOpenDebtPayment(ev.debt);
                          }
                        }}
                        className="text-[11px] font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                      >
                        {ev.kind === 'debt_due' ? 'Abonar' : 'Pagar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
