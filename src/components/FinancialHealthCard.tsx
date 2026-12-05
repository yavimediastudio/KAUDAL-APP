import { ArrowRight } from 'lucide-react';
import type {
  FinancialHealthReport,
  HealthActionTarget,
} from '../utils/financialHealth';

interface FinancialHealthCardProps {
  report: FinancialHealthReport;
  onAction: (target: HealthActionTarget) => void;
}

export function FinancialHealthCard({
  report,
  onAction,
}: FinancialHealthCardProps) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (report.score / 100) * circumference;

  const ringColor =
    report.tierTone === 'excellent'
      ? '#166534'
      : report.tierTone === 'good'
        ? '#1B4D3E'
        : report.tierTone === 'fair'
          ? '#B45309'
          : '#B91C1C';

  const tierTextClass =
    report.tierTone === 'excellent'
      ? 'text-[#166534]'
      : report.tierTone === 'good'
        ? 'text-[#1B4D3E]'
        : report.tierTone === 'fair'
          ? 'text-[#B45309]'
          : 'text-[#B91C1C]';

  return (
    <section
      aria-label="Salud financiera mensual"
      className="surface-card rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-6">
        {/* Left: Score Gauge + Headline */}
        <div className="flex items-center gap-5 lg:w-[340px] shrink-0">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 108 108"
              className="w-28 h-28 -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="#EFEAE1"
                strokeWidth="8"
              />
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-editorial text-3xl font-semibold num-tabular text-[#1C1917] leading-none">
                {report.score}
              </span>
              <span className="text-[10px] font-medium text-[#8C847A] mt-0.5 num-tabular">
                de 100
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#6B645C]">
              Salud financiera ·{' '}
              <span className={`font-semibold ${tierTextClass}`}>
                {report.tierLabel}
              </span>
            </p>
            <h2 className="font-editorial text-xl font-medium text-[#1C1917] leading-tight">
              Puntaje del mes
            </h2>
            <p className="text-xs text-[#6B645C] leading-relaxed">
              {report.summaryLine}
            </p>
          </div>
        </div>

        {/* Right: 4 Pillars Progress Grid */}
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 pt-4 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[#EFEAE1] lg:pl-6">
          {report.pillars.map((pillar) => {
            const pct = Math.round((pillar.score / pillar.maxScore) * 100);
            const barColor =
              pct >= 80 ? '#166534' : pct >= 55 ? '#1B4D3E' : pct >= 35 ? '#B45309' : '#B91C1C';
            return (
              <div key={pillar.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-[#1C1917] truncate">
                    {pillar.label}
                  </span>
                  <span className="num-tabular text-[#6B645C] shrink-0">
                    <span className="font-semibold text-[#1C1917]">
                      {pillar.metricLabel}
                    </span>{' '}
                    · {pillar.score}/{pillar.maxScore}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top 2 Concrete Next-Step Recommendations */}
      {report.tips.length > 0 && (
        <div className="pt-4 border-t border-[#EFEAE1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C847A]">
              Próximos pasos sugeridos
            </p>
            <div className="space-y-1">
              {report.tips.map((tip) => (
                <div
                  key={tip.id}
                  className="flex flex-wrap items-baseline gap-x-2 text-xs text-[#6B645C]"
                >
                  <span>• {tip.text}</span>
                  <button
                    type="button"
                    onClick={() => onAction(tip.actionTarget)}
                    className="inline-flex items-center gap-0.5 font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                  >
                    <span>{tip.actionLabel}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
