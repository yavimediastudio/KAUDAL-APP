import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getTodayDateKey } from '../utils/format';
import {
  PERIOD_MODE_OPTIONS,
  resolvePeriodBounds,
  shiftPeriod,
  type PeriodMode,
  type PeriodSelection,
} from '../utils/periodFilter';

interface PeriodNavigatorProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  /** Optional "Todo" toggle for ledger views like Movimientos */
  allowAllTime?: boolean;
  allTimeActive?: boolean;
  onChangeAllTime?: (allTime: boolean) => void;
  /** Compact layout for secondary headers */
  compact?: boolean;
}

export function PeriodNavigator({
  period,
  onChangePeriod,
  allowAllTime = false,
  allTimeActive = false,
  onChangeAllTime,
  compact = false,
}: PeriodNavigatorProps) {
  const bounds = resolvePeriodBounds(period);

  const handleSelectMode = (mode: PeriodMode) => {
    if (allTimeActive && onChangeAllTime) {
      onChangeAllTime(false);
    }
    if (period.mode === mode) return;
    onChangePeriod({
      mode,
      anchorDate: period.anchorDate,
    });
  };

  const handleStep = (delta: -1 | 1) => {
    if (allTimeActive && onChangeAllTime) {
      onChangeAllTime(false);
    }
    onChangePeriod(shiftPeriod(period, delta));
  };

  const handleJumpToday = () => {
    if (allTimeActive && onChangeAllTime) {
      onChangeAllTime(false);
    }
    onChangePeriod({
      mode: period.mode,
      anchorDate: getTodayDateKey(),
    });
  };

  const prevAriaLabel =
    period.mode === 'day'
      ? 'Día anterior'
      : period.mode === 'week'
        ? 'Semana anterior'
        : period.mode === 'month'
          ? 'Mes anterior'
          : 'Período anterior';

  const nextAriaLabel =
    period.mode === 'day'
      ? 'Día siguiente'
      : period.mode === 'week'
        ? 'Semana siguiente'
        : period.mode === 'month'
          ? 'Mes siguiente'
          : 'Período siguiente';

  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${compact ? '' : 'sm:justify-end'}`}
      aria-label="Selector global de período"
    >
      {/* Segmented Mode Selector: Día · Semana · Mes · 3M · 6M · Año (+ Todo) */}
      <div
        role="tablist"
        aria-label="Tipo de período"
        className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg max-w-full overflow-x-auto"
      >
        {PERIOD_MODE_OPTIONS.map((opt) => {
          const active = !allTimeActive && period.mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectMode(opt.id)}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}

        {allowAllTime && onChangeAllTime && (
          <button
            type="button"
            role="tab"
            aria-selected={allTimeActive}
            onClick={() => onChangeAllTime(true)}
            className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
              allTimeActive
                ? 'bg-white text-[#1C1917] shadow-xs'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            Todo
          </button>
        )}
      </div>

      {/* Date Range Stepper */}
      {!allTimeActive && (
        <div className="inline-flex items-center gap-1.5">
          <div className="inline-flex items-center bg-white border border-[#E5DFD5] rounded-lg h-10 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label={prevAriaLabel}
              className="h-10 w-9 inline-flex items-center justify-center text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] rounded-l-lg transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-xs sm:text-sm font-medium text-[#1C1917] min-w-[132px] text-center whitespace-nowrap num-tabular">
              {bounds.label}
            </span>
            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label={nextAriaLabel}
              className="h-10 w-9 inline-flex items-center justify-center text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] rounded-r-lg transition-colors cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!bounds.isCurrent && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="h-10 px-3 text-xs font-medium text-[#1B4D3E] bg-white border border-[#E5DFD5] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Hoy
            </button>
          )}
        </div>
      )}
    </div>
  );
}
