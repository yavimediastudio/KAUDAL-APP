import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatMonthLabel,
  getCurrentMonthKey,
  shiftMonthKey,
} from '../utils/format';

interface MonthNavigatorProps {
  monthKey: string;
  onChangeMonth: (nextMonthKey: string) => void;
}

export function MonthNavigator({
  monthKey,
  onChangeMonth,
}: MonthNavigatorProps) {
  const currentMonth = getCurrentMonthKey();
  const isCurrent = monthKey === currentMonth;

  return (
    <div className="flex items-center gap-2">
      <div className="inline-flex items-center bg-white border border-[#E5DFD5] rounded-lg">
        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
          aria-label="Mes anterior"
          className="h-10 w-10 inline-flex items-center justify-center text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] rounded-l-lg transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <span className="px-3 text-sm font-medium text-[#1C1917] min-w-[144px] text-center whitespace-nowrap">
          {formatMonthLabel(monthKey)}
        </span>

        <button
          type="button"
          onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
          aria-label="Mes siguiente"
          className="h-10 w-10 inline-flex items-center justify-center text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] rounded-r-lg transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {!isCurrent && (
        <button
          type="button"
          onClick={() => onChangeMonth(currentMonth)}
          className="px-3 h-10 text-xs font-medium text-[#1B4D3E] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Mes actual
        </button>
      )}
    </div>
  );
}
