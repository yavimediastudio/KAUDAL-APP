import { motion } from 'motion/react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { Transaction } from '../../types/finance';
import {
  buildChartSeriesForPeriod,
  formatCompactCOP,
  getDefaultGroupByForPeriod,
  type ChartGroupBy,
} from '../../utils/chartAnalytics';
import { formatCOP } from '../../utils/format';
import type { PeriodSelection } from '../../utils/periodFilter';

interface CashFlowTrendChartProps {
  transactions: Transaction[];
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
}

const GROUP_BY_OPTIONS: ReadonlyArray<{ key: ChartGroupBy; label: string }> = [
  { key: 'day', label: 'Días' },
  { key: 'week', label: 'Semanas' },
  { key: 'month', label: 'Meses' },
];

export function CashFlowTrendChart({
  transactions,
  period,
  onChangePeriod,
}: CashFlowTrendChartProps) {
  const [groupBy, setGroupBy] = useState<ChartGroupBy>(() =>
    getDefaultGroupByForPeriod(period.mode),
  );
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const incomeGradId = useId();
  const expenseGradId = useId();
  const areaIncGradId = useId();
  const areaExpGradId = useId();

  // Keep chart grouping naturally aligned whenever global period mode changes
  useEffect(() => {
    setGroupBy(getDefaultGroupByForPeriod(period.mode));
    setHoveredIdx(null);
  }, [period.mode]);

  const series = useMemo(
    () => buildChartSeriesForPeriod(transactions, period, groupBy),
    [transactions, period, groupBy],
  );

  const hasAnyData = series.totals.income > 0 || series.totals.expense > 0;

  // Chart viewport geometry
  const W = 680;
  const H = 248;
  const padLeft = 58;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  const barsGeometry = useMemo(() => {
    if (series.kind !== 'bars') return null;
    const buckets = series.buckets;
    const maxVal = Math.max(
      100_000,
      ...buckets.flatMap((d) => [d.income, d.expense, Math.abs(d.net)]),
    );
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
    const niceMax = Math.ceil((maxVal * 1.12) / magnitude) * magnitude;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      value: niceMax * t,
      y: padTop + plotH - t * plotH,
    }));

    const colW = plotW / Math.max(buckets.length, 1);
    const barW = Math.min(20, Math.max(5.5, colW * 0.28));
    const barGap = Math.max(2, Math.min(6, colW * 0.08));

    const items = buckets.map((pt, idx) => {
      const centerX = padLeft + colW * idx + colW / 2;
      const incH = (pt.income / niceMax) * plotH;
      const expH = (pt.expense / niceMax) * plotH;
      const netClamped = Math.max(0, pt.net);
      const netY = padTop + plotH - (netClamped / niceMax) * plotH;

      return {
        pt,
        idx,
        centerX,
        incX: centerX - barW - barGap / 2,
        expX: centerX + barGap / 2,
        incY: padTop + plotH - incH,
        incH,
        expY: padTop + plotH - expH,
        expH,
        netY,
        colLeft: padLeft + colW * idx,
        colW,
        barW,
      };
    });

    const netLinePath = items
      .map(
        (item, i) =>
          `${i === 0 ? 'M' : 'L'} ${item.centerX.toFixed(1)} ${item.netY.toFixed(1)}`,
      )
      .join(' ');

    return { niceMax, yTicks, items, netLinePath };
  }, [series, padLeft, padTop, plotW, plotH]);

  const cumulativeGeometry = useMemo(() => {
    if (series.kind !== 'cumulative') return null;
    const points = series.points;
    const maxVal = Math.max(
      100_000,
      ...points.flatMap((d) => [d.cumIncome, d.cumExpense]),
    );
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
    const niceMax = Math.ceil((maxVal * 1.12) / magnitude) * magnitude;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      value: niceMax * t,
      y: padTop + plotH - t * plotH,
    }));

    const n = Math.max(points.length - 1, 1);
    const pts = points.map((pt, idx) => {
      const x = padLeft + (idx / n) * plotW;
      const incY = padTop + plotH - (pt.cumIncome / niceMax) * plotH;
      const expY = padTop + plotH - (pt.cumExpense / niceMax) * plotH;
      return { pt, idx, x, incY, expY };
    });

    const incLine = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.incY.toFixed(1)}`)
      .join(' ');
    const expLine = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.expY.toFixed(1)}`)
      .join(' ');

    const baselineY = padTop + plotH;
    const firstX = pts[0]?.x ?? padLeft;
    const lastX = pts[pts.length - 1]?.x ?? padLeft + plotW;
    const incArea = `${incLine} L ${lastX.toFixed(1)} ${baselineY} L ${firstX.toFixed(1)} ${baselineY} Z`;
    const expArea = `${expLine} L ${lastX.toFixed(1)} ${baselineY} L ${firstX.toFixed(1)} ${baselineY} Z`;

    return { niceMax, yTicks, pts, incLine, expLine, incArea, expArea };
  }, [series, padLeft, padTop, plotW, plotH]);

  const activeBar =
    barsGeometry && hoveredIdx !== null
      ? (barsGeometry.items[hoveredIdx] ?? null)
      : null;

  const activeDaily =
    cumulativeGeometry && hoveredIdx !== null
      ? (cumulativeGeometry.pts[hoveredIdx] ?? null)
      : null;

  const tooltipLeftPct = useMemo(() => {
    if (activeBar) {
      return Math.min(78, Math.max(22, (activeBar.centerX / W) * 100));
    }
    if (activeDaily) {
      return Math.min(78, Math.max(22, (activeDaily.x / W) * 100));
    }
    return 50;
  }, [activeBar, activeDaily, W]);

  const yTicks =
    series.kind === 'cumulative'
      ? (cumulativeGeometry?.yTicks ?? [])
      : (barsGeometry?.yTicks ?? []);

  return (
    <section
      aria-label="Evolución de ingresos y gastos"
      className="surface-card rounded-xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EFEAE1]">
        <div>
          <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
            Evolución de ingresos y gastos
          </h2>
          <p className="text-xs text-[#6B645C] mt-0.5">
            {series.subtitle} · {series.clickHint}
          </p>
        </div>

        {/* Grouping Granularity Switcher: Días · Semanas · Meses */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-[11px] font-medium text-[#8C847A] hidden sm:inline">
            Agrupar por
          </span>
          <div
            className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg"
            role="tablist"
            aria-label="Agrupación del gráfico"
          >
            {GROUP_BY_OPTIONS.map((opt) => {
              const active = groupBy === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setGroupBy(opt.key);
                    setHoveredIdx(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Period Summary Strip + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-xs">
          <div>
            <span className="text-[#8C847A]">Ingresos vista </span>
            <span className="num-tabular font-semibold text-[#166534]">
              {formatCOP(series.totals.income)}
            </span>
          </div>
          <div>
            <span className="text-[#8C847A]">Gastos vista </span>
            <span className="num-tabular font-semibold text-[#B91C1C]">
              {formatCOP(series.totals.expense)}
            </span>
          </div>
          <div>
            <span className="text-[#8C847A]">Flujo neto </span>
            <span
              className={`num-tabular font-semibold ${
                series.totals.net > 0
                  ? 'text-[#166534]'
                  : series.totals.net < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(series.totals.net, {
                showSign: series.totals.net !== 0,
              })}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[11px] text-[#6B645C]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[2px] bg-[#1B4D3E]"
              aria-hidden="true"
            />
            Ingresos
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[2px] bg-[#C85A4B]"
              aria-hidden="true"
            />
            Gastos
          </span>
          {series.kind === 'bars' && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-[2px] bg-[#1C1917]"
                aria-hidden="true"
              />
              Superávit
            </span>
          )}
        </div>
      </div>

      {/* Chart Canvas */}
      {!hasAnyData ? (
        <div className="py-12 text-center border border-dashed border-[#E5DFD5] rounded-xl bg-[#FAF8F5]/60">
          <p className="text-sm font-medium text-[#1C1917]">
            Sin movimientos en esta vista
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            Registra ingresos o gastos, o cambia la agrupación a Semanas o Meses para ver tu historial.
          </p>
        </div>
      ) : (
        <div
          className="relative select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Floating Interactive Tooltip */}
          {(activeBar || activeDaily) && (
            <div
              className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 bg-[#1C1917] text-[#FAF8F5] rounded-xl px-3.5 py-2.5 shadow-lg border border-[#332E29] text-xs min-w-[192px] transition-all duration-150"
              style={{ left: `${tooltipLeftPct}%` }}
            >
              {activeBar ? (
                <>
                  <p className="font-medium text-[#FAF8F5] mb-1.5 flex items-center justify-between gap-3">
                    <span>{activeBar.pt.fullLabel}</span>
                    {activeBar.pt.savingsRate !== null && (
                      <span className="num-tabular text-[11px] text-[#A8D5BA]">
                        {activeBar.pt.savingsRate}% ahorro
                      </span>
                    )}
                  </p>
                  <div className="space-y-1 num-tabular">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#B8B0A6]">Ingresos</span>
                      <span className="text-[#86EFAC]">
                        {formatCOP(activeBar.pt.income)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#B8B0A6]">Gastos</span>
                      <span className="text-[#FCA5A5]">
                        {formatCOP(activeBar.pt.expense)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 pt-1 border-t border-[#332E29]">
                      <span className="text-[#D6CEC2]">Neto</span>
                      <span className="font-semibold text-white">
                        {formatCOP(activeBar.pt.net, {
                          showSign: activeBar.pt.net !== 0,
                        })}
                      </span>
                    </div>
                  </div>
                </>
              ) : activeDaily ? (
                <>
                  <p className="font-medium text-[#FAF8F5] mb-1.5">
                    {activeDaily.pt.fullLabel}
                  </p>
                  <div className="space-y-1 num-tabular">
                    {(activeDaily.pt.dailyIncome > 0 ||
                      activeDaily.pt.dailyExpense > 0) && (
                      <div className="pb-1 mb-1 border-b border-[#332E29] space-y-0.5 text-[11px]">
                        {activeDaily.pt.dailyIncome > 0 && (
                          <div className="flex justify-between gap-4">
                            <span className="text-[#B8B0A6]">Ese día (+)</span>
                            <span className="text-[#86EFAC]">
                              {formatCOP(activeDaily.pt.dailyIncome)}
                            </span>
                          </div>
                        )}
                        {activeDaily.pt.dailyExpense > 0 && (
                          <div className="flex justify-between gap-4">
                            <span className="text-[#B8B0A6]">Ese día (−)</span>
                            <span className="text-[#FCA5A5]">
                              {formatCOP(activeDaily.pt.dailyExpense)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex justify-between gap-4">
                      <span className="text-[#B8B0A6]">Ingresos acum.</span>
                      <span className="text-[#86EFAC]">
                        {formatCOP(activeDaily.pt.cumIncome)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#B8B0A6]">Gastos acum.</span>
                      <span className="text-[#FCA5A5]">
                        {formatCOP(activeDaily.pt.cumExpense)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 pt-1 border-t border-[#332E29]">
                      <span className="text-[#D6CEC2]">Balance</span>
                      <span className="font-semibold text-white">
                        {formatCOP(activeDaily.pt.cumNet, {
                          showSign: activeDaily.pt.cumNet !== 0,
                        })}
                      </span>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          )}

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[220px] sm:h-[248px] overflow-visible"
            role="img"
            aria-label="Gráfico interactivo de ingresos y gastos"
          >
            <defs>
              <linearGradient id={incomeGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1B4D3E" stopOpacity="1" />
                <stop offset="100%" stopColor="#2A6F5A" stopOpacity="0.82" />
              </linearGradient>
              <linearGradient id={expenseGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C85A4B" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#D97B6E" stopOpacity="0.78" />
              </linearGradient>
              <linearGradient id={areaIncGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1B4D3E" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1B4D3E" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id={areaExpGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C85A4B" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#C85A4B" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Gridlines & Y Ticks */}
            {yTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={padLeft}
                  x2={W - padRight}
                  y1={tick.y}
                  y2={tick.y}
                  stroke={i === 0 ? '#DDD5C7' : '#EFEAE1'}
                  strokeDasharray={i === 0 ? undefined : '3 4'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  className="fill-[#8C847A] text-[10px] num-tabular"
                >
                  {formatCompactCOP(tick.value)}
                </text>
              </g>
            ))}

            {/* GROUPED BARS + NET CURVE (Days 7d, Weeks, or Months) */}
            {series.kind === 'bars' && barsGeometry && (
              <>
                {barsGeometry.items.map((item) => {
                  const isSelected = item.pt.isActive;
                  const isHovered = hoveredIdx === item.idx;
                  const hideDenseLabel =
                    barsGeometry.items.length > 12 &&
                    item.idx % 2 === 1 &&
                    item.idx !== barsGeometry.items.length - 1 &&
                    !isSelected &&
                    !isHovered;

                  return (
                    <g key={item.pt.key}>
                      {/* Interactive Column Backdrop */}
                      <rect
                        x={item.colLeft + 1.5}
                        y={padTop - 4}
                        width={Math.max(item.colW - 3, 6)}
                        height={plotH + 8}
                        rx={8}
                        fill={
                          isHovered
                            ? 'rgba(27, 77, 62, 0.065)'
                            : isSelected
                              ? 'rgba(243, 239, 232, 0.78)'
                              : 'transparent'
                        }
                        className="cursor-pointer transition-colors"
                        onMouseEnter={() => setHoveredIdx(item.idx)}
                        onClick={() => onChangePeriod(item.pt.targetPeriod)}
                      />

                      {/* Income Bar */}
                      <motion.rect
                        x={item.incX}
                        width={item.barW}
                        rx={3.5}
                        fill={`url(#${incomeGradId})`}
                        initial={{ y: padTop + plotH, height: 0, opacity: 0.4 }}
                        animate={{
                          y: item.incY,
                          height: Math.max(
                            item.incH,
                            item.pt.income > 0 ? 3 : 0,
                          ),
                          opacity:
                            hoveredIdx !== null && !isHovered ? 0.55 : 1,
                        }}
                        transition={{
                          duration: 0.38,
                          delay: item.idx * 0.018,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="pointer-events-none"
                      />

                      {/* Expense Bar */}
                      <motion.rect
                        x={item.expX}
                        width={item.barW}
                        rx={3.5}
                        fill={`url(#${expenseGradId})`}
                        initial={{ y: padTop + plotH, height: 0, opacity: 0.4 }}
                        animate={{
                          y: item.expY,
                          height: Math.max(
                            item.expH,
                            item.pt.expense > 0 ? 3 : 0,
                          ),
                          opacity:
                            hoveredIdx !== null && !isHovered ? 0.55 : 1,
                        }}
                        transition={{
                          duration: 0.38,
                          delay: item.idx * 0.018 + 0.025,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="pointer-events-none"
                      />

                      {/* X-Axis Label */}
                      {!hideDenseLabel && (
                        <text
                          x={item.centerX}
                          y={H - 10}
                          textAnchor="middle"
                          className={`text-[10px] num-tabular pointer-events-none ${
                            isSelected || isHovered
                              ? 'fill-[#1C1917] font-semibold'
                              : 'fill-[#8C847A]'
                          }`}
                        >
                          {item.pt.shortLabel}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Net Surplus Overlay Line */}
                <motion.path
                  key={`net-${groupBy}-${period.mode}-${period.anchorDate}`}
                  d={barsGeometry.netLinePath}
                  fill="none"
                  stroke="#1C1917"
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeOpacity={0.78}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none"
                />

                {barsGeometry.items.map((item) => {
                  const isHighlighted =
                    hoveredIdx === item.idx || item.pt.isActive;
                  return (
                    <circle
                      key={`dot-${item.pt.key}`}
                      cx={item.centerX}
                      cy={item.netY}
                      r={isHighlighted ? 4 : 2.3}
                      fill={isHighlighted ? '#1C1917' : '#FFFFFF'}
                      stroke="#1C1917"
                      strokeWidth={1.6}
                      className="pointer-events-none transition-all"
                    />
                  );
                })}
              </>
            )}

            {/* CUMULATIVE DAILY AREA/LINE VIEW (Month / 3M / 6M / 1Y grouped by Day) */}
            {series.kind === 'cumulative' && cumulativeGeometry && (
              <>
                <path
                  d={cumulativeGeometry.incArea}
                  fill={`url(#${areaIncGradId})`}
                  className="pointer-events-none"
                />
                <path
                  d={cumulativeGeometry.expArea}
                  fill={`url(#${areaExpGradId})`}
                  className="pointer-events-none"
                />
                <motion.path
                  key={`inc-${period.mode}-${period.anchorDate}`}
                  d={cumulativeGeometry.incLine}
                  fill="none"
                  stroke="#1B4D3E"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none"
                />
                <motion.path
                  key={`exp-${period.mode}-${period.anchorDate}`}
                  d={cumulativeGeometry.expLine}
                  fill="none"
                  stroke="#C85A4B"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{
                    duration: 0.5,
                    delay: 0.04,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="pointer-events-none"
                />

                {/* Active vertical crosshair + markers */}
                {activeDaily && (
                  <g className="pointer-events-none">
                    <line
                      x1={activeDaily.x}
                      x2={activeDaily.x}
                      y1={padTop}
                      y2={padTop + plotH}
                      stroke="#1C1917"
                      strokeOpacity={0.25}
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={activeDaily.x}
                      cy={activeDaily.incY}
                      r={4.2}
                      fill="#FFFFFF"
                      stroke="#1B4D3E"
                      strokeWidth={2.2}
                    />
                    <circle
                      cx={activeDaily.x}
                      cy={activeDaily.expY}
                      r={4.2}
                      fill="#FFFFFF"
                      stroke="#C85A4B"
                      strokeWidth={2.2}
                    />
                  </g>
                )}

                {/* Invisible hit strips per day + evenly spaced axis labels */}
                {cumulativeGeometry.pts.map((p, idx) => {
                  const totalPts = cumulativeGeometry.pts.length;
                  const stripW = plotW / Math.max(totalPts, 1);
                  const step = Math.max(1, Math.floor((totalPts - 1) / 4));
                  const showLabel =
                    idx === 0 ||
                    idx === totalPts - 1 ||
                    (idx % step === 0 && totalPts - 1 - idx > step * 0.45);
                  return (
                    <g key={p.pt.dateKey}>
                      <rect
                        x={p.x - stripW / 2}
                        y={padTop}
                        width={Math.max(stripW, 4)}
                        height={plotH}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => onChangePeriod(p.pt.targetPeriod)}
                      />
                      {showLabel && (
                        <text
                          x={p.x}
                          y={H - 10}
                          textAnchor="middle"
                          className="fill-[#8C847A] text-[10px] num-tabular pointer-events-none"
                        >
                          {p.pt.shortLabel}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        </div>
      )}
    </section>
  );
}
