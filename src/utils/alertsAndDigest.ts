import type { WorkspaceSection } from '../components/AppShell';
import type {
  Category,
  CategoryBudget,
  Debt,
  FinancialAccount,
  Receivable,
  RecurringExpense,
  Transaction,
} from '../types/finance';
import { formatCOP, getCurrentMonthKey, getTodayDateKey } from './format';

export type AlertLeadDays = 1 | 3 | 5 | 7;

export interface AlertPreferences {
  leadDays: AlertLeadDays;
  alertCreditCards: boolean;
  alertRecurring: boolean;
  alertBudgets: boolean;
  alertDebts: boolean;
  alertReceivables: boolean;
  browserNotifications: boolean;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  leadDays: 5,
  alertCreditCards: true,
  alertRecurring: true,
  alertBudgets: true,
  alertDebts: true,
  alertReceivables: true,
  browserNotifications: false,
};

const PREFS_STORAGE_KEY = 'caudal_alert_prefs_v1';
const LAST_NOTIFIED_DATE_KEY = 'caudal_last_notified_date_v1';

export function loadAlertPreferences(): AlertPreferences {
  if (typeof window === 'undefined') return DEFAULT_ALERT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AlertPreferences>;
    const validLeadDays: AlertLeadDays =
      parsed.leadDays === 1 ||
      parsed.leadDays === 3 ||
      parsed.leadDays === 5 ||
      parsed.leadDays === 7
        ? parsed.leadDays
        : DEFAULT_ALERT_PREFERENCES.leadDays;
    return {
      leadDays: validLeadDays,
      alertCreditCards: parsed.alertCreditCards ?? true,
      alertRecurring: parsed.alertRecurring ?? true,
      alertBudgets: parsed.alertBudgets ?? true,
      alertDebts: parsed.alertDebts ?? true,
      alertReceivables: parsed.alertReceivables ?? true,
      browserNotifications: parsed.browserNotifications ?? false,
    };
  } catch {
    return DEFAULT_ALERT_PREFERENCES;
  }
}

export function saveAlertPreferences(prefs: AlertPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function hasNotifiedToday(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(LAST_NOTIFIED_DATE_KEY) === getTodayDateKey();
  } catch {
    return true;
  }
}

export function markNotifiedToday(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_NOTIFIED_DATE_KEY, getTodayDateKey());
  } catch {
    // Ignore
  }
}

function parseLocalDate(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + delta);
  return next;
}

function diffDays(fromKey: string, toKey: string): number {
  const a = parseLocalDate(fromKey);
  const b = parseLocalDate(toKey);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function clampDayOfMonth(year: number, monthIndex0: number, day: number): Date {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  return new Date(year, monthIndex0, Math.min(Math.max(1, day), lastDay));
}

function nextOccurrenceDateKey(
  todayKey: string,
  dayOfMonth: number,
  includePastDaysInSameMonth = 0,
): string {
  const today = parseLocalDate(todayKey);
  const thisMonthDate = clampDayOfMonth(
    today.getFullYear(),
    today.getMonth(),
    dayOfMonth,
  );
  const deltaThisMonth = Math.round(
    (thisMonthDate.getTime() - today.getTime()) / 86_400_000,
  );
  if (deltaThisMonth >= -includePastDaysInSameMonth) {
    return toDateKey(thisMonthDate);
  }
  const nextMonthDate = clampDayOfMonth(
    today.getFullYear(),
    today.getMonth() + 1,
    dayOfMonth,
  );
  return toDateKey(nextMonthDate);
}

export interface DailySpendBar {
  dateKey: string;
  weekdayShort: string;
  dayNumber: string;
  expense: number;
  income: number;
  isToday: boolean;
}

export interface WeeklyDigestResult {
  rangeLabel: string;
  startDateKey: string;
  endDateKey: string;
  totalExpense: number;
  prevExpense: number;
  expenseDeltaCOP: number;
  expenseDeltaPct: number | null;
  totalIncome: number;
  prevIncome: number;
  netFlow: number;
  txCount: number;
  expenseCount: number;
  topCategory: {
    name: string;
    amount: number;
    sharePct: number;
  } | null;
  biggestExpense: {
    description: string;
    amount: number;
    date: string;
    categoryName: string;
  } | null;
  dailyBars: DailySpendBar[];
  insightText: string;
}

const SHORT_WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function computeWeeklyDigest(
  transactions: Transaction[],
  categories: Category[],
): WeeklyDigestResult {
  const todayKey = getTodayDateKey();
  const todayDate = parseLocalDate(todayKey);
  const startCurrent = addDays(todayDate, -6);
  const startPrev = addDays(todayDate, -13);
  const endPrev = addDays(todayDate, -7);

  const startCurrentKey = toDateKey(startCurrent);
  const startPrevKey = toDateKey(startPrev);
  const endPrevKey = toDateKey(endPrev);

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const dailyMap = new Map<string, DailySpendBar>();
  const dailyBars: DailySpendBar[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(startCurrent, i);
    const key = toDateKey(d);
    const bar: DailySpendBar = {
      dateKey: key,
      weekdayShort: SHORT_WEEKDAYS[d.getDay()],
      dayNumber: String(d.getDate()),
      expense: 0,
      income: 0,
      isToday: key === todayKey,
    };
    dailyMap.set(key, bar);
    dailyBars.push(bar);
  }

  let totalExpense = 0;
  let prevExpense = 0;
  let totalIncome = 0;
  let prevIncome = 0;
  let txCount = 0;
  let expenseCount = 0;

  const catTotals = new Map<string, { name: string; amount: number }>();
  let biggestExpense: WeeklyDigestResult['biggestExpense'] = null;

  for (const tx of transactions) {
    if (tx.date >= startCurrentKey && tx.date <= todayKey) {
      txCount += 1;
      const bar = dailyMap.get(tx.date);
      if (tx.type === 'expense') {
        totalExpense += tx.amount;
        expenseCount += 1;
        if (bar) bar.expense += tx.amount;
        const catName =
          categoryMap.get(tx.categoryId) ?? tx.categoryName ?? 'Sin categoría';
        const key = tx.categoryId || catName;
        const entry = catTotals.get(key) ?? { name: catName, amount: 0 };
        entry.amount += tx.amount;
        catTotals.set(key, entry);

        if (!biggestExpense || tx.amount > biggestExpense.amount) {
          biggestExpense = {
            description: tx.description,
            amount: tx.amount,
            date: tx.date,
            categoryName: catName,
          };
        }
      } else if (tx.type === 'income') {
        totalIncome += tx.amount;
        if (bar) bar.income += tx.amount;
      }
    } else if (tx.date >= startPrevKey && tx.date <= endPrevKey) {
      if (tx.type === 'expense') prevExpense += tx.amount;
      else if (tx.type === 'income') prevIncome += tx.amount;
    }
  }

  const expenseDeltaCOP = totalExpense - prevExpense;
  const expenseDeltaPct =
    prevExpense > 0
      ? Math.round(((totalExpense - prevExpense) / prevExpense) * 100)
      : null;

  let topCategory: WeeklyDigestResult['topCategory'] = null;
  if (catTotals.size > 0 && totalExpense > 0) {
    const sorted = Array.from(catTotals.values()).sort(
      (a, b) => b.amount - a.amount,
    );
    topCategory = {
      name: sorted[0].name,
      amount: sorted[0].amount,
      sharePct: Math.round((sorted[0].amount / totalExpense) * 100),
    };
  }

  const rangeFmt = new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
  });
  const rangeLabel = `${rangeFmt.format(startCurrent)} – ${rangeFmt.format(todayDate)}`;

  let insightText =
    'Aún no registras gastos en los últimos 7 días. Registra tus movimientos para ver tu ritmo semanal.';
  if (totalExpense > 0) {
    if (expenseDeltaPct !== null) {
      if (expenseDeltaPct <= -10) {
        insightText = `Excelente control: gastaste ${Math.abs(expenseDeltaPct)}% menos que la semana anterior (${formatCOP(Math.abs(expenseDeltaCOP))} de ahorro).`;
      } else if (expenseDeltaPct >= 15) {
        insightText = `Tus gastos subieron ${expenseDeltaPct}% frente a los 7 días previos${topCategory ? `, impulsados principalmente por ${topCategory.name} (${topCategory.sharePct}%)` : ''}.`;
      } else {
        insightText = `Tu ritmo de gasto se mantiene estable (${expenseDeltaPct >= 0 ? '+' : ''}${expenseDeltaPct}% vs. la semana anterior)${topCategory ? `, con ${topCategory.name} como categoría principal` : ''}.`;
      }
    } else if (topCategory) {
      insightText = `Tu mayor desembolso de la semana fue en ${topCategory.name} (${topCategory.sharePct}% del gasto total).`;
    }
  }

  return {
    rangeLabel,
    startDateKey: startCurrentKey,
    endDateKey: todayKey,
    totalExpense,
    prevExpense,
    expenseDeltaCOP,
    expenseDeltaPct,
    totalIncome,
    prevIncome,
    netFlow: totalIncome - totalExpense,
    txCount,
    expenseCount,
    topCategory,
    biggestExpense,
    dailyBars,
    insightText,
  };
}

export type SmartAlertSeverity = 'urgent' | 'warning' | 'info';
export type SmartAlertKind =
  | 'credit_card'
  | 'recurring'
  | 'budget'
  | 'debt'
  | 'receivable';

export interface SmartAlertItem {
  id: string;
  severity: SmartAlertSeverity;
  kind: SmartAlertKind;
  title: string;
  detail: string;
  amountCOP: number;
  daysDelta: number | null; // negative = overdue, 0 = today, positive = upcoming
  targetSection: WorkspaceSection;
  actionLabel: string;
}

export interface ComputeSmartAlertsParams {
  accounts: FinancialAccount[];
  recurringExpenses: RecurringExpense[];
  debts: Debt[];
  receivables: Receivable[];
  budgets: CategoryBudget[];
  transactions: Transaction[];
  categories: Category[];
  usdToCopRate: number;
  prefs: AlertPreferences;
}

function formatDueTiming(daysDelta: number): string {
  if (daysDelta < -1) return `Vencido hace ${Math.abs(daysDelta)} días`;
  if (daysDelta === -1) return 'Venció ayer';
  if (daysDelta === 0) return 'Vence hoy';
  if (daysDelta === 1) return 'Vence mañana';
  return `En ${daysDelta} días`;
}

export function computeSmartAlerts({
  accounts,
  recurringExpenses,
  debts,
  receivables,
  budgets,
  transactions,
  categories,
  usdToCopRate,
  prefs,
}: ComputeSmartAlertsParams): SmartAlertItem[] {
  const todayKey = getTodayDateKey();
  const currentMonthKey = getCurrentMonthKey();
  const alerts: SmartAlertItem[] = [];
  const lead = prefs.leadDays;

  // 1. Credit cards: payment due dates & statement cut dates
  if (prefs.alertCreditCards) {
    for (const acc of accounts) {
      if (acc.kind !== 'credit_card') continue;
      const balanceCOP =
        acc.currency === 'USD'
          ? Math.round(acc.balance * usdToCopRate)
          : Math.round(acc.balance);

      if (acc.paymentDueDay >= 1 && acc.paymentDueDay <= 31 && balanceCOP > 0) {
        const dueKey = nextOccurrenceDateKey(todayKey, acc.paymentDueDay, 3);
        const delta = diffDays(todayKey, dueKey);
        if (delta <= lead) {
          alerts.push({
            id: `cc-due-${acc.id}`,
            severity: delta <= 2 ? 'urgent' : 'warning',
            kind: 'credit_card',
            title: `Pago límite: ${acc.name}`,
            detail: `${formatDueTiming(delta)} (día ${acc.paymentDueDay}) · Evita intereses de mora.`,
            amountCOP: balanceCOP,
            daysDelta: delta,
            targetSection: 'calendar',
            actionLabel: 'Ver calendario',
          });
        }
      }

      if (acc.statementDay >= 1 && acc.statementDay <= 31) {
        const cutKey = nextOccurrenceDateKey(todayKey, acc.statementDay, 0);
        const delta = diffDays(todayKey, cutKey);
        if (delta >= 0 && delta <= Math.min(2, lead)) {
          alerts.push({
            id: `cc-cut-${acc.id}`,
            severity: 'info',
            kind: 'credit_card',
            title: `Fecha de corte: ${acc.name}`,
            detail:
              delta === 0
                ? 'Hoy cierra el extracto. Las compras desde mañana pasan al próximo ciclo.'
                : `Corte en ${delta} ${delta === 1 ? 'día' : 'días'} (día ${acc.statementDay}).`,
            amountCOP: balanceCOP,
            daysDelta: delta,
            targetSection: 'accounts',
            actionLabel: 'Ver tarjeta',
          });
        }
      }
    }
  }

  // 2. Recurring expenses due soon or overdue this month
  if (prefs.alertRecurring) {
    for (const rec of recurringExpenses) {
      if (!rec.active) continue;
      if (rec.lastPaidMonth === currentMonthKey) continue;
      if (rec.billingDay < 1 || rec.billingDay > 31) continue;

      const dueKey = nextOccurrenceDateKey(todayKey, rec.billingDay, 5);
      const delta = diffDays(todayKey, dueKey);
      if (delta <= lead) {
        alerts.push({
          id: `rec-${rec.id}`,
          severity: delta <= 1 ? 'urgent' : 'warning',
          kind: 'recurring',
          title: rec.name,
          detail: `${formatDueTiming(delta)}${rec.autoDebit ? ' · Débito automático' : ' · Pago manual'}${rec.provider ? ` · ${rec.provider}` : ''}`,
          amountCOP: Math.round(rec.amount),
          daysDelta: delta,
          targetSection: 'recurring',
          actionLabel: 'Ir a recurrentes',
        });
      }
    }
  }

  // 3. Category budgets approaching or exceeding monthly limit
  if (prefs.alertBudgets && budgets.length > 0) {
    const monthSpendByCat = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.monthKey !== currentMonthKey) continue;
      monthSpendByCat.set(
        tx.categoryId,
        (monthSpendByCat.get(tx.categoryId) ?? 0) + tx.amount,
      );
    }
    const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));

    for (const budget of budgets) {
      if (budget.monthlyLimit <= 0) continue;
      const spent = monthSpendByCat.get(budget.categoryId) ?? 0;
      const pct = Math.round((spent / budget.monthlyLimit) * 100);
      if (pct >= budget.alertThresholdPct) {
        const catName =
          categoryNameMap.get(budget.categoryId) ?? budget.categoryName;
        const exceeded = spent > budget.monthlyLimit;
        alerts.push({
          id: `budget-${budget.id}`,
          severity: exceeded ? 'urgent' : 'warning',
          kind: 'budget',
          title: exceeded
            ? `Presupuesto excedido: ${catName}`
            : `Presupuesto al ${pct}%: ${catName}`,
          detail: exceeded
            ? `Te pasaste por ${formatCOP(spent - budget.monthlyLimit)} sobre el tope de ${formatCOP(budget.monthlyLimit)}.`
            : `Has consumido ${formatCOP(spent)} de ${formatCOP(budget.monthlyLimit)} este mes.`,
          amountCOP: spent,
          daysDelta: null,
          targetSection: 'budgets',
          actionLabel: 'Revisar tope',
        });
      }
    }
  }

  // 4. Personal debts due soon or overdue
  if (prefs.alertDebts) {
    for (const debt of debts) {
      if (debt.status !== 'active' || !debt.dueDate) continue;
      const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
      if (remaining <= 0) continue;
      const delta = diffDays(todayKey, debt.dueDate);
      if (delta <= lead) {
        alerts.push({
          id: `debt-${debt.id}`,
          severity: delta <= 1 ? 'urgent' : 'warning',
          kind: 'debt',
          title: `Vencimiento de deuda: ${debt.title}`,
          detail: `${formatDueTiming(delta)}${debt.creditor ? ` · Acreedor: ${debt.creditor}` : ''}`,
          amountCOP: remaining,
          daysDelta: delta,
          targetSection: 'debts',
          actionLabel: 'Ver deudas',
        });
      }
    }
  }

  // 5. Pending receivables ("Me deben") due soon or overdue
  if (prefs.alertReceivables) {
    for (const rec of receivables) {
      if (rec.status !== 'pending' || !rec.dueDate) continue;
      const remaining = Math.max(0, rec.totalAmount - rec.collectedAmount);
      if (remaining <= 0) continue;
      const delta = diffDays(todayKey, rec.dueDate);
      if (delta <= lead) {
        alerts.push({
          id: `recv-${rec.id}`,
          severity: delta < 0 ? 'warning' : 'info',
          kind: 'receivable',
          title: `Cobro pendiente: ${rec.personName}`,
          detail: `${formatDueTiming(delta)} · ${rec.title}`,
          amountCOP: remaining,
          daysDelta: delta,
          targetSection: 'debts',
          actionLabel: 'Ir a Me deben',
        });
      }
    }
  }

  const severityRank: Record<SmartAlertSeverity, number> = {
    urgent: 0,
    warning: 1,
    info: 2,
  };

  alerts.sort((a, b) => {
    const sDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sDiff !== 0) return sDiff;
    const da = a.daysDelta ?? 99;
    const db = b.daysDelta ?? 99;
    if (da !== db) return da - db;
    return b.amountCOP - a.amountCOP;
  });

  return alerts;
}
