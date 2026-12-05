import {
  ArrowLeftRight,
  CalendarRange,
  Download,
  FileSpreadsheet,
  FileText,
  Hash,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import type {
  Category,
  Debt,
  FinancialAccount,
  Transaction,
} from '../types/finance';
import {
  PATRIMONY_THRESHOLD_COP,
  RENTA_THRESHOLD_COP,
  UVT_2026_COP,
  computeAnnualSummary,
  computeMonthComparison,
  getAvailableMonths,
  getAvailableYears,
} from '../utils/annualAnalytics';
import {
  exportFinancialReportPDF,
  exportTransactionsToCSV,
} from '../utils/exportData';
import { formatCOP, formatMonthLabel } from '../utils/format';

type ReportsTab = 'comparator' | 'annual';

interface ReportsViewProps {
  userDisplayName: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  onSelectTag?: (tag: string) => void;
  onShowToast: (text: string, tone?: 'neutral' | 'error') => void;
}

export function ReportsView({
  userDisplayName,
  transactions,
  categories,
  accounts,
  debts,
  usdToCopRate,
  binancePrices,
  onSelectTag,
  onShowToast,
}: ReportsViewProps) {
  const [activeTab, setActiveTab] = useState<ReportsTab>('comparator');

  const availableMonths = useMemo(
    () => getAvailableMonths(transactions),
    [transactions],
  );
  const availableYears = useMemo(
    () => getAvailableYears(transactions),
    [transactions],
  );

  const [monthA, setMonthA] = useState<string>(availableMonths[0] ?? '');
  const [monthB, setMonthB] = useState<string>(
    availableMonths[1] ?? availableMonths[0] ?? '',
  );
  const [varianceFlow, setVarianceFlow] = useState<'expense' | 'income'>(
    'expense',
  );
  const [selectedYear, setSelectedYear] = useState<number>(
    availableYears[0] ?? new Date().getFullYear(),
  );
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!availableMonths.includes(monthA) && availableMonths[0]) {
      setMonthA(availableMonths[0]);
    }
    if (!availableMonths.includes(monthB)) {
      setMonthB(availableMonths[1] ?? availableMonths[0] ?? '');
    }
  }, [availableMonths, monthA, monthB]);

  useEffect(() => {
    if (!availableYears.includes(selectedYear) && availableYears[0]) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, selectedYear]);

  const comparison = useMemo(
    () => computeMonthComparison(transactions, categories, monthA, monthB),
    [transactions, categories, monthA, monthB],
  );

  const annual = useMemo(
    () =>
      computeAnnualSummary({
        transactions,
        categories,
        accounts,
        debts,
        year: selectedYear,
        usdToCopRate,
        binancePrices,
      }),
    [
      transactions,
      categories,
      accounts,
      debts,
      selectedYear,
      usdToCopRate,
      binancePrices,
    ],
  );

  const yearTransactions = useMemo(
    () => transactions.filter((tx) => tx.date.startsWith(`${selectedYear}-`)),
    [transactions, selectedYear],
  );

  const handleExportAnnualPdf = async () => {
    try {
      await exportFinancialReportPDF({
        periodLabel: `Año ${selectedYear}`,
        fileSlug: `anual-${selectedYear}`,
        userDisplayName,
        transactions: yearTransactions,
        categories,
        accounts,
        debts,
        usdToCopRate,
        binancePrices,
        includePatrimony: true,
      });
      onShowToast(`Reporte anual ${selectedYear} en PDF descargado.`);
    } catch {
      onShowToast('No pudimos generar el reporte PDF anual.', 'error');
    }
  };

  const handleExportAnnualCsv = () => {
    if (yearTransactions.length === 0) {
      onShowToast(`No hay movimientos registrados en ${selectedYear}.`, 'error');
      return;
    }
    const count = exportTransactionsToCSV({
      transactions: yearTransactions,
      categories,
      accounts,
      fileSlug: `anual-${selectedYear}`,
      delimiter: ';',
    });
    onShowToast(`Excel/CSV anual descargado (${count} movimientos).`);
  };

  const maxMonthlyBarValue = useMemo(() => {
    let maxVal = 0;
    for (const m of annual.months) {
      if (m.income > maxVal) maxVal = m.income;
      if (m.expense > maxVal) maxVal = m.expense;
    }
    return maxVal > 0 ? maxVal : 1;
  }, [annual.months]);

  const activeVariances =
    varianceFlow === 'expense'
      ? comparison.expenseVariances
      : comparison.incomeVariances;

  const hoveredMonth =
    hoveredMonthIdx !== null ? annual.months[hoveredMonthIdx] : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Análisis histórico y cierre fiscal · COP
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight text-[#1C1917]">
            Reportes y comparador
          </h1>
        </div>

        {/* Mode Switch */}
        <div
          role="tablist"
          aria-label="Tipo de reporte"
          className="inline-flex p-1 bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'comparator'}
            onClick={() => setActiveTab('comparator')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'comparator'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Comparador mes a mes</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'annual'}
            onClick={() => setActiveTab('annual')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'annual'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#6B645C] hover:text-[#1C1917]'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Resumen anual</span>
          </button>
        </div>
      </div>

      {/* TAB 1: MONTH-TO-MONTH COMPARATOR */}
      {activeTab === 'comparator' && (
        <div className="space-y-6">
          {/* Month Pickers */}
          <div className="surface-card rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
              <div>
                <label
                  htmlFor="compare-month-a"
                  className="block text-xs font-medium text-[#6B645C] mb-1"
                >
                  Mes principal (A)
                </label>
                <select
                  id="compare-month-a"
                  value={monthA}
                  onChange={(e) => setMonthA(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-medium text-[#1C1917] outline-none"
                >
                  {availableMonths.map((m) => (
                    <option key={`a-${m}`} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="compare-month-b"
                  className="block text-xs font-medium text-[#6B645C] mb-1"
                >
                  Comparar contra (B)
                </label>
                <select
                  id="compare-month-b"
                  value={monthB}
                  onChange={(e) => setMonthB(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-medium text-[#1C1917] outline-none"
                >
                  {availableMonths.map((m) => (
                    <option key={`b-${m}`} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMonthA(monthB);
                setMonthB(monthA);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Intercambiar</span>
            </button>
          </div>

          {/* 4 KPI Delta Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Ingresos */}
            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">Ingresos</p>
                {comparison.incomeDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-semibold num-tabular ${
                      comparison.incomeDeltaCOP >= 0
                        ? 'text-[#166534]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {comparison.incomeDeltaCOP >= 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {comparison.incomeDeltaPct > 0 ? '+' : ''}
                    {comparison.incomeDeltaPct}%
                  </span>
                )}
              </div>
              <p className="num-tabular text-xl font-semibold text-[#166534]">
                {formatCOP(comparison.incomeA)}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                vs. {formatCOP(comparison.incomeB)} ({formatCOP(comparison.incomeDeltaCOP, { showSign: true })})
              </p>
            </div>

            {/* Gastos */}
            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B645C]">Gastos</p>
                {comparison.expenseDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-semibold num-tabular ${
                      comparison.expenseDeltaCOP <= 0
                        ? 'text-[#166534]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {comparison.expenseDeltaCOP > 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {comparison.expenseDeltaPct > 0 ? '+' : ''}
                    {comparison.expenseDeltaPct}%
                  </span>
                )}
              </div>
              <p className="num-tabular text-xl font-semibold text-[#B91C1C]">
                {formatCOP(comparison.expenseA)}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                vs. {formatCOP(comparison.expenseB)} ({formatCOP(comparison.expenseDeltaCOP, { showSign: true })})
              </p>
            </div>

            {/* Balance neto */}
            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-[#6B645C]">Balance neto</p>
              <p
                className={`num-tabular text-xl font-semibold ${
                  comparison.netA >= 0 ? 'text-[#166534]' : 'text-[#B91C1C]'
                }`}
              >
                {formatCOP(comparison.netA, { showSign: comparison.netA !== 0 })}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                vs. {formatCOP(comparison.netB, { showSign: comparison.netB !== 0 })} (
                {formatCOP(comparison.netDeltaCOP, { showSign: true })})
              </p>
            </div>

            {/* Tasa de ahorro */}
            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-[#6B645C]">Tasa de ahorro</p>
              <p className="num-tabular text-xl font-semibold text-[#1C1917]">
                {comparison.savingsRateA !== null
                  ? `${comparison.savingsRateA}%`
                  : '—'}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                vs.{' '}
                {comparison.savingsRateB !== null
                  ? `${comparison.savingsRateB}%`
                  : '—'}{' '}
                · {comparison.txCountA} vs. {comparison.txCountB} movs.
              </p>
            </div>
          </div>

          {/* Category Variance Table */}
          <section className="surface-card rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFEAE1] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                  Variación por categoría
                </h2>
                <p className="text-xs text-[#6B645C]">
                  {formatMonthLabel(monthA)} comparado con {formatMonthLabel(monthB)}
                </p>
              </div>

              <div className="inline-flex p-0.5 bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setVarianceFlow('expense')}
                  className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                    varianceFlow === 'expense'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C]'
                  }`}
                >
                  Gastos
                </button>
                <button
                  type="button"
                  onClick={() => setVarianceFlow('income')}
                  className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                    varianceFlow === 'income'
                      ? 'bg-white text-[#1C1917] shadow-2xs'
                      : 'text-[#6B645C]'
                  }`}
                >
                  Ingresos
                </button>
              </div>
            </div>

            {activeVariances.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#6B645C]">
                No hay {varianceFlow === 'expense' ? 'gastos' : 'ingresos'} en los meses seleccionados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EFEAE1] text-[11px] font-semibold uppercase tracking-wider text-[#8C847A] bg-[#FAF8F5]">
                      <th className="py-3 px-5">Categoría</th>
                      <th className="py-3 px-4 text-right">
                        {formatMonthLabel(monthA)}
                      </th>
                      <th className="py-3 px-4 text-right">
                        {formatMonthLabel(monthB)}
                      </th>
                      <th className="py-3 px-5 text-right">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0ECE4] text-sm">
                    {activeVariances.map((row) => {
                      const favorable =
                        varianceFlow === 'expense'
                          ? row.deltaCOP <= 0
                          : row.deltaCOP >= 0;
                      return (
                        <tr key={row.categoryId} className="hover:bg-[#FAF8F5]/70">
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                                style={{ backgroundColor: row.colorHex }}
                              />
                              <span className="font-medium text-[#1C1917]">
                                {row.categoryName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right num-tabular font-medium text-[#1C1917]">
                            {formatCOP(row.amountA)}
                          </td>
                          <td className="py-3.5 px-4 text-right num-tabular text-[#6B645C]">
                            {formatCOP(row.amountB)}
                          </td>
                          <td
                            className={`py-3.5 px-5 text-right num-tabular font-semibold ${
                              row.deltaCOP === 0
                                ? 'text-[#8C847A]'
                                : favorable
                                  ? 'text-[#166534]'
                                  : 'text-[#B91C1C]'
                            }`}
                          >
                            {formatCOP(row.deltaCOP, {
                              showSign: row.deltaCOP !== 0,
                            })}
                            {row.deltaPct !== null && (
                              <span className="ml-1.5 text-xs font-normal opacity-85">
                                ({row.deltaPct > 0 ? '+' : ''}
                                {row.deltaPct}%)
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: ANNUAL FINANCIAL SUMMARY ("RESUMEN ANUAL") */}
      {activeTab === 'annual' && (
        <div className="space-y-6">
          {/* Year Picker + Quick Export Bar */}
          <div className="surface-card rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label
                htmlFor="annual-year-select"
                className="text-xs font-medium text-[#6B645C]"
              >
                Año fiscal
              </label>
              <select
                id="annual-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-9 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm font-semibold num-tabular text-[#1C1917] outline-none"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <span className="text-xs text-[#6B645C] num-tabular">
                {annual.totalTransactions}{' '}
                {annual.totalTransactions === 1 ? 'movimiento' : 'movimientos'} ·{' '}
                {annual.activeMonthsCount}{' '}
                {annual.activeMonthsCount === 1 ? 'mes con actividad' : 'meses con actividad'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportAnnualCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B4D3E]" />
                <span>Año en Excel/CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportAnnualPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Reporte PDF {selectedYear}</span>
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 4 Annual Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-[#6B645C]">
                Ingresos {selectedYear}
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#166534]">
                {formatCOP(annual.totalIncome)}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                Promedio {formatCOP(annual.avgMonthlyIncome)}/mes
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-[#6B645C]">
                Gastos {selectedYear}
              </p>
              <p className="num-tabular text-2xl font-semibold text-[#B91C1C]">
                {formatCOP(annual.totalExpense)}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                Promedio {formatCOP(annual.avgMonthlyExpense)}/mes
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-[#6B645C]">
                Ahorro neto anual
              </p>
              <p
                className={`num-tabular text-2xl font-semibold ${
                  annual.totalNet >= 0 ? 'text-[#166534]' : 'text-[#B91C1C]'
                }`}
              >
                {formatCOP(annual.totalNet, { showSign: annual.totalNet !== 0 })}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                {annual.savingsRatePct !== null
                  ? `Tasa de ahorro anual: ${annual.savingsRatePct}%`
                  : 'Registra ingresos para medir tasa'}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-[#6B645C]">
                Hitos del año
              </p>
              <p className="text-sm font-semibold text-[#1C1917]">
                {annual.bestSavingsMonth
                  ? `Mejor mes: ${annual.bestSavingsMonth.fullLabel}`
                  : 'Sin actividad'}
              </p>
              <p className="text-xs text-[#6B645C] num-tabular">
                {annual.highestExpenseMonth
                  ? `Mayor gasto: ${annual.highestExpenseMonth.fullLabel} (${formatCOP(annual.highestExpenseMonth.expense)})`
                  : 'Registra movimientos del año'}
              </p>
            </div>
          </div>

          {/* 12-Month Grouped SVG Bar Chart */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                  Evolución mensual {selectedYear}
                </h2>
                <p className="text-xs text-[#6B645C]">
                  {hoveredMonth
                    ? `${hoveredMonth.fullLabel}: Ingresos ${formatCOP(hoveredMonth.income)} · Gastos ${formatCOP(hoveredMonth.expense)} · Neto ${formatCOP(hoveredMonth.net, { showSign: hoveredMonth.net !== 0 })}`
                    : 'Pasa el cursor o toca cualquier mes para inspeccionar sus cifras'}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#6B645C]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1B4D3E]" />
                  Ingresos
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#C85A4B]" />
                  Gastos
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 720 220"
                className="w-full min-w-[540px] h-56"
                role="img"
                aria-label={`Gráfico anual de ingresos y gastos por mes en ${selectedYear}`}
                onMouseLeave={() => setHoveredMonthIdx(null)}
              >
                {/* Horizontal hairline grid */}
                {[0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 180 - ratio * 150;
                  return (
                    <line
                      key={ratio}
                      x1="12"
                      y1={y}
                      x2="708"
                      y2={y}
                      stroke="#EFEAE1"
                      strokeWidth="1"
                    />
                  );
                })}
                <line
                  x1="12"
                  y1="180"
                  x2="708"
                  y2="180"
                  stroke="#D6CEC2"
                  strokeWidth="1"
                />

                {annual.months.map((m, idx) => {
                  const slotX = 16 + idx * 57.5;
                  const incH = Math.max(
                    m.income > 0 ? 4 : 0,
                    (m.income / maxMonthlyBarValue) * 150,
                  );
                  const expH = Math.max(
                    m.expense > 0 ? 4 : 0,
                    (m.expense / maxMonthlyBarValue) * 150,
                  );
                  const isHovered = hoveredMonthIdx === idx;
                  return (
                    <g
                      key={m.monthKey}
                      onMouseEnter={() => setHoveredMonthIdx(idx)}
                      onClick={() => setHoveredMonthIdx(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={slotX}
                        y={20}
                        width={48}
                        height={188}
                        rx={6}
                        fill={isHovered ? '#F3EFE8' : 'transparent'}
                      />
                      <rect
                        x={slotX + 7}
                        y={180 - incH}
                        width={15}
                        height={incH}
                        rx={3}
                        fill="#1B4D3E"
                        opacity={hoveredMonthIdx !== null && !isHovered ? 0.5 : 1}
                      />
                      <rect
                        x={slotX + 26}
                        y={180 - expH}
                        width={15}
                        height={expH}
                        rx={3}
                        fill="#C85A4B"
                        opacity={hoveredMonthIdx !== null && !isHovered ? 0.5 : 1}
                      />
                      <text
                        x={slotX + 24}
                        y={200}
                        textAnchor="middle"
                        className="fill-[#6B645C] text-[11px] font-medium"
                      >
                        {m.shortLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>

          {/* 2-Column Breakdown: Top Categories + Top #Tags */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Expense Categories */}
            <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                  Principales rubros de gasto en {selectedYear}
                </h2>
                <p className="text-xs text-[#6B645C]">
                  Las categorías donde más se concentró tu flujo anual
                </p>
              </div>

              {annual.topExpenseCategories.length === 0 ? (
                <p className="text-sm text-[#6B645C] py-6">
                  Aún no hay gastos registrados en {selectedYear}.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {annual.topExpenseCategories.map((cat) => (
                    <div key={cat.categoryId} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#1C1917] truncate">
                          {cat.name}{' '}
                          <span className="text-[#8C847A] font-normal num-tabular">
                            · {cat.count}
                          </span>
                        </span>
                        <span className="num-tabular font-semibold text-[#1C1917] shrink-0">
                          {formatCOP(cat.amount)}{' '}
                          <span className="text-[#6B645C] font-normal">
                            ({cat.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(3, cat.pct)}%`,
                            backgroundColor: cat.colorHex,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Top #Tags & Colombian Renta Reference */}
            <div className="space-y-6">
              <section className="surface-card rounded-xl p-5 sm:p-6 space-y-3.5">
                <div>
                  <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                    Etiquetas y proyectos destacados
                  </h2>
                  <p className="text-xs text-[#6B645C]">
                    Agrupación anual por #etiquetas usadas en tus movimientos
                  </p>
                </div>

                {annual.topTags.length === 0 ? (
                  <p className="text-xs text-[#6B645C] py-3">
                    Agrega etiquetas como #viaje, #remodelación o #trabajo a tus movimientos para ver su costo total del año aquí.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0ECE4]">
                    {annual.topTags.map((entry) => (
                      <button
                        key={entry.tag}
                        type="button"
                        onClick={() => onSelectTag?.(entry.tag)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF8F5] -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1C1917]">
                          <Hash className="w-3.5 h-3.5 text-[#1B4D3E]" />
                          <span>{entry.tag}</span>
                          <span className="text-xs text-[#8C847A] font-normal num-tabular">
                            · {entry.count}
                          </span>
                        </span>
                        <span className="num-tabular text-sm font-semibold text-[#1C1917]">
                          {formatCOP(entry.amount)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Colombian Declaración de Renta Reference (UVT) */}
              <section className="surface-card rounded-xl p-5 sm:p-6 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-editorial text-lg font-medium text-[#1C1917]">
                    Referencia declaración de renta (Colombia)
                  </h2>
                  <span className="text-[11px] font-medium text-[#8C847A] num-tabular">
                    UVT ref. {formatCOP(UVT_2026_COP)}
                  </span>
                </div>
                <p className="text-xs text-[#6B645C] leading-relaxed">
                  Guía informativa frente a los topes DIAN de 1.400 UVT ({formatCOP(RENTA_THRESHOLD_COP)}) en ingresos o consumos y 4.500 UVT ({formatCOP(PATRIMONY_THRESHOLD_COP)}) en patrimonio bruto.
                </p>

                <div className="space-y-2.5 pt-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B645C]">Ingresos registrados vs. 1.400 UVT</span>
                    <span
                      className={`num-tabular font-semibold ${
                        annual.rentaReference.incomePctOfThreshold >= 100
                          ? 'text-[#B45309]'
                          : 'text-[#1C1917]'
                      }`}
                    >
                      {annual.rentaReference.incomePctOfThreshold}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B645C]">Gastos registrados vs. 1.400 UVT</span>
                    <span
                      className={`num-tabular font-semibold ${
                        annual.rentaReference.expensePctOfThreshold >= 100
                          ? 'text-[#B45309]'
                          : 'text-[#1C1917]'
                      }`}
                    >
                      {annual.rentaReference.expensePctOfThreshold}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B645C]">Activos registrados vs. 4.500 UVT</span>
                    <span
                      className={`num-tabular font-semibold ${
                        annual.rentaReference.patrimonyPctOfThreshold >= 100
                          ? 'text-[#B45309]'
                          : 'text-[#1C1917]'
                      }`}
                    >
                      {annual.rentaReference.patrimonyPctOfThreshold}%
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
