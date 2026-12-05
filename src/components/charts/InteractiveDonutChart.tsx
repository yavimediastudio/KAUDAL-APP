import { motion } from 'motion/react';
import { useMemo } from 'react';
import { formatCOP } from '../../utils/format';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  percentage: number;
  color: string;
  secondaryLabel?: string;
}

export type CircularChartVariant = 'donut' | 'pie';

interface InteractiveDonutChartProps {
  slices: DonutSlice[];
  totalValue: number;
  totalLabel: string;
  activeId: string | null;
  onHoverChange: (id: string | null) => void;
  onSelectSlice?: (slice: DonutSlice) => void;
  size?: number;
  thickness?: number;
  variant?: CircularChartVariant;
  formatValue?: (val: number) => string;
}

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieWedge(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${cx.toFixed(2)} ${cy.toFixed(2)}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function InteractiveDonutChart({
  slices,
  totalValue,
  totalLabel,
  activeId,
  onHoverChange,
  onSelectSlice,
  size = 216,
  thickness = 28,
  variant = 'donut',
  formatValue = (v) => formatCOP(v),
}: InteractiveDonutChartProps) {
  const center = size / 2;
  const donutRadius = center - thickness / 2 - 10;
  const pieRadius = center - 12;
  const circumference = 2 * Math.PI * donutRadius;

  const segments = useMemo(() => {
    const positiveSlices = slices.filter((s) => s.value > 0);
    const total = positiveSlices.reduce((sum, s) => sum + s.value, 0);
    if (total <= 0) return [];

    const gapPx = positiveSlices.length > 1 ? 3 : 0;
    let cumulativeFraction = 0;

    return positiveSlices.map((slice) => {
      const fraction = slice.value / total;
      const rawLength = fraction * circumference;
      const visibleLength = Math.max(rawLength - gapPx, 2);
      const startAngle = cumulativeFraction * 360 - 90;
      const sweepAngle = fraction * 360;
      const endAngle = startAngle + sweepAngle;
      const midAngle = startAngle + sweepAngle / 2;
      cumulativeFraction += fraction;

      const midRad = (midAngle * Math.PI) / 180;
      const offsetX = Math.cos(midRad) * 7;
      const offsetY = Math.sin(midRad) * 7;
      const labelPos = polarToCartesian(center, center, pieRadius * 0.62, midAngle);

      return {
        slice,
        fraction,
        visibleLength,
        startAngle,
        endAngle,
        midAngle,
        offsetX,
        offsetY,
        labelPos,
        isFullCircle: positiveSlices.length === 1 || fraction >= 0.9999,
      };
    });
  }, [slices, circumference, center, pieRadius]);

  const activeSlice = useMemo(
    () => slices.find((s) => s.id === activeId) ?? null,
    [slices, activeId],
  );

  if (variant === 'pie') {
    return (
      <div
        className="relative flex flex-col items-center justify-center shrink-0 mx-auto"
        style={{ width: size }}
        onMouseLeave={() => onHoverChange(null)}
      >
        {/* Floating Tooltip when a slice is hovered/focused */}
        {activeSlice && (
          <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 bg-[#1C1917] text-[#FAF8F5] rounded-xl px-3 py-2 shadow-lg border border-[#332E29] text-xs whitespace-nowrap">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: activeSlice.color }}
                aria-hidden="true"
              />
              <span className="font-medium">{activeSlice.label}</span>
              <span className="num-tabular text-[#A8D5BA] font-semibold">
                {activeSlice.percentage}%
              </span>
            </div>
            <p className="num-tabular font-semibold text-white mt-0.5 pl-4">
              {formatValue(activeSlice.value)}
              {activeSlice.secondaryLabel ? (
                <span className="font-normal text-[#B8B0A6]">
                  {' '}
                  · {activeSlice.secondaryLabel}
                </span>
              ) : null}
            </p>
          </div>
        )}

        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="overflow-visible select-none"
          role="img"
          aria-label={`Gráfico de torta: ${totalLabel}`}
        >
          {segments.length === 0 ? (
            <circle
              cx={center}
              cy={center}
              r={pieRadius}
              fill="#F1ECE3"
              stroke="#E5DFD5"
              strokeWidth={1}
            />
          ) : (
            segments.map((seg) => {
              const isActive = activeId === seg.slice.id;
              const isDimmed = activeId !== null && !isActive;

              const commonProps = {
                fill: seg.slice.color,
                stroke: '#FFFFFF',
                strokeWidth: segments.length > 1 ? 2.25 : 0,
                strokeLinejoin: 'round' as const,
                className: onSelectSlice ? 'cursor-pointer' : 'cursor-default',
                onMouseEnter: () => onHoverChange(seg.slice.id),
                onFocus: () => onHoverChange(seg.slice.id),
                onBlur: () => onHoverChange(null),
                onClick: () => {
                  if (onSelectSlice) onSelectSlice(seg.slice);
                },
                role: onSelectSlice ? 'button' : undefined,
                tabIndex: onSelectSlice ? 0 : undefined,
                'aria-label': `${seg.slice.label}: ${formatValue(seg.slice.value)} (${seg.slice.percentage}%)`,
                onKeyDown: (e: React.KeyboardEvent) => {
                  if (onSelectSlice && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectSlice(seg.slice);
                  }
                },
              };

              return (
                <motion.g
                  key={seg.slice.id}
                  initial={{ scale: 0.9, opacity: 0.25, x: 0, y: 0 }}
                  animate={{
                    scale: 1,
                    opacity: isDimmed ? 0.42 : 1,
                    x: isActive && !seg.isFullCircle ? seg.offsetX : 0,
                    y: isActive && !seg.isFullCircle ? seg.offsetY : 0,
                  }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: `${center}px ${center}px` }}
                >
                  {seg.isFullCircle ? (
                    <circle
                      cx={center}
                      cy={center}
                      r={pieRadius}
                      {...commonProps}
                    />
                  ) : (
                    <path
                      d={describePieWedge(
                        center,
                        center,
                        pieRadius,
                        seg.startAngle,
                        seg.endAngle,
                      )}
                      {...commonProps}
                    />
                  )}

                  {seg.slice.percentage >= 8 && (
                    <text
                      x={seg.isFullCircle ? center : seg.labelPos.x}
                      y={seg.isFullCircle ? center + 4 : seg.labelPos.y + 4}
                      textAnchor="middle"
                      className="pointer-events-none fill-white text-[11px] font-semibold num-tabular"
                      style={{
                        textShadow: '0 1px 2px rgba(28, 25, 23, 0.45)',
                      }}
                    >
                      {seg.slice.percentage}%
                    </text>
                  )}
                </motion.g>
              );
            })
          )}
        </svg>

        {/* Compact Total Caption Below Pie */}
        <div className="mt-1 text-center">
          <p className="text-[11px] text-[#8C847A] leading-tight">
            {activeSlice ? activeSlice.label : totalLabel}
          </p>
          <p className="num-tabular text-sm font-semibold text-[#1C1917] leading-tight mt-0.5">
            {formatValue(activeSlice ? activeSlice.value : totalValue)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex items-center justify-center shrink-0 mx-auto"
      style={{ width: size, height: size }}
      onMouseLeave={() => onHoverChange(null)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible select-none"
        role="img"
        aria-label={`Gráfico circular: ${totalLabel}`}
      >
        {/* Subtle base track */}
        <circle
          cx={center}
          cy={center}
          r={donutRadius}
          fill="none"
          stroke="#F1ECE3"
          strokeWidth={thickness}
        />

        {segments.map(({ slice, visibleLength, startAngle }) => {
          const isActive = activeId === slice.id;
          const isDimmed = activeId !== null && !isActive;

          return (
            <motion.circle
              key={slice.id}
              cx={center}
              cy={center}
              r={donutRadius}
              fill="none"
              stroke={slice.color}
              strokeWidth={isActive ? thickness + 5 : thickness}
              strokeLinecap="butt"
              strokeDasharray={`${visibleLength} ${circumference}`}
              transform={`rotate(${startAngle} ${center} ${center})`}
              initial={{
                strokeDashoffset: visibleLength,
                opacity: 0.3,
                strokeWidth: thickness,
              }}
              animate={{
                strokeDashoffset: 0,
                opacity: isDimmed ? 0.35 : 1,
                strokeWidth: isActive ? thickness + 5 : thickness,
              }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className={onSelectSlice ? 'cursor-pointer' : 'cursor-default'}
              onMouseEnter={() => onHoverChange(slice.id)}
              onFocus={() => onHoverChange(slice.id)}
              onBlur={() => onHoverChange(null)}
              onClick={() => {
                if (onSelectSlice) onSelectSlice(slice);
              }}
              role={onSelectSlice ? 'button' : undefined}
              tabIndex={onSelectSlice ? 0 : undefined}
              aria-label={`${slice.label}: ${formatValue(slice.value)} (${slice.percentage}%)`}
              onKeyDown={(e) => {
                if (onSelectSlice && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectSlice(slice);
                }
              }}
            />
          );
        })}
      </svg>

      {/* Dynamic Center Readout */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        {activeSlice ? (
          <>
            <span
              className="w-2.5 h-2.5 rounded-[3px] mb-1.5"
              style={{ backgroundColor: activeSlice.color }}
              aria-hidden="true"
            />
            <p className="text-[11px] font-medium text-[#6B645C] leading-tight line-clamp-2 max-w-[120px]">
              {activeSlice.label}
            </p>
            <p className="num-tabular text-sm font-semibold text-[#1C1917] mt-1 leading-none">
              {formatValue(activeSlice.value)}
            </p>
            <p className="num-tabular text-[11px] font-medium text-[#1B4D3E] mt-1">
              {activeSlice.percentage}%
              {activeSlice.secondaryLabel ? ` · ${activeSlice.secondaryLabel}` : ''}
            </p>
          </>
        ) : (
          <>
            <p className="text-[11px] font-medium text-[#8C847A] leading-tight">
              {totalLabel}
            </p>
            <p className="num-tabular text-base font-semibold text-[#1C1917] mt-1 leading-tight">
              {formatValue(totalValue)}
            </p>
            {segments.length > 0 && (
              <p className="text-[10px] text-[#8C847A] mt-1">
                {segments.length}{' '}
                {segments.length === 1 ? 'rubro' : 'rubros'}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
