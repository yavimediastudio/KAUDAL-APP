import { motion } from 'motion/react';

interface ProgressRingChartProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  accentColor?: string;
  trackColor?: string;
  label?: string;
  ariaLabel: string;
}

export function ProgressRingChart({
  percentage,
  size = 112,
  strokeWidth = 10,
  accentColor = '#1B4D3E',
  trackColor = '#EFEAE1',
  label,
  ariaLabel,
}: ProgressRingChartProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const center = size / 2;
  const radius = center - strokeWidth / 2 - 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        role="img"
        aria-label={ariaLabel}
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={accentColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="num-tabular text-lg font-semibold text-[#1C1917] leading-none">
          {clamped}%
        </span>
        {label && (
          <span className="text-[10px] text-[#8C847A] mt-1 leading-tight">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
