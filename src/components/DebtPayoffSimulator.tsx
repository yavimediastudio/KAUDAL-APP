import { Flame, RotateCcw, Snowflake, TrendingDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Debt, FinancialAccount } from '../types/finance';
import {
  buildPayoffDebtItems,
  simulateDebtPayoff,
  type PayoffDebtItem,
  type PayoffStrategy,
} from '../utils/debtPayoff';
import {
  formatCOP,
  formatCOPDigits,
  formatMonthLabel,
  parseCOPInput,
} from '../utils/format';

interface DebtPayoffSimulatorProps {
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  onOpenNewDebt: () => void;
}

export function DebtPayoffSimulator({
  accounts,
  debts,
  usdToCopRate,
  onOpenNewDebt,
}: DebtPayoffSimulatorProps) {
  const baseItems = useMemo(
    () => buildPayoffDebtItems(accounts, debts, usdToCopRate),
    [accounts, debts, usdToCopRate],
  );

  const [strategy, setStrategy] = useState<PayoffStrategy>('avalanche');
  const [extraDisplay, setExtraDisplay] = useState('300.000');
  const [overrides, setOverrides] = useState<
    Record<string, { aprEA?: number; minPayment?: number }>
  >({});

  const effectiveItems: PayoffDebtItem[] = useMemo(
    () =>
      baseItems.map((item) => {
        const ov = overrides[item.id];
        if (!ov) return item;
        return {
          ...item,
          aprEA: ov.aprEA !== undefined ? ov.aprEA : item.aprEA,
          monthlyMinPaymentCOP:
            ov.minPayment !== undefined
              ? ov.minPayment
              : item.monthlyMinPaymentCOP,
        };
      }),
    [baseItems, overrides],
  );

  const extraMonthlyCOP = parseCOPInput(extraDisplay);

  const avalancheSim = useMemo(
    () => simulateDebtPayoff(effectiveItems, 'avalanche', extraMonthlyCOP),
    [effectiveItems, extraMonthlyCOP],
  );
  const snowballSim = useMemo(
    () => simulateDebtPayoff(effectiveItems, 'snowball', extraMonthlyCOP),
    [effectiveItems, extraMonthlyCOP],
  );
  const baselineNoExtraSim = useMemo(
    () => simulateDebtPayoff(effectiveItems, strategy, 0),
    [effectiveItems, strategy],
  );

  const activeSim = strategy === 'avalanche' ? avalancheSim : snowballSim;
  const interestSavedVsBaseline = Math.max(
    0,
    baselineNoExtraSim.totalInterestCOP - activeSim.totalInterestCOP,
  );
  const monthsSavedVsBaseline = Math.max(
    0,
    baselineNoExtraSim.monthsToPayoff - activeSim.monthsToPayoff,
  );
  const avalancheVsSnowballSavings =
    snowballSim.totalInterestCOP - avalancheSim.totalInterestCOP;

  if (baseItems.length === 0) {
    return (
      <div className="surface-card rounded-xl p-10 text-center space-y-3">
        <p className="font-editorial text-xl font-medium text-[#1C1917]">
          No tienes pasivos activos para simular
        </p>
        <p className="text-sm text-[#6B645C] max-w-md mx-auto">
          Cuando registres tarjetas de crédito con saldo usado, préstamos o deudas personales activas, aquí podrás comparar cuánto ahorras usando el método Bola de nieve o Avalancha.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={onOpenNewDebt}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
          >
            Registrar deuda
          </button>
        </div>
      </div>
    );
  }

  // SVG balance decay curves (Avalanche vs Snowball vs No-Extra baseline)
  const maxMonths = Math.max(
    1,
    baselineNoExtraSim.monthsToPayoff,
    avalancheSim.monthsToPayoff,
    snowballSim.monthsToPayoff,
  );
  const maxBalance = Math.max(1, activeSim.totalInitialBalanceCOP);
  const chartW = 640;
  const chartH = 190;
  const padL = 12;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const toPolyline = (points: Array<{ monthIndex: number; remainingBalanceCOP: number }>) =>
    points
      .map((pt) => {
        const x = padL + (pt.monthIndex / maxMonths) * plotW;
        const y = padT + (1 - pt.remainingBalanceCOP / maxBalance) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const activePolyline = toPolyline(activeSim.timeline);
  const baselinePolyline = toPolyline(baselineNoExtraSim.timeline);
  const activeAreaPath =
    activeSim.timeline.length > 1
      ? `M ${padL},${padT + plotH} L ${activePolyline} L ${(
          padL +
          ((activeSim.timeline[activeSim.timeline.length - 1]?.monthIndex ?? 0) /
            maxMonths) *
            plotW
        ).toFixed(1)},${padT + plotH} Z`
      : '';

  const hasCustomOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-6">
      {/* Strategy Controls Bar */}
      <div className="surface-card rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#6B645C]">
              Método de amortización
            </p>
            <div className="inline-flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setStrategy('avalanche')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                  strategy === 'avalanche'
                    ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                    : 'bg-[#FAF8F5] text-[#1C1917] border-[#E5DFD5] hover:bg-white'
                }`}
              >
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Avalancha (mayor tasa primero)</span>
              </button>
              <button
                type="button"
                onClick={() => setStrategy('snowball')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                  strategy === 'snowball'
                    ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                    : 'bg-[#FAF8F5] text-[#1C1917] border-[#E5DFD5] hover:bg-white'
                }`}
              >
                <Snowflake className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Bola de nieve (menor saldo primero)</span>
              </button>
            </div>
          </div>

          <div className="w-full lg:w-72 space-y-1.5">
            <label
              htmlFor="sim-extra-payment"
              className="text-xs font-medium text-[#1C1917] flex items-center justify-between"
            >
              <span>Abono extra mensual (COP)</span>
              <span className="text-[11px] text-[#6B645C] num-tabular">
                Total/mes: {formatCOP(activeSim.monthlyBudgetCOP)}
              </span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6B645C]">
                $
              </span>
              <input
                id="sim-extra-payment"
                type="text"
                inputMode="numeric"
                value={extraDisplay}
                onChange={(e) => setExtraDisplay(formatCOPDigits(e.target.value))}
                placeholder="300.000"
                className="w-full pl-8 pr-3.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm num-tabular font-semibold text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[0, 200_000, 500_000, 1_000_000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setExtraDisplay(
                      preset === 0 ? '0' : formatCOPDigits(String(preset)),
                    )
                  }
                  className="px-2 py-0.5 text-[11px] font-medium text-[#6B645C] hover:text-[#1B4D3E] bg-[#F3EFE8] rounded cursor-pointer"
                >
                  {preset === 0 ? 'Sin extra' : `+${preset / 1000}k`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Comparison Notice */}
        <p className="text-xs text-[#6B645C] pt-3 border-t border-[#EFEAE1]">
          {strategy === 'avalanche' ? (
            <>
              <strong className="text-[#1C1917]">Avalancha</strong> ataca primero la obligación con mayor tasa (% E.A.) para minimizar intereses totales.
              {avalancheVsSnowballSavings > 1000 && (
                <>
                  {' '}
                  Ahorra{' '}
                  <strong className="num-tabular text-[#166534]">
                    {formatCOP(avalancheVsSnowballSavings)}
                  </strong>{' '}
                  en intereses frente a Bola de nieve.
                </>
              )}
            </>
          ) : (
            <>
              <strong className="text-[#1C1917]">Bola de nieve</strong> liquida primero la deuda más pequeña para liberar flujo rápido y ganar tracción psicológica.
              {avalancheVsSnowballSavings > 1000 && (
                <>
                  {' '}
                  Cuesta{' '}
                  <strong className="num-tabular text-[#B45309]">
                    {formatCOP(avalancheVsSnowballSavings)}
                  </strong>{' '}
                  más en intereses que Avalancha.
                </>
              )}
            </>
          )}
        </p>
      </div>

      {/* 4 Outcome KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">Libre de deudas en</p>
          <p className="font-editorial text-2xl font-medium text-[#1B4D3E] mt-1.5">
            {activeSim.completedWithinCap
              ? formatMonthLabel(activeSim.payoffMonthKey)
              : 'Más de 20 años'}
          </p>
          <p className="text-xs text-[#6B645C] mt-1 num-tabular">
            {activeSim.monthsToPayoff}{' '}
            {activeSim.monthsToPayoff === 1 ? 'mes' : 'meses'}
            {monthsSavedVsBaseline > 0 &&
              ` · ${monthsSavedVsBaseline} menos que solo mínimos`}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">
            Deuda consolidada
          </p>
          <p className="num-tabular text-2xl font-semibold text-[#1C1917] mt-1.5">
            {formatCOP(activeSim.totalInitialBalanceCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            {effectiveItems.length}{' '}
            {effectiveItems.length === 1 ? 'obligación activa' : 'obligaciones activas'}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">
            Intereses estimados
          </p>
          <p className="num-tabular text-2xl font-semibold text-[#B91C1C] mt-1.5">
            {formatCOP(activeSim.totalInterestCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            Total a desembolsar: {formatCOP(activeSim.totalPaidCOP)}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">
            Ahorro por abono extra
          </p>
          <p className="num-tabular text-2xl font-semibold text-[#166534] mt-1.5">
            {formatCOP(interestSavedVsBaseline)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            {extraMonthlyCOP > 0
              ? `vs. pagar solo cuotas mínimas`
              : 'Sube el abono extra para ver ahorro'}
          </p>
        </div>
      </div>

      {/* Balance Decay SVG Chart */}
      <div className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-[#1B4D3E]" aria-hidden="true" />
              <span>Curva de reducción de deuda</span>
            </h3>
            <p className="text-xs text-[#6B645C]">
              Comparativa entre tu plan con abono extra y pagar solo mínimos
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#6B645C]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#1B4D3E] inline-block" />
              <span>
                Plan {strategy === 'avalanche' ? 'Avalancha' : 'Bola de nieve'}
              </span>
            </span>
            {extraMonthlyCOP > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-[#A39A8F] inline-block" />
                <span>Solo mínimos</span>
              </span>
            )}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-[190px] min-w-[420px]"
            role="img"
            aria-label="Curva proyectada de saldo pendiente de deudas"
          >
            {/* Horizontal hairline grid */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padT + ratio * plotH;
              return (
                <line
                  key={ratio}
                  x1={padL}
                  x2={chartW - padR}
                  y1={y}
                  y2={y}
                  stroke="#EFEAE1"
                  strokeWidth="1"
                />
              );
            })}

            {activeAreaPath && (
              <path d={activeAreaPath} fill="#1B4D3E" fillOpacity="0.08" />
            )}

            {extraMonthlyCOP > 0 && (
              <polyline
                fill="none"
                stroke="#A39A8F"
                strokeWidth="2"
                strokeDasharray="5 4"
                points={baselinePolyline}
              />
            )}

            <polyline
              fill="none"
              stroke="#1B4D3E"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={activePolyline}
            />

            {/* X-axis start & end labels */}
            <text
              x={padL}
              y={chartH - 6}
              fontSize="10"
              fill="#8C847A"
            >
              Hoy ({formatCOP(maxBalance)})
            </text>
            <text
              x={chartW - padR}
              y={chartH - 6}
              fontSize="10"
              fill="#8C847A"
              textAnchor="end"
            >
              Mes {maxMonths}
            </text>
          </svg>
        </div>
      </div>

      {/* Ordered Payoff Plan & Inline Assumptions Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFEAE1] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Orden recomendado de liquidación
            </h3>
            <p className="text-xs text-[#6B645C]">
              Puedes ajustar la tasa % E.A. o cuota mínima estimada de cada deuda para afinar el cálculo (solo para esta simulación).
            </p>
          </div>
          {hasCustomOverrides && (
            <button
              type="button"
              onClick={() => setOverrides({})}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restablecer tasas</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFEAE1] bg-[#FAF8F5] text-[11px] font-medium text-[#8C847A]">
                <th className="py-2.5 pl-5 pr-2">Orden</th>
                <th className="py-2.5 px-3">Obligación</th>
                <th className="py-2.5 px-3 text-right">Saldo</th>
                <th className="py-2.5 px-3 text-right">Tasa % E.A.</th>
                <th className="py-2.5 px-3 text-right">Mínimo mensual</th>
                <th className="py-2.5 px-3 text-right">Intereses</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Se liquida</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE4] text-xs">
              {activeSim.milestones.map((m, idx) => {
                const currentItem = effectiveItems.find((i) => i.id === m.id);
                return (
                  <tr key={m.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-3 pl-5 pr-2 num-tabular font-semibold text-[#1B4D3E]">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#1C1917]">{m.name}</p>
                      <p className="text-[11px] text-[#6B645C]">{m.entityLabel}</p>
                    </td>
                    <td className="py-3 px-3 text-right num-tabular font-medium text-[#1C1917] whitespace-nowrap">
                      {formatCOP(m.initialBalanceCOP)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={0.5}
                        aria-label={`Tasa anual de ${m.name}`}
                        value={currentItem?.aprEA ?? m.aprEA}
                        onChange={(e) => {
                          const val = Math.max(
                            0,
                            Math.min(80, Number(e.target.value) || 0),
                          );
                          setOverrides((prev) => ({
                            ...prev,
                            [m.id]: { ...prev[m.id], aprEA: val },
                          }));
                        }}
                        className="w-16 px-2 py-1 text-right num-tabular bg-[#FAF8F5] border border-[#E5DFD5] rounded text-xs text-[#1C1917]"
                      />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Cuota mínima de ${m.name}`}
                        value={formatCOPDigits(
                          String(currentItem?.monthlyMinPaymentCOP ?? 0),
                        )}
                        onChange={(e) => {
                          const val = Math.max(
                            10_000,
                            parseCOPInput(e.target.value),
                          );
                          setOverrides((prev) => ({
                            ...prev,
                            [m.id]: { ...prev[m.id], minPayment: val },
                          }));
                        }}
                        className="w-24 px-2 py-1 text-right num-tabular bg-[#FAF8F5] border border-[#E5DFD5] rounded text-xs text-[#1C1917]"
                      />
                    </td>
                    <td className="py-3 px-3 text-right num-tabular text-[#B91C1C] whitespace-nowrap">
                      {formatCOP(m.totalInterestCOP)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <p className="font-medium text-[#1C1917]">
                        {formatMonthLabel(m.payoffMonthKey)}
                      </p>
                      <p className="text-[11px] text-[#6B645C] num-tabular">
                        Mes {m.payoffMonthIndex}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
