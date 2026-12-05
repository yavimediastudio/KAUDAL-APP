import { formatMonthLabel, formatShortDate, getTodayDateKey, shiftMonthKey } from './format';

export type PeriodMode = 'day' | 'week' | 'month' | '3m' | '6m' | '1y';

export interface PeriodSelection {
  mode: PeriodMode;
  /** ISO date YYYY-MM-DD anchoring the active period */
  anchorDate: string;
}

export interface PeriodBounds {
  mode: PeriodMode;
  startDate: string;
  endDate: string;
  label: string;
  shortLabel: string;
  comparisonLabel: string;
  previousPeriod: PeriodSelection;
  isCurrent: boolean;
  dayCount: number;
}

export const PERIOD_MODE_OPTIONS: ReadonlyArray<{
  id: PeriodMode;
  label: string;
  shortLabel: string;
}> = [
  { id: 'day', label: 'Día', shortLabel: 'Día' },
  { id: 'week', label: 'Semana', shortLabel: 'Sem' },
  { id: 'month', label: 'Mes', shortLabel: 'Mes' },
  { id: '3m', label: '3M', shortLabel: '3M' },
  { id: '6m', label: '6M', shortLabel: '6M' },
  { id: '1y', label: 'Año', shortLabel: 'Año' },
];

const SHORT_WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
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

export function createDefaultPeriod(mode: PeriodMode = 'month'): PeriodSelection {
  return {
    mode,
    anchorDate: getTodayDateKey(),
  };
}

export function parseDateKey(dateKey: string): Date {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr) || 2026;
  const m = (Number(mStr) || 1) - 1;
  const d = Number(dStr) || 1;
  return new Date(y, m, d, 12, 0, 0, 0);
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey: string, deltaDays: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
}

export function getMonthLastDateKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || 2026;
  const month = Number(mStr) || 1;
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
}

/** Returns the ISO date key (YYYY-MM-DD) for the Monday of the week containing dateKey */
export function getWeekStartMonday(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const dow = d.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diffToMonday);
  return toDateKey(d);
}

export function getWeekdayShort(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return SHORT_WEEKDAYS[d.getDay()] ?? '';
}

export function daysBetweenInclusive(startDate: string, endDate: string): number {
  const s = parseDateKey(startDate);
  const e = parseDateKey(endDate);
  const diffMs = e.getTime() - s.getTime();
  return Math.max(1, Math.round(diffMs / 86_400_000) + 1);
}

function formatMonthSpanLabel(startMonthKey: string, endMonthKey: string): string {
  const [sy, sm] = startMonthKey.split('-');
  const [ey, em] = endMonthKey.split('-');
  const startShort = SHORT_MONTHS[(Number(sm) || 1) - 1] ?? sm;
  const endShort = SHORT_MONTHS[(Number(em) || 1) - 1] ?? em;
  if (sy === ey) {
    return `${startShort} – ${endShort} ${ey}`;
  }
  return `${startShort} ${sy.slice(2)} – ${endShort} ${ey.slice(2)}`;
}

export function shiftPeriod(
  period: PeriodSelection,
  delta: number,
): PeriodSelection {
  const { mode, anchorDate } = period;
  if (mode === 'day') {
    return { mode, anchorDate: addDays(anchorDate, delta) };
  }
  if (mode === 'week') {
    return { mode, anchorDate: addDays(anchorDate, delta * 7) };
  }
  const monthStep =
    mode === '3m' ? 3 : mode === '6m' ? 6 : mode === '1y' ? 12 : 1;
  const nextMonthKey = shiftMonthKey(anchorDate.slice(0, 7), delta * monthStep);
  const today = getTodayDateKey();
  if (nextMonthKey === today.slice(0, 7)) {
    return { mode, anchorDate: today };
  }
  return { mode, anchorDate: `${nextMonthKey}-01` };
}

export function resolvePeriodBounds(period: PeriodSelection): PeriodBounds {
  const today = getTodayDateKey();
  const { mode, anchorDate } = period;

  if (mode === 'day') {
    const weekday = getWeekdayShort(anchorDate);
    const year = anchorDate.slice(0, 4);
    const short = formatShortDate(anchorDate);
    return {
      mode,
      startDate: anchorDate,
      endDate: anchorDate,
      label: `${weekday} ${short} ${year}`,
      shortLabel: anchorDate === today ? 'Hoy' : short,
      comparisonLabel: 'vs. día anterior',
      previousPeriod: { mode: 'day', anchorDate: addDays(anchorDate, -1) },
      isCurrent: anchorDate === today,
      dayCount: 1,
    };
  }

  if (mode === 'week') {
    const startDate = getWeekStartMonday(anchorDate);
    const endDate = addDays(startDate, 6);
    const startYear = startDate.slice(0, 4);
    const endYear = endDate.slice(0, 4);
    const label =
      startYear === endYear
        ? `${formatShortDate(startDate)} – ${formatShortDate(endDate)} ${endYear}`
        : `${formatShortDate(startDate)} ${startYear.slice(2)} – ${formatShortDate(endDate)} ${endYear.slice(2)}`;

    return {
      mode,
      startDate,
      endDate,
      label,
      shortLabel: `Sem ${formatShortDate(startDate)}`,
      comparisonLabel: 'vs. sem. anterior',
      previousPeriod: { mode: 'week', anchorDate: addDays(startDate, -7) },
      isCurrent: today >= startDate && today <= endDate,
      dayCount: 7,
    };
  }

  const endMonthKey = anchorDate.slice(0, 7);
  const endDate = getMonthLastDateKey(endMonthKey);

  if (mode === 'month') {
    const startDate = `${endMonthKey}-01`;
    const fullLabel = formatMonthLabel(endMonthKey);
    return {
      mode,
      startDate,
      endDate,
      label: fullLabel,
      shortLabel: fullLabel.split(' ')[0] ?? fullLabel,
      comparisonLabel: 'vs. mes anterior',
      previousPeriod: shiftPeriod(period, -1),
      isCurrent: endMonthKey === today.slice(0, 7),
      dayCount: daysBetweenInclusive(startDate, endDate),
    };
  }

  const spanMonths = mode === '3m' ? 3 : mode === '6m' ? 6 : 12;
  const startMonthKey = shiftMonthKey(endMonthKey, -(spanMonths - 1));
  const startDate = `${startMonthKey}-01`;

  return {
    mode,
    startDate,
    endDate,
    label: formatMonthSpanLabel(startMonthKey, endMonthKey),
    shortLabel:
      mode === '3m' ? 'Últimos 3M' : mode === '6m' ? 'Últimos 6M' : 'Último año',
    comparisonLabel:
      mode === '3m'
        ? 'vs. 3M anteriores'
        : mode === '6m'
          ? 'vs. 6M anteriores'
          : 'vs. año anterior',
    previousPeriod: shiftPeriod(period, -1),
    isCurrent: endMonthKey === today.slice(0, 7),
    dayCount: daysBetweenInclusive(startDate, endDate),
  };
}

export function isDateInPeriod(dateKey: string, bounds: PeriodBounds): boolean {
  return dateKey >= bounds.startDate && dateKey <= bounds.endDate;
}

export function getPeriodModeTitle(mode: PeriodMode): string {
  switch (mode) {
    case 'day':
      return 'del día';
    case 'week':
      return 'de la semana';
    case 'month':
      return 'del mes';
    case '3m':
      return 'de 3 meses';
    case '6m':
      return 'de 6 meses';
    case '1y':
      return 'del año';
  }
}

export function scaleMonthlyToPeriod(
  monthlyAmountCOP: number,
  mode: PeriodMode,
): {
  amountCOP: number;
  title: string;
  unitSuffix: string;
} {
  switch (mode) {
    case 'day':
      return {
        amountCOP: Math.round(monthlyAmountCOP / 30),
        title: 'Equivalente diario',
        unitSuffix: '/día',
      };
    case 'week':
      return {
        amountCOP: Math.round((monthlyAmountCOP * 12) / 52),
        title: 'Equivalente semanal',
        unitSuffix: '/sem',
      };
    case '3m':
      return {
        amountCOP: Math.round(monthlyAmountCOP * 3),
        title: 'Proyección a 3 meses',
        unitSuffix: '/3M',
      };
    case '6m':
      return {
        amountCOP: Math.round(monthlyAmountCOP * 6),
        title: 'Proyección a 6 meses',
        unitSuffix: '/6M',
      };
    case '1y':
      return {
        amountCOP: Math.round(monthlyAmountCOP * 12),
        title: 'Proyección anual',
        unitSuffix: '/año',
      };
    case 'month':
    default:
      return {
        amountCOP: Math.round(monthlyAmountCOP),
        title: 'Equivalente mensual',
        unitSuffix: '/mes',
      };
  }
}
