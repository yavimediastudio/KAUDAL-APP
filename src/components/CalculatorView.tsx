import {
  ArrowLeftRight,
  Calculator,
  Check,
  Copy,
  Delete,
  Percent,
  PiggyBank,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BinanceUsdtCopQuote } from '../services/binanceService';
import {
  formatCOP,
  formatCOPDigits,
  formatUSD,
  parseCOPInput,
  parseUSDInput,
  sanitizeUSDInput,
} from '../utils/format';
import { ProportionalBarChart } from './charts/ProportionalBarChart';

type CalculatorTab = 'standard' | 'percent_fx' | 'simulator';
type Operator = '+' | '−' | '×' | '÷';
type SimulatorMode = 'savings' | 'loan';

interface HistoryEntry {
  id: number;
  expression: string;
  result: number;
}

interface CalculatorViewProps {
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  onOpenNewTransaction: () => void;
}

function formatDisplayNumber(raw: string): string {
  if (raw === 'Error') return 'Error';
  const isNegative = raw.startsWith('-');
  const unsigned = isNegative ? raw.slice(1) : raw;
  const hasDot = unsigned.includes('.');
  const [intPart, decPart = ''] = unsigned.split('.');
  const intNum = Number(intPart || '0');
  const formattedInt = Number.isFinite(intNum)
    ? new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(intNum)
    : intPart;
  const sign = isNegative ? '−' : '';
  return hasDot ? `${sign}${formattedInt},${decPart}` : `${sign}${formattedInt}`;
}

function formatResultString(val: number): string {
  if (!Number.isFinite(val)) return 'Error';
  const rounded = Math.round(val * 100_000_000) / 100_000_000;
  if (Math.abs(rounded) >= 1e14) return 'Error';
  return String(rounded);
}

function applyBinaryOp(a: number, b: number, op: Operator): number {
  switch (op) {
    case '+':
      return a + b;
    case '−':
      return a - b;
    case '×':
      return a * b;
    case '÷':
      return b === 0 ? Number.NaN : a / b;
  }
}

export function CalculatorView({
  usdToCopRate,
  usdtCopQuote,
  onOpenNewTransaction,
}: CalculatorViewProps) {
  const [activeTab, setActiveTab] = useState<CalculatorTab>('standard');

  // --- Standard Calculator State ---
  const [display, setDisplay] = useState<string>('0');
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<Operator | null>(null);
  const [waitingForOperand, setWaitingForOperand] = useState<boolean>(false);
  const [expressionPreview, setExpressionPreview] = useState<string>('');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // --- Quick Converter & Percent State ---
  const [fxDirection, setFxDirection] = useState<'cop_to_usd' | 'usd_to_cop'>(
    'cop_to_usd',
  );
  const [fxCopInput, setFxCopInput] = useState<string>('1.000.000');
  const [fxUsdInput, setFxUsdInput] = useState<string>('100');

  const [pctBaseInput, setPctBaseInput] = useState<string>('500.000');
  const [pctRateInput, setPctRateInput] = useState<string>('19');
  const [splitPeople, setSplitPeople] = useState<string>('2');

  // --- Simulator State ---
  const [simMode, setSimMode] = useState<SimulatorMode>('savings');
  const [savInitialInput, setSavInitialInput] = useState<string>('2.000.000');
  const [savMonthlyInput, setSavMonthlyInput] = useState<string>('500.000');
  const [savRateEAInput, setSavRateEAInput] = useState<string>('11');
  const [savMonthsInput, setSavMonthsInput] = useState<string>('12');

  const [loanAmountInput, setLoanAmountInput] = useState<string>('5.000.000');
  const [loanRateMonthlyInput, setLoanRateMonthlyInput] = useState<string>('1.8');
  const [loanInstallmentsInput, setLoanInstallmentsInput] = useState<string>('12');

  const currentNumericValue = useMemo(() => {
    if (display === 'Error') return 0;
    const n = Number(display);
    return Number.isFinite(n) ? n : 0;
  }, [display]);

  const pushHistory = useCallback((expression: string, result: number) => {
    if (!Number.isFinite(result)) return;
    setHistory((prev) => [
      { id: Date.now() + Math.random(), expression, result },
      ...prev.slice(0, 11),
    ]);
  }, []);

  const inputDigit = useCallback(
    (digit: string) => {
      setDisplay((prev) => {
        if (prev === 'Error' || waitingForOperand) {
          setWaitingForOperand(false);
          return digit === '000' ? '0' : digit;
        }
        if (prev.replace('-', '').length >= 13) return prev;
        if (prev === '0') return digit === '000' ? '0' : digit;
        return `${prev}${digit}`;
      });
    },
    [waitingForOperand],
  );

  const inputDecimal = useCallback(() => {
    if (display === 'Error' || waitingForOperand) {
      setDisplay('0.');
      setWaitingForOperand(false);
      return;
    }
    if (!display.includes('.')) {
      setDisplay((prev) => `${prev}.`);
    }
  }, [display, waitingForOperand]);

  const clearAll = useCallback(() => {
    setDisplay('0');
    setStoredValue(null);
    setPendingOp(null);
    setWaitingForOperand(false);
    setExpressionPreview('');
  }, []);

  const handleBackspace = useCallback(() => {
    if (display === 'Error' || waitingForOperand) {
      setDisplay('0');
      setWaitingForOperand(false);
      return;
    }
    setDisplay((prev) => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) {
        return '0';
      }
      return prev.slice(0, -1);
    });
  }, [display, waitingForOperand]);

  const toggleSign = useCallback(() => {
    if (display === 'Error' || display === '0') return;
    setDisplay((prev) => (prev.startsWith('-') ? prev.slice(1) : `-${prev}`));
  }, [display]);

  const handlePercent = useCallback(() => {
    if (display === 'Error') return;
    const val = Number(display);
    if (!Number.isFinite(val)) return;
    const next =
      storedValue !== null && (pendingOp === '+' || pendingOp === '−')
        ? (storedValue * val) / 100
        : val / 100;
    setDisplay(formatResultString(next));
  }, [display, storedValue, pendingOp]);

  const handleOperator = useCallback(
    (nextOp: Operator) => {
      if (display === 'Error') {
        clearAll();
        return;
      }
      const inputVal = Number(display);
      if (storedValue === null) {
        setStoredValue(inputVal);
        setExpressionPreview(`${formatDisplayNumber(display)} ${nextOp}`);
      } else if (pendingOp && !waitingForOperand) {
        const computed = applyBinaryOp(storedValue, inputVal, pendingOp);
        const formatted = formatResultString(computed);
        setDisplay(formatted);
        if (formatted === 'Error') {
          setStoredValue(null);
          setPendingOp(null);
          setExpressionPreview('');
          setWaitingForOperand(true);
          return;
        }
        setStoredValue(computed);
        setExpressionPreview(`${formatDisplayNumber(formatted)} ${nextOp}`);
      } else {
        setExpressionPreview(
          `${formatDisplayNumber(formatResultString(storedValue))} ${nextOp}`,
        );
      }
      setPendingOp(nextOp);
      setWaitingForOperand(true);
    },
    [display, storedValue, pendingOp, waitingForOperand, clearAll],
  );

  const handleEquals = useCallback(() => {
    if (display === 'Error' || pendingOp === null || storedValue === null) {
      return;
    }
    const inputVal = Number(display);
    const computed = applyBinaryOp(storedValue, inputVal, pendingOp);
    const formatted = formatResultString(computed);
    const expr = `${formatDisplayNumber(formatResultString(storedValue))} ${pendingOp} ${formatDisplayNumber(display)}`;

    setDisplay(formatted);
    setExpressionPreview(`${expr} =`);
    if (formatted !== 'Error') {
      pushHistory(expr, computed);
    }
    setStoredValue(null);
    setPendingOp(null);
    setWaitingForOperand(true);
  }, [display, pendingOp, storedValue, pushHistory]);

  const applyQuickAction = useCallback(
    (kind: 'iva' | '4x1000' | 'add10k' | 'add50k' | 'add100k') => {
      if (display === 'Error') return;
      const val = Number(display);
      if (!Number.isFinite(val)) return;

      if (kind === 'iva') {
        const next = Math.round(val * 1.19);
        const formatted = formatResultString(next);
        setDisplay(formatted);
        setExpressionPreview(`${formatDisplayNumber(display)} + IVA 19% =`);
        pushHistory(`${formatDisplayNumber(display)} + IVA 19%`, next);
        setWaitingForOperand(true);
      } else if (kind === '4x1000') {
        const tax = Math.round(val * 0.004);
        const formatted = formatResultString(tax);
        setDisplay(formatted);
        setExpressionPreview(`4×1000 de ${formatDisplayNumber(display)} =`);
        pushHistory(`4×1000 de ${formatDisplayNumber(display)}`, tax);
        setWaitingForOperand(true);
      } else {
        const delta =
          kind === 'add10k' ? 10_000 : kind === 'add50k' ? 50_000 : 100_000;
        const next = val + delta;
        setDisplay(formatResultString(next));
        setWaitingForOperand(false);
      }
    },
    [display, pushHistory],
  );

  // Full desktop keyboard support when on Standard Calculator tab
  useEffect(() => {
    if (activeTab !== 'standard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        inputDecimal();
      } else if (e.key === '+') {
        e.preventDefault();
        handleOperator('+');
      } else if (e.key === '-') {
        e.preventDefault();
        handleOperator('−');
      } else if (e.key === '*') {
        e.preventDefault();
        handleOperator('×');
      } else if (e.key === '/') {
        e.preventDefault();
        handleOperator('÷');
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        clearAll();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    inputDigit,
    inputDecimal,
    handleOperator,
    handlePercent,
    handleEquals,
    handleBackspace,
    clearAll,
  ]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked in iframe; ignore silently
    }
  };

  // --- Derived values for Percent & FX ---
  const fxConverted = useMemo(() => {
    const safeRate = Math.max(usdToCopRate, 1);
    if (fxDirection === 'cop_to_usd') {
      const cop = parseCOPInput(fxCopInput);
      return {
        inputLabel: formatCOP(cop),
        outputLabel: formatUSD(cop / safeRate),
        rawCopy: (cop / safeRate).toFixed(2),
      };
    }
    const usd = parseUSDInput(fxUsdInput);
    const cop = Math.round(usd * safeRate);
    return {
      inputLabel: formatUSD(usd),
      outputLabel: formatCOP(cop),
      rawCopy: String(cop),
    };
  }, [fxDirection, fxCopInput, fxUsdInput, usdToCopRate]);

  const pctResults = useMemo(() => {
    const base = parseCOPInput(pctBaseInput);
    const rate = Math.max(0, Number(pctRateInput.replace(',', '.')) || 0);
    const people = Math.max(1, Math.min(100, Math.round(Number(splitPeople) || 1)));
    const portion = Math.round((base * rate) / 100);
    return {
      base,
      rate,
      people,
      portion,
      withAdd: base + portion,
      withDiscount: Math.max(0, base - portion),
      perPerson: Math.round(base / people),
      perPersonWithAdd: Math.round((base + portion) / people),
    };
  }, [pctBaseInput, pctRateInput, splitPeople]);

  // --- Derived values for Savings & Loan Simulator ---
  const savingsResult = useMemo(() => {
    const initial = parseCOPInput(savInitialInput);
    const monthly = parseCOPInput(savMonthlyInput);
    const rateEA = Math.max(0, Math.min(100, Number(savRateEAInput.replace(',', '.')) || 0));
    const months = Math.max(1, Math.min(360, Math.round(Number(savMonthsInput) || 1)));

    // Effective monthly rate from E.A.
    const monthlyRate = Math.pow(1 + rateEA / 100, 1 / 12) - 1;
    let balance = initial;
    for (let m = 0; m < months; m++) {
      balance = balance * (1 + monthlyRate) + monthly;
    }
    const totalContributed = initial + monthly * months;
    const totalYield = Math.max(0, Math.round(balance - totalContributed));
    const finalBalance = Math.round(balance);

    return {
      initial,
      monthly,
      months,
      rateEA,
      totalContributed,
      totalYield,
      finalBalance,
      monthlyYieldAtEnd: Math.round(finalBalance * monthlyRate),
    };
  }, [savInitialInput, savMonthlyInput, savRateEAInput, savMonthsInput]);

  const loanResult = useMemo(() => {
    const principal = parseCOPInput(loanAmountInput);
    const monthlyRatePct = Math.max(
      0,
      Math.min(30, Number(loanRateMonthlyInput.replace(',', '.')) || 0),
    );
    const n = Math.max(1, Math.min(360, Math.round(Number(loanInstallmentsInput) || 1)));
    const r = monthlyRatePct / 100;

    let monthlyPayment = 0;
    if (principal > 0) {
      if (r === 0) {
        monthlyPayment = principal / n;
      } else {
        monthlyPayment =
          (principal * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
      }
    }

    const totalPaid = Math.round(monthlyPayment * n);
    const totalInterest = Math.max(0, totalPaid - principal);
    const eaEquivalent = (Math.pow(1 + r, 12) - 1) * 100;

    return {
      principal,
      n,
      monthlyRatePct,
      eaEquivalent,
      monthlyPayment: Math.round(monthlyPayment),
      totalPaid,
      totalInterest,
    };
  }, [loanAmountInput, loanRateMonthlyInput, loanInstallmentsInput]);

  return (
    <div className="space-y-7">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Herramientas de cálculo · {usdtCopQuote ? 'USDT/COP Binance' : 'Tasa USD'}:{' '}
            <span className="num-tabular font-semibold text-[#1C1917]">
              {formatCOP(usdToCopRate)}
            </span>
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Calculadora financiera
          </h1>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Modo de calculadora"
          className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg self-start xl:self-auto overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'standard', label: 'Calculadora', icon: Calculator },
              { id: 'percent_fx', label: 'Divisas y %', icon: Percent },
              { id: 'simulator', label: 'Ahorro y cuotas', icon: PiggyBank },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: STANDARD CALCULATOR + HISTORY */}
      {activeTab === 'standard' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Tactile Calculator Pad */}
          <section
            aria-label="Calculadora rápida"
            className="lg:col-span-7 surface-card rounded-2xl p-5 sm:p-6 space-y-4"
          >
            {/* Screen Display */}
            <div className="bg-[#FAF8F5] border border-[#E5DFD5] rounded-xl px-5 py-4">
              <div className="flex items-center justify-between gap-2 min-h-[18px]">
                <span className="text-xs text-[#8C847A] num-tabular truncate">
                  {expressionPreview || 'Usa los botones o tu teclado'}
                </span>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void copyText('calc-display', String(Math.round(currentNumericValue)));
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#EFEAE1] rounded-md transition-colors cursor-pointer"
                  >
                    {copiedKey === 'calc-display' ? (
                      <>
                        <Check className="w-3 h-3 text-[#166534]" />
                        <span className="text-[#166534]">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <p
                aria-live="polite"
                className="num-tabular text-right text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1917] mt-2 break-all"
              >
                {display === 'Error' ? 'Error' : `$ ${formatDisplayNumber(display)}`}
              </p>

              <div className="mt-2 pt-2 border-t border-[#EFEAE1] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B645C] num-tabular">
                <span>
                  Equivale a{' '}
                  <strong className="font-semibold text-[#1C1917]">
                    {formatUSD(currentNumericValue / Math.max(usdToCopRate, 1))}
                  </strong>
                </span>
                <span>
                  4×1000:{' '}
                  <strong className="font-medium text-[#1C1917]">
                    {formatCOP(Math.round(Math.abs(currentNumericValue) * 0.004))}
                  </strong>
                </span>
              </div>
            </div>

            {/* Colombian Peso Quick Financial Shortcuts */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'iva', label: '+ IVA 19%' },
                  { id: '4x1000', label: '4×1000' },
                  { id: 'add10k', label: '+10k' },
                  { id: 'add50k', label: '+50k' },
                  { id: 'add100k', label: '+100k' },
                ] as const
              ).map((shortcut) => (
                <button
                  key={shortcut.id}
                  type="button"
                  onClick={() => applyQuickAction(shortcut.id)}
                  className="px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer num-tabular whitespace-nowrap"
                >
                  {shortcut.label}
                </button>
              ))}
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-4 gap-2.5">
              {/* Row 1 */}
              <button
                type="button"
                onClick={clearAll}
                className="h-13 rounded-xl bg-[#F3EFE8] hover:bg-[#E9E2D7] text-sm font-semibold text-[#B91C1C] transition-colors active:scale-[0.98] cursor-pointer"
              >
                AC
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Borrar último dígito"
                className="h-13 rounded-xl bg-[#F3EFE8] hover:bg-[#E9E2D7] text-[#1C1917] inline-flex items-center justify-center transition-colors active:scale-[0.98] cursor-pointer"
              >
                <Delete className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handlePercent}
                className="h-13 rounded-xl bg-[#F3EFE8] hover:bg-[#E9E2D7] text-base font-semibold text-[#1C1917] transition-colors active:scale-[0.98] cursor-pointer"
              >
                %
              </button>
              <button
                type="button"
                onClick={() => handleOperator('÷')}
                className={`h-13 rounded-xl text-lg font-semibold transition-colors active:scale-[0.98] cursor-pointer ${
                  pendingOp === '÷' && waitingForOperand
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-[#E9F0EC] hover:bg-[#DCE8E1] text-[#1B4D3E]'
                }`}
              >
                ÷
              </button>

              {/* Row 2 */}
              {['7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-lg font-semibold text-[#1C1917] num-tabular transition-colors active:scale-[0.98] cursor-pointer shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleOperator('×')}
                className={`h-13 rounded-xl text-lg font-semibold transition-colors active:scale-[0.98] cursor-pointer ${
                  pendingOp === '×' && waitingForOperand
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-[#E9F0EC] hover:bg-[#DCE8E1] text-[#1B4D3E]'
                }`}
              >
                ×
              </button>

              {/* Row 3 */}
              {['4', '5', '6'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-lg font-semibold text-[#1C1917] num-tabular transition-colors active:scale-[0.98] cursor-pointer shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleOperator('−')}
                className={`h-13 rounded-xl text-lg font-semibold transition-colors active:scale-[0.98] cursor-pointer ${
                  pendingOp === '−' && waitingForOperand
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-[#E9F0EC] hover:bg-[#DCE8E1] text-[#1B4D3E]'
                }`}
              >
                −
              </button>

              {/* Row 4 */}
              {['1', '2', '3'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-lg font-semibold text-[#1C1917] num-tabular transition-colors active:scale-[0.98] cursor-pointer shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleOperator('+')}
                className={`h-13 rounded-xl text-lg font-semibold transition-colors active:scale-[0.98] cursor-pointer ${
                  pendingOp === '+' && waitingForOperand
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-[#E9F0EC] hover:bg-[#DCE8E1] text-[#1B4D3E]'
                }`}
              >
                +
              </button>

              {/* Row 5 */}
              <button
                type="button"
                onClick={toggleSign}
                className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-sm font-semibold text-[#6B645C] transition-colors active:scale-[0.98] cursor-pointer"
              >
                ±
              </button>
              <button
                type="button"
                onClick={() => inputDigit('0')}
                className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-lg font-semibold text-[#1C1917] num-tabular transition-colors active:scale-[0.98] cursor-pointer shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => inputDigit('000')}
                className="h-13 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#E5DFD5] text-sm font-semibold text-[#1C1917] num-tabular transition-colors active:scale-[0.98] cursor-pointer shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
              >
                000
              </button>
              <button
                type="button"
                onClick={handleEquals}
                className="h-13 rounded-xl bg-[#1B4D3E] hover:bg-[#143D31] text-xl font-semibold text-white transition-colors active:scale-[0.98] cursor-pointer"
              >
                =
              </button>
            </div>

            {/* Bottom Utility Row */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={inputDecimal}
                className="px-3 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
              >
                Coma decimal (,)
              </button>
              <button
                type="button"
                onClick={onOpenNewTransaction}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Registrar movimiento</span>
              </button>
            </div>
          </section>

          {/* Right 5 cols: Calculation Tape / History */}
          <section
            aria-label="Historial de cálculos"
            className="lg:col-span-5 surface-card rounded-2xl p-5 sm:p-6 flex flex-col"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#EFEAE1]">
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                  Historial reciente
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Toca cualquier resultado para retomarlo
                </p>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  aria-label="Limpiar historial"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-[#1C1917]">
                  Sin operaciones todavía
                </p>
                <p className="text-xs text-[#6B645C] max-w-xs mx-auto leading-relaxed">
                  Cada operación que resuelvas con <strong className="font-medium">=</strong>, IVA 19% o 4×1000 aparecerá aquí para reutilizarla rápido.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0ECE4] mt-2 max-h-[380px] overflow-y-auto">
                {history.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setDisplay(formatResultString(entry.result));
                      setExpressionPreview(entry.expression);
                      setWaitingForOperand(true);
                    }}
                    className="w-full py-3 px-2 text-right hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-[#8C847A] num-tabular">
                      {entry.expression}
                    </p>
                    <p className="text-base font-semibold text-[#1C1917] num-tabular mt-0.5">
                      {formatCOP(entry.result)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CURRENCY CONVERTER & PERCENTAGES */}
      {activeTab === 'percent_fx' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Live COP <-> USD / USDT Converter */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#EFEAE1]">
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                  Conversor COP ↔ USD / USDT
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Tasa activa: {formatCOP(usdToCopRate)} por dólar
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setFxDirection((prev) =>
                    prev === 'cop_to_usd' ? 'usd_to_cop' : 'cop_to_usd',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Invertir</span>
              </button>
            </div>

            <div className="space-y-4">
              {fxDirection === 'cop_to_usd' ? (
                <div>
                  <label
                    htmlFor="fx-cop"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Monto en Pesos Colombianos (COP)
                  </label>
                  <input
                    id="fx-cop"
                    type="text"
                    inputMode="numeric"
                    value={fxCopInput}
                    onChange={(e) => setFxCopInput(formatCOPDigits(e.target.value))}
                    placeholder="1.000.000"
                    className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base font-medium num-tabular text-[#1C1917] outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="fx-usd"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Monto en Dólares / USDT (USD)
                  </label>
                  <input
                    id="fx-usd"
                    type="text"
                    inputMode="decimal"
                    value={fxUsdInput}
                    onChange={(e) => setFxUsdInput(sanitizeUSDInput(e.target.value))}
                    placeholder="100"
                    className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base font-medium num-tabular text-[#1C1917] outline-none"
                  />
                </div>
              )}

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1] flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#6B645C]">
                    {fxDirection === 'cop_to_usd'
                      ? 'Resultado en USD / USDT'
                      : 'Resultado en Pesos (COP)'}
                  </p>
                  <p className="num-tabular text-2xl font-semibold text-[#1B4D3E] mt-1">
                    {fxConverted.outputLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void copyText('fx-result', fxConverted.rawCopy);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'fx-result' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#166534]" />
                      <span className="text-[#166534]">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Percentages, Discounts, IVA & Bill Split */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="pb-4 border-b border-[#EFEAE1]">
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                Porcentajes, descuentos y división
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Calcula IVA, propinas, descuentos o cuánto le toca a cada persona
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="pct-base"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Valor base (COP)
                </label>
                <input
                  id="pct-base"
                  type="text"
                  inputMode="numeric"
                  value={pctBaseInput}
                  onChange={(e) => setPctBaseInput(formatCOPDigits(e.target.value))}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="pct-rate"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Porcentaje (%)
                </label>
                <input
                  id="pct-rate"
                  type="text"
                  inputMode="decimal"
                  value={pctRateInput}
                  onChange={(e) => setPctRateInput(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                />
              </div>
            </div>

            {/* Quick preset % buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {['5', '10', '15', '19', '20', '30'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPctRateInput(preset)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer num-tabular ${
                    pctRateInput === preset
                      ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                      : 'bg-[#FAF8F5] text-[#6B645C] border-[#E5DFD5] hover:text-[#1C1917]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                <p className="text-[11px] text-[#6B645C]">
                  {pctResults.rate}% exacto
                </p>
                <p className="num-tabular text-base font-semibold text-[#1C1917] mt-1">
                  {formatCOP(pctResults.portion)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                <p className="text-[11px] text-[#6B645C]">
                  Con +{pctResults.rate}%
                </p>
                <p className="num-tabular text-base font-semibold text-[#166534] mt-1">
                  {formatCOP(pctResults.withAdd)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                <p className="text-[11px] text-[#6B645C]">
                  Con −{pctResults.rate}%
                </p>
                <p className="num-tabular text-base font-semibold text-[#B91C1C] mt-1">
                  {formatCOP(pctResults.withDiscount)}
                </p>
              </div>
            </div>

            {/* Split between N people */}
            <div className="pt-3 border-t border-[#EFEAE1] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="split-people"
                  className="text-xs font-medium text-[#6B645C]"
                >
                  Dividir entre
                </label>
                <input
                  id="split-people"
                  type="number"
                  min={1}
                  max={100}
                  value={splitPeople}
                  onChange={(e) => setSplitPeople(e.target.value)}
                  className="w-16 h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs font-semibold num-tabular text-center text-[#1C1917] outline-none"
                />
                <span className="text-xs text-[#6B645C]">
                  {pctResults.people === 1 ? 'persona' : 'personas'}
                </span>
              </div>

              <div className="text-right text-xs num-tabular">
                <p className="font-semibold text-[#1C1917]">
                  {formatCOP(pctResults.perPerson)} / persona
                </p>
                <p className="text-[11px] text-[#6B645C]">
                  Con +{pctResults.rate}%: {formatCOP(pctResults.perPersonWithAdd)}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SAVINGS COMPOUNDING & LOAN INSTALLMENTS SIMULATOR */}
      {activeTab === 'simulator' && (
        <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EFEAE1]">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                {simMode === 'savings'
                  ? 'Simulador de ahorro y rendimientos (E.A.)'
                  : 'Simulador de crédito y cuotas'}
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                {simMode === 'savings'
                  ? 'Proyecta Cajitas Nu, CDTs o ahorro programado con interés compuesto'
                  : 'Calcula la cuota mensual fija y el costo real de intereses de una compra o préstamo'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg">
              <button
                type="button"
                onClick={() => setSimMode('savings')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  simMode === 'savings'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Ahorro / CDT
              </button>
              <button
                type="button"
                onClick={() => setSimMode('loan')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  simMode === 'loan'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Cuotas / Crédito
              </button>
            </div>
          </div>

          {simMode === 'savings' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <label
                    htmlFor="sav-initial"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Capital inicial (COP)
                  </label>
                  <input
                    id="sav-initial"
                    type="text"
                    inputMode="numeric"
                    value={savInitialInput}
                    onChange={(e) => setSavInitialInput(formatCOPDigits(e.target.value))}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sav-monthly"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Aporte mensual adicional (COP)
                  </label>
                  <input
                    id="sav-monthly"
                    type="text"
                    inputMode="numeric"
                    value={savMonthlyInput}
                    onChange={(e) => setSavMonthlyInput(formatCOPDigits(e.target.value))}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sav-rate"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Tasa E.A. (%)
                    </label>
                    <input
                      id="sav-rate"
                      type="text"
                      inputMode="decimal"
                      value={savRateEAInput}
                      onChange={(e) => setSavRateEAInput(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sav-months"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Plazo (meses)
                    </label>
                    <input
                      id="sav-months"
                      type="number"
                      min={1}
                      max={360}
                      value={savMonthsInput}
                      onChange={(e) => setSavMonthsInput(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Saldo proyectado</p>
                    <p className="num-tabular text-xl font-semibold text-[#1B4D3E] mt-1">
                      {formatCOP(savingsResult.finalBalance)}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5 num-tabular">
                      En {savingsResult.months}{' '}
                      {savingsResult.months === 1 ? 'mes' : 'meses'}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Total aportado</p>
                    <p className="num-tabular text-xl font-semibold text-[#1C1917] mt-1">
                      {formatCOP(savingsResult.totalContributed)}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5">
                      Tu capital propio
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Rendimientos ganados</p>
                    <p className="num-tabular text-xl font-semibold text-[#166534] mt-1">
                      {formatCOP(savingsResult.totalYield, { type: 'income' })}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5 num-tabular">
                      ≈ {formatCOP(savingsResult.monthlyYieldAtEnd)}/mes al cierre
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#FAF8F5]/70 border border-[#EFEAE1]">
                  <p className="text-xs font-medium text-[#6B645C] mb-2.5">
                    Proporción entre capital aportado y rendimientos
                  </p>
                  <ProportionalBarChart
                    segments={[
                      {
                        id: 'capital',
                        label: 'Capital aportado',
                        value: savingsResult.totalContributed,
                        color: '#4B5E6D',
                      },
                      {
                        id: 'yield',
                        label: 'Rendimientos',
                        value: savingsResult.totalYield,
                        color: '#1B4D3E',
                      },
                    ]}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <label
                    htmlFor="loan-amount"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Monto a financiar (COP)
                  </label>
                  <input
                    id="loan-amount"
                    type="text"
                    inputMode="numeric"
                    value={loanAmountInput}
                    onChange={(e) => setLoanAmountInput(formatCOPDigits(e.target.value))}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="loan-rate"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Tasa mensual (% M.V.)
                    </label>
                    <input
                      id="loan-rate"
                      type="text"
                      inputMode="decimal"
                      value={loanRateMonthlyInput}
                      onChange={(e) => setLoanRateMonthlyInput(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="loan-installments"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Número de cuotas
                    </label>
                    <input
                      id="loan-installments"
                      type="number"
                      min={1}
                      max={360}
                      value={loanInstallmentsInput}
                      onChange={(e) => setLoanInstallmentsInput(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-[#6B645C] pt-1">
                  <span>Equivalente efectivo anual:</span>
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {loanResult.eaEquivalent.toFixed(2).replace('.', ',')}% E.A.
                  </span>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Cuota mensual</p>
                    <p className="num-tabular text-xl font-semibold text-[#1C1917] mt-1">
                      {formatCOP(loanResult.monthlyPayment)}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5 num-tabular">
                      Durante {loanResult.n}{' '}
                      {loanResult.n === 1 ? 'mes' : 'meses'}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Total intereses</p>
                    <p className="num-tabular text-xl font-semibold text-[#B91C1C] mt-1">
                      {formatCOP(loanResult.totalInterest)}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5">
                      Costo financiero
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-xs text-[#6B645C]">Total a pagar</p>
                    <p className="num-tabular text-xl font-semibold text-[#1C1917] mt-1">
                      {formatCOP(loanResult.totalPaid)}
                    </p>
                    <p className="text-[11px] text-[#8C847A] mt-0.5">
                      Capital + intereses
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#FAF8F5]/70 border border-[#EFEAE1]">
                  <p className="text-xs font-medium text-[#6B645C] mb-2.5">
                    Desglose del pago total (capital frente a intereses)
                  </p>
                  <ProportionalBarChart
                    segments={[
                      {
                        id: 'principal',
                        label: 'Capital financiado',
                        value: loanResult.principal,
                        color: '#1B4D3E',
                      },
                      {
                        id: 'interest',
                        label: 'Intereses totales',
                        value: loanResult.totalInterest,
                        color: '#C85A4B',
                      },
                    ]}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (simMode === 'savings') {
                  setSavInitialInput('2.000.000');
                  setSavMonthlyInput('500.000');
                  setSavRateEAInput('11');
                  setSavMonthsInput('12');
                } else {
                  setLoanAmountInput('5.000.000');
                  setLoanRateMonthlyInput('1.8');
                  setLoanInstallmentsInput('12');
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restablecer valores de ejemplo</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
