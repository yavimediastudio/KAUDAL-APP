import { motion } from 'motion/react';
import { useState } from 'react';
import { formatCOP } from '../../utils/format';

export interface ProportionalSegment {
  id: string;
  label: string;
  value: number;
  color: string;
  meta?: string;
}

interface ProportionalBarChartProps {
  segments: ProportionalSegment[];
  onSelectSegment?: (segment: ProportionalSegment) => void;
  activeId?: string | null;
  height?: number;
  formatValue?: (val: number) => string;
}

export function ProportionalBarChart({
  segments,
  onSelectSegment,
  activeId = null,
  height = 14,
  formatValue = (v) => formatCOP(v),
}: ProportionalBarChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  if (total <= 0) {
    return (
      <div
        className="w-full rounded-full bg-[#EFEAE1]"
        style={{ height }}
        aria-hidden="true"
      />
    );
  }

  const effectiveActive = hoveredId ?? activeId;
  const activeSegment =
    segments.find((s) => s.id === effectiveActive) ?? null;

  return (
    <div className="space-y-2.5" onMouseLeave={() => setHoveredId(null)}>
      <div
        className="w-full flex items-stretch gap-1 rounded-full overflow-hidden bg-[#EFEAE1] p-0.5"
        style={{ height: height + 4 }}
      >
        {segments
          .filter((s) => s.value > 0)
          .map((seg) => {
            const pct = (seg.value / total) * 100;
            const isHighlighted = effectiveActive === seg.id;
            const isDimmed = effectiveActive !== null && !isHighlighted;

            return (
              <motion.button
                key={seg.id}
                type="button"
                onClick={() => onSelectSegment?.(seg)}
                onMouseEnter={() => setHoveredId(seg.id)}
                onFocus={() => setHoveredId(seg.id)}
                onBlur={() => setHoveredId(null)}
                initial={{ flexGrow: 0, opacity: 0.4 }}
                animate={{
                  flexGrow: Math.max(pct, 3),
                  opacity: isDimmed ? 0.42 : 1,
                }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                style={{ backgroundColor: seg.color, flexBasis: 0 }}
                aria-label={`${seg.label}: ${formatValue(seg.value)} (${Math.round(pct)}%)`}
                className={`h-full rounded-full transition-opacity ${
                  onSelectSegment ? 'cursor-pointer' : 'cursor-default'
                }`}
              />
            );
          })}
      </div>

      {/* Inline interactive legend / readout */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            const isHighlighted = effectiveActive === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => onSelectSegment?.(seg)}
                onMouseEnter={() => setHoveredId(seg.id)}
                className={`inline-flex items-center gap-1.5 transition-colors ${
                  onSelectSegment ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isHighlighted
                    ? 'text-[#1C1917] font-medium'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span>{seg.label}</span>
                <span className="num-tabular text-[#8C847A]">{pct}%</span>
              </button>
            );
          })}
        </div>

        {activeSegment && (
          <span className="num-tabular text-xs font-medium text-[#1C1917]">
            {activeSegment.label}: {formatValue(activeSegment.value)}
            {activeSegment.meta ? ` · ${activeSegment.meta}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
