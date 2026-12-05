import { motion } from 'motion/react';
import { useId, useMemo } from 'react';

interface SparklineMiniChartProps {
  values: number[];
  strokeColor: string;
  height?: number;
  ariaLabel: string;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function SparklineMiniChart({
  values,
  strokeColor,
  height = 34,
  ariaLabel,
}: SparklineMiniChartProps) {
  const gradId = useId();
  const width = 120;
  const padX = 4;
  const padY = 5;

  const { linePath, areaPath, lastPoint, hasSignal } = useMemo(() => {
    const safeValues = values.length >= 2 ? values : [0, 0];
    const minVal = Math.min(...safeValues);
    const maxVal = Math.max(...safeValues);
    const span = maxVal - minVal;
    const nonZero = safeValues.some((v) => v !== 0);

    const pts = safeValues.map((val, idx) => {
      const x =
        padX + (idx / Math.max(safeValues.length - 1, 1)) * (width - padX * 2);
      const normalized = span > 0 ? (val - minVal) / span : 0.5;
      const y = height - padY - normalized * (height - padY * 2);
      return { x, y };
    });

    const line = buildSmoothPath(pts);
    const first = pts[0];
    const last = pts[pts.length - 1];
    const area = `${line} L ${last.x.toFixed(2)} ${height} L ${first.x.toFixed(2)} ${height} Z`;

    return {
      linePath: line,
      areaPath: area,
      lastPoint: last,
      hasSignal: nonZero,
    };
  }, [values, height]);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor={strokeColor}
            stopOpacity={hasSignal ? 0.2 : 0.06}
          />
          <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
        </linearGradient>
      </defs>

      <path d={areaPath} fill={`url(#${gradId})`} />

      <motion.path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={hasSignal ? 2 : 1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={hasSignal ? 0.9 : 0.35}
        initial={{ pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      />

      {hasSignal && lastPoint && (
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r={2.8}
          fill="#FFFFFF"
          stroke={strokeColor}
          strokeWidth={2}
        />
      )}
    </svg>
  );
}
