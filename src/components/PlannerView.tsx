import {
  Bug,
  CheckCircle2,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import type {
  Category,
  Debt,
  FinancialAccount,
  RecurringExpense,
  Transaction,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatMonthLabel,
  formatShortDate,
  parseCOPInput,
} from '../utils/format';
import {
  analyzeExpenseRadar,
  computeProjectionBaseline,
  simulateNetWorthProjection,
} from '../utils/planningAnalytics';

type PlannerTab = 'projection' | 'radar';

interface PlannerViewProps {
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  categories: Category[];
  recurringExpenses: RecurringExpense[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  loading: boolean;
  onOpenNewRecurring: () => void;
  onNavigateTransactions: () => void;
}

export function PlannerView({
  accounts,
  debts,
  transactions,
  categories,
  recurringExpenses,
  usdToCopRate,
  binancePrices,
  loading,
  onOpenNewRecurring,
  onNavigateTransactions,
}: PlannerViewProps) {
  const [activeTab, setActiveTab] = useState<PlannerTab>('projection');

  // Projection interactive state
  const baseline = useMemo(
    () =>
      computeProjectionBaseline({
        accounts,
        debts,
        transactions,
        recurringExpenses,
        usdToCopRate,
        binancePrices,
      }),
    [accounts, debts, transactions, recurringExpenses, usdToCopRate, binancePrices],
  );

  const [horizonMonths, setHorizonMonths] = useState<6 | 12 | 24>(12);
  const [incomeInput, setIncomeInput] = useState('');
  const [expenseInput, setExpenseInput] = useState('');
  const [extraSavingsCOP, setExtraSavingsCOP] = useState(0);
  const [annualYieldPct, setAnnualYieldPct] = useState<number>(9.5);
  const [monthlyDebtPaydownInput, setMonthlyDebtPaydownInput] = useState('0');
  const [initializedBaseline, setInitializedBaseline] = useState(false);

  // Sync baseline once data loads
  useEffect(() => {
    if (loading || initializedBaseline) return;
    setIncomeInput(
      baseline.avgMonthlyIncomeCOP > 0
        ? formatCOPDigits(String(baseline.avgMonthlyIncomeCOP))
        : '',
    );
    setExpenseInput(
      baseline.avgMonthlyExpenseCOP > 0
        ? formatCOPDigits(String(baseline.avgMonthlyExpenseCOP))
        : '',
    );
    setAnnualYieldPct(baseline.weightedAnnualYieldPct);
    setInitializedBaseline(true);
  }, [loading, initializedBaseline, baseline]);

  const resetProjectionDefaults = () => {
    setIncomeInput(
      baseline.avgMonthlyIncomeCOP > 0
        ? formatCOPDigits(String(baseline.avgMonthlyIncomeCOP))
        : '',
    );
    setExpenseInput(
      baseline.avgMonthlyExpenseCOP > 0
        ? formatCOPDigits(String(baseline.avgMonthlyExpenseCOP))
        : '',
    );
    setExtraSavingsCOP(0);
    setAnnualYieldPct(baseline.weightedAnnualYieldPct);
    setMonthlyDebtPaydownInput('0');
  };

  const simIncome = parseCOPInput(incomeInput);
  const simExpense = parseCOPInput(expenseInput);
  const simDebtPaydown = parseCOPInput(monthlyDebtPaydownInput);

  const projection = useMemo(
    () =>
      simulateNetWorthProjection({
        baseline,
        horizonMonths,
        monthlyIncomeCOP: simIncome,
        monthlyExpenseCOP: simExpense,
        extraMonthlySavingsCOP: extraSavingsCOP,
        annualYieldPct,
        monthlyDebtPaydownCOP: simDebtPaydown,
      }),
    [
      baseline,
      horizonMonths,
      simIncome,
      simExpense,
      extraSavingsCOP,
      annualYieldPct,
      simDebtPaydown,
    ],
  );

  // Radar state
  const [radarWindowDays, setRadarWindowDays] = useState<30 | 90 | 365>(90);
  const [antThresholdCOP, setAntThresholdCOP] = useState<25000 | 45000 | 70000>(
    45000,
  );

  const radar = useMemo(
    () =>
      analyzeExpenseRadar({
        transactions,
        categories,
        recurringExpenses,
        windowDays: radarWindowDays,
        thresholdCOP: antThresholdCOP,
      }),
    [transactions, categories, recurringExpenses, radarWindowDays, antThresholdCOP],
  );

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 bg-[#EFECE6] rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((s) => (
            <div key={s} className="surface-card rounded-xl p-5 h-28" />
          ))}
        </div>
        <div className="surface-card rounded-xl p-6 h-64" />
      </div>
    );
  }

  // Projection SVG chart geometry
  const chartW = 680;
  const chartH = 220;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const allValues = projection.points.flatMap((p) => [p.netWorthCOP, p.assetsCOP]);
  const minVal = Math.min(0, ...allValues);
  const maxVal = Math.max(1, ...allValues);
  const valSpan = Math.max(1, maxVal - minVal);

  const mapX = (idx: number) =>
    padL + (idx / Math.max(1, projection.points.length - 1)) * plotW;
  const mapY = (val: number) => padT + (1 - (val - minVal) / valSpan) * plotH;

  const netWorthLine = projection.points
    .map((p) => `${mapX(p.monthIndex).toFixed(1)},${mapY(p.netWorthCOP).toFixed(1)}`)
    .join(' ');
  const assetsLine = projection.points
    .map((p) => `${mapX(p.monthIndex).toFixed(1)},${mapY(p.assetsCOP).toFixed(1)}`)
    .join(' ');
  const netWorthArea = `M ${mapX(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${netWorthLine} L ${mapX(
    projection.points.length - 1,
  ).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const lastPoint = projection.points[projection.points.length - 1];

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Simulación de futuro y diagnóstico automático · COP
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Proyección y radar de fugas
          </h1>
        </div>

        {/* Tab Selector */}
        <div className="flex flex-wrap gap-2 p-1.5 bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('projection')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'projection'
                ? 'bg-white text-[#1B4D3E] shadow-2xs'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <TrendingUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Proyección 6 / 12 meses</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('radar')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'radar'
                ? 'bg-white text-[#1B4D3E] shadow-2xs'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <Bug className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Gastos hormiga y suscripciones</span>
          </button>
        </div>
      </div>

      {activeTab === 'projection' ? (
        <div className="space-y-6">
          {/* 4 Headline KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Patrimonio proyectado
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#1B4D3E] mt-1.5">
                {formatCOP(projection.finalNetWorthCOP)}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                En {formatMonthLabel(lastPoint.monthKey)} ({horizonMonths} meses)
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Crecimiento estimado
              </p>
              <p
                className={`num-tabular text-2xl font-semibold mt-1.5 ${
                  projection.netGrowthCOP >= 0
                    ? 'text-[#166534]'
                    : 'text-[#B91C1C]'
                }`}
              >
                {formatCOP(projection.netGrowthCOP, { showSign: true })}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                Hoy: {formatCOP(baseline.currentNetWorthCOP)}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Flujo mensual simulado
              </p>
              <p
                className={`num-tabular text-2xl font-semibold mt-1.5 ${
                  projection.effectiveMonthlyFlowCOP >= 0
                    ? 'text-[#166534]'
                    : 'text-[#B91C1C]'
                }`}
              >
                {formatCOP(projection.effectiveMonthlyFlowCOP, { showSign: true })}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                Base promedio ({baseline.sampledMonths}{' '}
                {baseline.sampledMonths === 1 ? 'mes' : 'meses'}):{' '}
                {formatCOP(baseline.avgMonthlyNetFlowCOP, { showSign: true })}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Rendimiento cajitas / CDTs
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#1C1917] mt-1.5">
                {formatCOP(projection.totalYieldEarnedCOP)}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                Interés compuesto estimado al {annualYieldPct.toFixed(1)}% E.A.
              </p>
            </div>
          </div>

          {/* Interactive Scenario Controls + Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Controls Column */}
            <div className="lg:col-span-5 surface-card rounded-xl p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal
                      className="w-4 h-4 text-[#1B4D3E]"
                      aria-hidden="true"
                    />
                    <h2 className="text-sm font-semibold text-[#1C1917]">
                      Escenario "¿Qué pasa si...?"
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={resetProjectionDefaults}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#6B645C] hover:text-[#1B4D3E] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reiniciar</span>
                  </button>
                </div>

                {/* Horizon Selector */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[#6B645C]">
                    Horizonte de proyección
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3EFE8] rounded-lg border border-[#E5DFD5] text-xs">
                    {([6, 12, 24] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setHorizonMonths(m)}
                        className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                          horizonMonths === m
                            ? 'bg-white text-[#1B4D3E] shadow-2xs'
                            : 'text-[#6B645C] hover:text-[#1C1917]'
                        }`}
                      >
                        {m} meses
                      </button>
                    ))}
                  </div>
                </div>

                {/* Base Income & Expense */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Ingreso mensual
                    </span>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B645C]">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={incomeInput}
                        onChange={(e) =>
                          setIncomeInput(formatCOPDigits(e.target.value))
                        }
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs num-tabular font-medium text-[#1C1917]"
                      />
                    </div>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Gasto mensual
                    </span>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B645C]">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={expenseInput}
                        onChange={(e) =>
                          setExpenseInput(formatCOPDigits(e.target.value))
                        }
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs num-tabular font-medium text-[#1C1917]"
                      />
                    </div>
                  </label>
                </div>

                {/* Extra Savings / Spending Cut Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Ahorro extra / recorte de gastos al mes
                    </span>
                    <span
                      className={`num-tabular font-semibold ${
                        extraSavingsCOP >= 0
                          ? 'text-[#166534]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {formatCOP(extraSavingsCOP, { showSign: true })}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1_000_000}
                    max={3_000_000}
                    step={50_000}
                    value={extraSavingsCOP}
                    onChange={(e) => setExtraSavingsCOP(Number(e.target.value))}
                    className="w-full accent-[#1B4D3E] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[#8C847A] num-tabular">
                    <span>−$1M</span>
                    <span>$0</span>
                    <span>+$1,5M</span>
                    <span>+$3M</span>
                  </div>
                </div>

                {/* Annual Yield & Debt Paydown */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Rendimiento (% E.A.)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={0.5}
                      value={annualYieldPct}
                      onChange={(e) =>
                        setAnnualYieldPct(
                          Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                        )
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs num-tabular font-medium text-[#1C1917]"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-[#1C1917]">
                      Abono a deudas / mes
                    </span>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B645C]">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={monthlyDebtPaydownInput}
                        onChange={(e) =>
                          setMonthlyDebtPaydownInput(
                            formatCOPDigits(e.target.value),
                          )
                        }
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs num-tabular font-medium text-[#1C1917]"
                      />
                    </div>
                  </label>
                </div>
              </div>

              <p className="text-[11px] text-[#8C847A] pt-3 border-t border-[#EFEAE1]">
                Basado en tus activos actuales ({formatCOP(baseline.currentAssetsCOP)}) y pasivos ({formatCOP(baseline.currentLiabilitiesCOP)}).
              </p>
            </div>

            {/* Chart Column */}
            <div className="lg:col-span-7 surface-card rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1C1917]">
                    Curva proyectada de patrimonio neto
                  </h2>
                  <p className="text-xs text-[#6B645C]">
                    Evolución mes a mes combinando tu ahorro mensual y rendimientos
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#6B645C]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#1B4D3E] inline-block" />
                    <span>Patrimonio neto</span>
                  </span>
                  {baseline.currentLiabilitiesCOP > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 border-t-2 border-dashed border-[#A67432] inline-block" />
                      <span>Activos totales</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-[220px] min-w-[420px]"
                  role="img"
                  aria-label="Gráfica de proyección patrimonial"
                >
                  {[0, 0.5, 1].map((r) => {
                    const y = padT + r * plotH;
                    return (
                      <line
                        key={r}
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="#EFEAE1"
                        strokeWidth="1"
                      />
                    );
                  })}

                  <path d={netWorthArea} fill="#1B4D3E" fillOpacity="0.09" />

                  {baseline.currentLiabilitiesCOP > 0 && (
                    <polyline
                      fill="none"
                      stroke="#A67432"
                      strokeWidth="1.8"
                      strokeDasharray="5 4"
                      points={assetsLine}
                    />
                  )}

                  <polyline
                    fill="none"
                    stroke="#1B4D3E"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={netWorthLine}
                  />

                  {/* Start & End Markers */}
                  <circle
                    cx={mapX(0)}
                    cy={mapY(projection.points[0].netWorthCOP)}
                    r="3.5"
                    fill="#1B4D3E"
                  />
                  <circle
                    cx={mapX(projection.points.length - 1)}
                    cy={mapY(lastPoint.netWorthCOP)}
                    r="4"
                    fill="#1B4D3E"
                  />

                  <text x={padL} y={chartH - 6} fontSize="10" fill="#8C847A">
                    Hoy
                  </text>
                  <text
                    x={chartW / 2}
                    y={chartH - 6}
                    fontSize="10"
                    fill="#8C847A"
                    textAnchor="middle"
                  >
                    {formatMonthLabel(
                      projection.points[
                        Math.floor(projection.points.length / 2)
                      ].monthKey,
                    )}
                  </text>
                  <text
                    x={chartW - padR}
                    y={chartH - 6}
                    fontSize="10"
                    fill="#8C847A"
                    textAnchor="end"
                  >
                    {formatMonthLabel(lastPoint.monthKey)}
                  </text>
                </svg>
              </div>

              {/* Monthly Milestones Table (Compact) */}
              <div className="overflow-x-auto border-t border-[#EFEAE1] pt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] font-medium text-[#8C847A] border-b border-[#EFEAE1]">
                      <th className="py-1.5 pr-3">Mes</th>
                      <th className="py-1.5 px-2 text-right">Activos</th>
                      <th className="py-1.5 px-2 text-right">Rend. mes</th>
                      <th className="py-1.5 pl-2 text-right">Patrimonio neto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5F2EC]">
                    {projection.points
                      .filter(
                        (p) =>
                          p.monthIndex === 0 ||
                          p.monthIndex === horizonMonths ||
                          (horizonMonths <= 12
                            ? p.monthIndex % 3 === 0
                            : p.monthIndex % 6 === 0),
                      )
                      .map((pt) => (
                        <tr key={pt.monthKey}>
                          <td className="py-2 pr-3 font-medium text-[#1C1917]">
                            {pt.monthIndex === 0
                              ? `Hoy (${formatMonthLabel(pt.monthKey)})`
                              : formatMonthLabel(pt.monthKey)}
                          </td>
                          <td className="py-2 px-2 text-right num-tabular text-[#6B645C]">
                            {formatCOP(pt.assetsCOP)}
                          </td>
                          <td className="py-2 px-2 text-right num-tabular text-[#166534]">
                            {pt.monthlyYieldCOP > 0
                              ? `+ ${formatCOP(pt.monthlyYieldCOP)}`
                              : '—'}
                          </td>
                          <td className="py-2 pl-2 text-right num-tabular font-semibold text-[#1C1917]">
                            {formatCOP(pt.netWorthCOP)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Radar Filter Bar */}
          <div className="surface-card rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[#6B645C] block">
                  Ventana analizada
                </span>
                <div className="inline-flex p-0.5 bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg text-xs">
                  {(
                    [
                      { days: 30, label: '30 días' },
                      { days: 90, label: '90 días' },
                      { days: 365, label: '12 meses' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setRadarWindowDays(opt.days)}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                        radarWindowDays === opt.days
                          ? 'bg-white text-[#1B4D3E] shadow-2xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-[#6B645C] block">
                  Tope "gasto hormiga"
                </span>
                <div className="inline-flex p-0.5 bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg text-xs">
                  {(
                    [
                      { val: 25000, label: '≤ $25k' },
                      { val: 45000, label: '≤ $45k' },
                      { val: 70000, label: '≤ $70k' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setAntThresholdCOP(opt.val)}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                        antThresholdCOP === opt.val
                          ? 'bg-white text-[#1B4D3E] shadow-2xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onNavigateTransactions}
              className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer self-start sm:self-end"
            >
              Ver todos los movimientos →
            </button>
          </div>

          {/* 4 Radar KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Gastos hormiga ({radarWindowDays}d)
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#B45309] mt-1.5">
                {formatCOP(radar.antTotalCOP)}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                {radar.antCount} compras · {radar.antShareOfExpensesPct}% de tus gastos
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Impacto anualizado
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#B91C1C] mt-1.5">
                {formatCOP(radar.antAnnualizedCOP)}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                Promedio {formatCOP(radar.antMonthlyAvgCOP)} / mes
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Si reduces solo un 30%
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#166534] mt-1.5">
                {formatCOP(radar.potential30PctAnnualSavingsCOP)}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                Ahorro libre al año sin cambiar tu estilo de vida
              </p>
            </div>

            <div className="surface-card rounded-xl p-5">
              <p className="text-xs font-medium text-[#6B645C]">
                Suscripciones detectadas
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#1C1917] mt-1.5">
                {radar.subscriptionCandidates.length}
              </p>
              <p className="text-xs text-[#6B645C] mt-1">
                {radar.untrackedSubscriptionAnnualCOP > 0
                  ? `${formatCOP(radar.untrackedSubscriptionAnnualCOP)}/año sin registrar`
                  : 'Todas bajo control'}
              </p>
            </div>
          </div>

          {/* 2-Column Diagnostics: Top Ant Merchants + Recurring Candidates */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Top Small Drains */}
            <div className="surface-card rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#EFEAE1]">
                <h2 className="text-sm font-semibold text-[#1C1917]">
                  Mayores fugas en gastos pequeños
                </h2>
                <p className="text-xs text-[#6B645C]">
                  Compras de hasta {formatCOP(antThresholdCOP, { unmask: true })} agrupadas por concepto
                </p>
              </div>

              {radar.topMerchants.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6B645C]">
                  No encontramos gastos hormiga en los últimos {radarWindowDays} días.
                </div>
              ) : (
                <div className="divide-y divide-[#F0ECE4]">
                  {radar.topMerchants.map((m) => (
                    <div
                      key={m.key}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#1C1917] truncate">
                          {m.label}
                        </p>
                        <p className="text-[11px] text-[#6B645C]">
                          {m.categoryName} · {m.count}{' '}
                          {m.count === 1 ? 'vez' : 'veces'} · prom.{' '}
                          {formatCOP(m.avgTicketCOP)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="num-tabular font-semibold text-[#1C1917]">
                          {formatCOP(m.totalCOP)}
                        </p>
                        <p className="num-tabular text-[11px] text-[#B45309]">
                          ~{formatCOP(m.annualizedCOP)}/año
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Detected Repetitive Charges / Subscriptions */}
            <div className="surface-card rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#EFEAE1] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
                    <Repeat className="w-4 h-4 text-[#1B4D3E]" aria-hidden="true" />
                    <span>Cobros repetitivos detectados</span>
                  </h2>
                  <p className="text-xs text-[#6B645C]">
                    Montos casi idénticos que se repiten en varios meses
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenNewRecurring}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar fijo</span>
                </button>
              </div>

              {radar.subscriptionCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6B645C]">
                  Aún no hay suficientes meses de historial para detectar cobros repetitivos automáticamente.
                </div>
              ) : (
                <div className="divide-y divide-[#F0ECE4]">
                  {radar.subscriptionCandidates.map((sub) => (
                    <div
                      key={sub.key}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#1C1917] truncate">
                          {sub.label}
                        </p>
                        <p className="text-[11px] text-[#6B645C]">
                          {sub.distinctMonths} meses · último{' '}
                          {formatShortDate(sub.lastDate)} ·{' '}
                          {sub.alreadyTracked ? (
                            <span className="text-[#166534] font-medium inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3 inline" /> En recurrentes
                            </span>
                          ) : (
                            <span className="text-[#B45309] font-medium">
                              Sin registrar en recurrentes
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="num-tabular font-semibold text-[#1C1917]">
                          {formatCOP(sub.avgAmountCOP)}/mes
                        </p>
                        <p className="num-tabular text-[11px] text-[#6B645C]">
                          {formatCOP(sub.annualizedCOP)}/año
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
