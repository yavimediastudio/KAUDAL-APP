import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { executeAnalystAction } from '../services/analystActionExecutor';
import {
  buildFinancialAnalystSnapshot,
  requestFinancialDiagnosis,
  sendAnalystChatMessage,
} from '../services/analystService';
import type {
  BinancePriceMap,
  BinanceUsdtCopQuote,
} from '../services/binanceService';
import type {
  AnalystActionItem,
  AnalystChatMessage,
  DiagnosisRisk,
  FinancialDiagnosis,
  HealthLabel,
} from '../types/analyst';
import type {
  Category,
  Debt,
  FinancialAccount,
  RecurringExpense,
  Transaction,
} from '../types/finance';
import { formatCOP, formatUSD } from '../utils/format';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import { PeriodNavigator } from './PeriodNavigator';

interface AnalystViewProps {
  userId: string;
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  accounts: FinancialAccount[];
  categories: Category[];
  debts: Debt[];
  transactions: Transaction[];
  recurringExpenses?: RecurringExpense[];
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  binancePrices: BinancePriceMap;
  loading: boolean;
  onNavigateAccounts: () => void;
  onNavigateDebts: () => void;
  onShowToast?: (text: string, tone?: 'neutral' | 'error') => void;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
}

function renderInlineBold(text: string): ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1917]">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{seg}</span>;
  });
}

function FormattedAnalystText({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#2F2A25]">
      {blocks.map((block, bIdx) => {
        const lines = block
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const isBulletList =
          lines.length > 0 && lines.every((l) => /^([-•*]|\d+\.)\s+/.test(l));

        if (isBulletList) {
          return (
            <ul
              key={bIdx}
              className="space-y-1.5 pl-4 list-disc marker:text-[#8C847A]"
            >
              {lines.map((line, lIdx) => {
                const cleaned = line.replace(/^([-•*]|\d+\.)\s+/, '');
                return <li key={lIdx}>{renderInlineBold(cleaned)}</li>;
              })}
            </ul>
          );
        }

        return (
          <p key={bIdx} className="whitespace-pre-line">
            {renderInlineBold(block)}
          </p>
        );
      })}
    </div>
  );
}

function getScoreTone(score: number): {
  textClass: string;
  barClass: string;
  borderClass: string;
} {
  if (score >= 75) {
    return {
      textClass: 'text-[#166534]',
      barClass: 'bg-[#1B4D3E]',
      borderClass: 'border-[#1B4D3E]',
    };
  }
  if (score >= 50) {
    return {
      textClass: 'text-[#925E18]',
      barClass: 'bg-[#A67432]',
      borderClass: 'border-[#A67432]',
    };
  }
  return {
    textClass: 'text-[#B91C1C]',
    barClass: 'bg-[#B91C1C]',
    borderClass: 'border-[#B91C1C]',
  };
}

function getHealthLabelStyle(label: HealthLabel): string {
  switch (label) {
    case 'Excelente':
    case 'Saludable':
      return 'text-[#166534]';
    case 'Estable':
      return 'text-[#925E18]';
    case 'Atención':
    case 'Crítico':
      return 'text-[#B91C1C]';
  }
}

function getSeverityMeta(severity: DiagnosisRisk['severity']): {
  label: string;
  accentClass: string;
  textClass: string;
} {
  if (severity === 'high') {
    return {
      label: 'Prioridad alta',
      accentClass: 'border-l-[#B91C1C]',
      textClass: 'text-[#B91C1C]',
    };
  }
  if (severity === 'medium') {
    return {
      label: 'Prioridad media',
      accentClass: 'border-l-[#A67432]',
      textClass: 'text-[#925E18]',
    };
  }
  return {
    label: 'Seguimiento',
    accentClass: 'border-l-[#4B5E6D]',
    textClass: 'text-[#4B5E6D]',
  };
}

export function AnalystView({
  userId,
  period,
  onChangePeriod,
  accounts,
  categories,
  debts,
  transactions,
  recurringExpenses = [],
  usdToCopRate,
  usdtCopQuote,
  binancePrices,
  loading,
  onNavigateAccounts,
  onNavigateDebts,
  onShowToast,
  pendingPrompt,
  onConsumePendingPrompt,
}: AnalystViewProps) {
  const monthKey = period.anchorDate.slice(0, 7);
  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const periodCashflow = useMemo(() => {
    let incomeCOP = 0;
    let expenseCOP = 0;
    for (const tx of transactions) {
      if (!isDateInPeriod(tx.date, periodBounds)) continue;
      if (tx.type === 'income') incomeCOP += tx.amount;
      else if (tx.type === 'expense') expenseCOP += tx.amount;
    }
    return {
      incomeCOP,
      expenseCOP,
      balanceCOP: incomeCOP - expenseCOP,
    };
  }, [transactions, periodBounds]);
  const [diagnosis, setDiagnosis] = useState<FinancialDiagnosis | null>(null);
  const [diagnosisAt, setDiagnosisAt] = useState<number | null>(null);
  const [diagnosisLoading, setDiagnosisLoading] = useState(false);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);

  const [messages, setMessages] = useState<AnalystChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [autoExecute, setAutoExecute] = useState(true);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!pendingPrompt) return;
    setInputText(pendingPrompt);
    onConsumePendingPrompt?.();
    requestAnimationFrame(() => {
      textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      textareaRef.current?.focus();
    });
  }, [pendingPrompt, onConsumePendingPrompt]);

  const latestContextRef = useRef({
    userId,
    accounts,
    categories,
    debts,
    recurringExpenses,
    usdToCopRate,
  });
  latestContextRef.current = {
    userId,
    accounts,
    categories,
    debts,
    recurringExpenses,
    usdToCopRate,
  };

  const snapshot = useMemo(
    () =>
      buildFinancialAnalystSnapshot({
        accounts,
        categories,
        debts,
        transactions,
        recurringExpenses,
        monthKey,
        usdToCopRate,
        usdtCopQuote,
        binancePrices,
      }),
    [
      accounts,
      categories,
      debts,
      transactions,
      recurringExpenses,
      monthKey,
      usdToCopRate,
      usdtCopQuote,
      binancePrices,
    ],
  );

  const querySuggestions = useMemo(() => {
    const prompts: string[] = [];

    const hasCreditCards = snapshot.accounts.some(
      (a) => a.kind === 'credit_card',
    );
    const cryptoSymbols = Array.from(
      new Set(
        snapshot.accounts
          .filter((a) => a.kind === 'crypto' && a.cryptoSymbol)
          .map((a) => a.cryptoSymbol),
      ),
    );

    if (hasCreditCards) {
      prompts.push(
        'Analiza el costo real de mis tarjetas de crédito, sus tasas y cuotas de manejo.',
      );
    }
    if (cryptoSymbols.length > 0) {
      const syms = cryptoSymbols.slice(0, 3).join(', ');
      prompts.push(
        `¿Cómo ves mi exposición en cripto (${syms}) frente al resto de mi patrimonio?`,
      );
    }
    prompts.push(
      '¿Cómo debería equilibrar mi Liquidez frente a mi bloque de Ahorro?',
    );
    if (snapshot.activeDebts.length > 0 || snapshot.loansCOP > 0) {
      prompts.push(
        '¿Qué estrategia me conviene para reducir mis deudas más rápido sin quedarme sin liquidez?',
      );
    } else {
      prompts.push(
        `Con mi flujo de ${snapshot.monthLabel}, ¿cuánto debería destinar a ahorro o inversión?`,
      );
    }

    return prompts.slice(0, 3);
  }, [snapshot]);

  const requestExamples = useMemo(() => {
    const examples: string[] = [];
    const copAccounts = accounts.filter(
      (a) => a.currency === 'COP' && a.kind !== 'credit_card' && a.kind !== 'loan',
    );

    if (copAccounts.length >= 2) {
      examples.push(
        `Pasa 200.000 de ${copAccounts[0].name} a ${copAccounts[1].name}`,
      );
    } else {
      examples.push(
        'Pasa 200.000 de mi cuenta de ahorro Nu a mi cajita Nu',
      );
    }

    const defaultSpendAccount =
      accounts.find((a) => a.consolidationGroup === 'liquidity') ??
      copAccounts[0];
    examples.push(
      defaultSpendAccount
        ? `Registra un gasto de 45.000 en almuerzo pagado desde ${defaultSpendAccount.name}`
        : 'Registra un gasto de 45.000 en alimentación de hoy',
    );

    examples.push(
      'Crea un gasto recurrente variable llamado Energía el día 15 de cada mes',
    );

    return examples.slice(0, 3);
  }, [accounts]);

  useEffect(() => {
    if (messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, chatLoading]);

  const updateActionState = (
    messageId: string,
    actionId: string,
    patch: Partial<AnalystActionItem>,
  ) => {
    setMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== messageId || !msg.actions) return msg;
        return {
          ...msg,
          actions: msg.actions.map((act) =>
            act.id === actionId ? { ...act, ...patch } : act,
          ),
        };
      }),
    );
  };

  const runSingleAction = async (
    messageId: string,
    action: AnalystActionItem,
  ) => {
    updateActionState(messageId, action.id, {
      status: 'executing',
      errorMessage: undefined,
    });

    const result = await executeAnalystAction(action, latestContextRef.current);

    if (result.ok) {
      updateActionState(messageId, action.id, {
        status: 'executed',
        resultMessage: result.message,
        errorMessage: undefined,
      });
      onShowToast?.(result.message, 'neutral');
    } else {
      updateActionState(messageId, action.id, {
        status: 'error',
        errorMessage: result.message,
      });
      onShowToast?.(result.message, 'error');
    }
  };

  const handleDismissAction = (messageId: string, actionId: string) => {
    updateActionState(messageId, actionId, { status: 'dismissed' });
  };

  const handlePrefillRequest = (template: string) => {
    setInputText(template);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleRunDiagnosis = async () => {
    setDiagnosisLoading(true);
    setDiagnosisError(null);
    try {
      const result = await requestFinancialDiagnosis(snapshot);
      setDiagnosis(result.diagnosis);
      setDiagnosisAt(result.generatedAt);
    } catch (err: unknown) {
      setDiagnosisError(
        err instanceof Error
          ? err.message
          : 'No pudimos generar el diagnóstico financiero.',
      );
    } finally {
      setDiagnosisLoading(false);
    }
  };

  const handleSendMessage = async (rawPrompt?: string, isRetry = false) => {
    const text = (rawPrompt ?? inputText).trim();
    if (!text || chatLoading) return;

    const previousMessages = isRetry
      ? messages.slice(0, -1)
      : messages;

    if (!isRetry) {
      const userMsg: AnalystChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
    }
    if (!rawPrompt) {
      setInputText('');
    }
    setChatError(null);
    setLastFailedPrompt(null);
    setChatLoading(true);

    try {
      const res = await sendAnalystChatMessage(snapshot, previousMessages, text);
      const modelMessageId = `model-${Date.now()}`;
      const actionItems: AnalystActionItem[] = res.actions.map((act) => ({
        ...act,
        status: autoExecute ? 'executing' : 'pending',
      }));

      const modelMsg: AnalystChatMessage = {
        id: modelMessageId,
        role: 'model',
        text: res.reply,
        actions: actionItems.length > 0 ? actionItems : undefined,
        createdAt: res.generatedAt,
      };

      setMessages((prev) => [...prev, modelMsg]);
      setChatLoading(false);

      if (autoExecute && actionItems.length > 0) {
        for (const item of actionItems) {
          await runSingleAction(modelMessageId, item);
        }
      }
    } catch (err: unknown) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'No se pudo obtener respuesta del analista.',
      );
      setLastFailedPrompt(text);
      setChatLoading(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSendMessage();
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const diagnosisTimeLabel = diagnosisAt
    ? new Intl.DateTimeFormat('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(diagnosisAt))
    : null;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#8C847A] mb-1.5">
            Asesoría y ejecución directa
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-medium text-[#1C1917] tracking-tight">
            Analista financiero IA
          </h1>
          <p className="text-sm text-[#6B645C] mt-1 max-w-2xl">
            Haz preguntas, consulta tus cifras o pídele que ejecute registros, traslados entre cuentas, gastos recurrentes y ajustes sobre tus finanzas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <PeriodNavigator period={period} onChangePeriod={onChangePeriod} />

          <button
            type="button"
            disabled={loading || diagnosisLoading}
            onClick={() => {
              void handleRunDiagnosis();
            }}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-55 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {diagnosisLoading ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : diagnosis ? (
              <RefreshCw className="w-4 h-4 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" />
            )}
            <span>
              {diagnosisLoading
                ? 'Analizando...'
                : diagnosis
                  ? 'Actualizar diagnóstico'
                  : 'Generar diagnóstico'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Financial Context Strip */}
      <section
        aria-label="Contexto financiero en vivo"
        className="surface-card rounded-xl p-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x lg:divide-[#E5DFD5]">
          <div className="lg:pr-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A]">
              Patrimonio neto
            </p>
            <p
              className={`num-tabular font-editorial text-xl font-medium mt-1 ${
                snapshot.netWorthCOP < 0 ? 'text-[#B91C1C]' : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(snapshot.netWorthCOP)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1 num-tabular">
              Activos {formatCOP(snapshot.totalAssetsCOP)} · Pasivos{' '}
              {formatCOP(snapshot.totalLiabilitiesCOP)}
            </p>
          </div>

          <div className="lg:px-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A]">
              Consolidado activos
            </p>
            <div className="mt-1.5 space-y-1 text-xs text-[#2F2A25] num-tabular">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B645C]">Ahorro</span>
                <span className="font-medium">
                  {formatCOP(snapshot.consolidation.ahorroCOP)} ({snapshot.consolidation.ahorroPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B645C]">Liquidez</span>
                <span className="font-medium">
                  {formatCOP(snapshot.consolidation.liquidityCOP)} ({snapshot.consolidation.liquidityPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B645C]">Inversión</span>
                <span className="font-medium">
                  {formatCOP(snapshot.consolidation.investmentCOP)} ({snapshot.consolidation.investmentPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B645C]">Binance / Cripto</span>
                <span className="font-medium">
                  {formatUSD(snapshot.consolidation.cryptoUSD)} ({snapshot.consolidation.cryptoPct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="lg:px-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A]">
              Flujo · {periodBounds.label}
            </p>
            <p
              className={`num-tabular font-editorial text-xl font-medium mt-1 ${
                periodCashflow.balanceCOP > 0
                  ? 'text-[#166534]'
                  : periodCashflow.balanceCOP < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(periodCashflow.balanceCOP, {
                showSign: periodCashflow.balanceCOP !== 0,
              })}
            </p>
            <p className="text-xs text-[#6B645C] mt-1 num-tabular">
              Ingresos {formatCOP(periodCashflow.incomeCOP)} · Gastos{' '}
              {formatCOP(periodCashflow.expenseCOP)}
            </p>
          </div>

          <div className="lg:pl-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A]">
              Base de análisis
            </p>
            <p className="num-tabular font-editorial text-xl font-medium text-[#1C1917] mt-1">
              {formatCOP(snapshot.usdToCopRate)}
              <span className="font-sans text-xs font-normal text-[#8C847A] ml-1.5">
                / USDT
              </span>
            </p>
            <p className="text-xs text-[#6B645C] mt-1">
              {snapshot.accounts.length} producto
              {snapshot.accounts.length === 1 ? '' : 's'} ·{' '}
              {snapshot.activeDebts.length} deuda
              {snapshot.activeDebts.length === 1 ? '' : 's'} ·{' '}
              {snapshot.usdtCopSource === 'manual' ? 'Tasa manual' : 'Binance en vivo'}
            </p>
          </div>
        </div>
      </section>

      {/* Primary Interactive Command & Query Workspace */}
      <section
        aria-label="Preguntas, consultas y solicitudes al analista IA"
        className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden"
      >
        {/* Workspace Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#E5DFD5] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-center shrink-0 mt-0.5">
              <MessageSquare className="w-4 h-4 text-[#1B4D3E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-xl font-medium text-[#1C1917] leading-tight">
                Preguntas, consultas y solicitudes
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Pregunta sobre tus saldos, tasas o escenarios, o pide directamente que registre gastos, ingresos, traslados entre cuentas, gastos recurrentes y abonos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Execution Mode Segmented Control */}
            <div
              role="group"
              aria-label="Modo de ejecución de solicitudes"
              className="inline-flex items-center bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setAutoExecute(true)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  autoExecute
                    ? 'bg-[#1B4D3E] text-white'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Ejecución directa
              </button>
              <button
                type="button"
                onClick={() => setAutoExecute(false)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  !autoExecute
                    ? 'bg-[#1B4D3E] text-white'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Pedir confirmación
              </button>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setChatError(null);
                  setLastFailedPrompt(null);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>

        {/* Conversation Feed or Categorized Quick Starters */}
        <div
          className={`px-5 sm:px-6 py-5 ${
            messages.length > 0
              ? 'max-h-[480px] overflow-y-auto space-y-4 bg-[#FAF8F5]/40'
              : 'bg-[#FAF8F5]/30'
          }`}
        >
          {messages.length === 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Column 1: Queries & Analysis */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8C847A] mb-2.5">
                  Consultas y análisis · clic para preguntar
                </p>
                <div className="space-y-2">
                  {querySuggestions.map((prompt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={loading || chatLoading}
                      onClick={() => {
                        void handleSendMessage(prompt);
                      }}
                      className="w-full text-left px-3.5 py-2.5 text-xs text-[#2F2A25] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-3 group disabled:opacity-50"
                    >
                      <span className="leading-snug">{prompt}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#8C847A] group-hover:text-[#1B4D3E] shrink-0 transition-colors" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Column 2: Executable Requests */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1B4D3E] mb-2.5">
                  Solicitudes que puedo hacer por ti · clic para editar y enviar
                </p>
                <div className="space-y-2">
                  {requestExamples.map((example, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={loading || chatLoading}
                      onClick={() => handlePrefillRequest(example)}
                      className="w-full text-left px-3.5 py-2.5 text-xs text-[#2F2A25] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] border-l-[3px] border-l-[#1B4D3E] rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-3 group disabled:opacity-50"
                    >
                      <span className="leading-snug">{example}</span>
                      <Zap className="w-3.5 h-3.5 text-[#1B4D3E] opacity-70 group-hover:opacity-100 shrink-0 transition-opacity" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'ml-auto max-w-3xl bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl px-4 py-3'
                    : 'max-w-4xl bg-white border border-[#E5DFD5] border-l-[3px] border-l-[#1B4D3E] rounded-xl px-4 sm:px-5 py-4 space-y-3'
                }
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8C847A]">
                  {msg.role === 'user' ? 'Tu solicitud' : 'Analista financiero'}
                </p>

                {msg.role === 'user' ? (
                  <p className="text-sm text-[#1C1917] leading-relaxed whitespace-pre-wrap">
                    {msg.text}
                  </p>
                ) : (
                  <>
                    <FormattedAnalystText text={msg.text} />

                    {msg.actions && msg.actions.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {msg.actions.map((action) => (
                          <div
                            key={action.id}
                            className={`rounded-lg border px-4 py-3 ${
                              action.status === 'executed'
                                ? 'bg-[#F2F7F4] border-[#C6DDD0]'
                                : action.status === 'error'
                                  ? 'bg-[#FEF2F2] border-[#FECACA]'
                                  : action.status === 'dismissed'
                                    ? 'bg-[#FAF8F5] border-[#E5DFD5] opacity-65'
                                    : 'bg-[#FAF8F5] border-[#D6CFC5]'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="mt-0.5 shrink-0">
                                  {action.status === 'executing' && (
                                    <Loader2 className="w-4 h-4 text-[#1B4D3E] animate-spin" />
                                  )}
                                  {action.status === 'executed' && (
                                    <CheckCircle2 className="w-4 h-4 text-[#166534]" />
                                  )}
                                  {action.status === 'pending' && (
                                    <Zap className="w-4 h-4 text-[#925E18]" />
                                  )}
                                  {action.status === 'error' && (
                                    <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
                                  )}
                                  {action.status === 'dismissed' && (
                                    <X className="w-4 h-4 text-[#8C847A]" />
                                  )}
                                </div>

                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <p className="text-sm font-medium text-[#1C1917]">
                                      {action.title}
                                    </p>
                                    <span
                                      className={`text-[10px] font-semibold uppercase tracking-[0.08em] ${
                                        action.status === 'executed'
                                          ? 'text-[#166534]'
                                          : action.status === 'error'
                                            ? 'text-[#B91C1C]'
                                            : action.status === 'executing'
                                              ? 'text-[#1B4D3E]'
                                              : action.status === 'dismissed'
                                                ? 'text-[#8C847A]'
                                                : 'text-[#925E18]'
                                      }`}
                                    >
                                      {action.status === 'executing'
                                        ? 'Ejecutando'
                                        : action.status === 'executed'
                                          ? 'Aplicada'
                                          : action.status === 'pending'
                                            ? 'Pendiente'
                                            : action.status === 'error'
                                              ? 'No completada'
                                              : 'Descartada'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#4A443D] mt-0.5 num-tabular">
                                    {action.summary}
                                  </p>
                                  {action.resultMessage && (
                                    <p className="text-xs text-[#166534] mt-1 font-medium">
                                      {action.resultMessage}
                                    </p>
                                  )}
                                  {action.errorMessage && (
                                    <p className="text-xs text-[#B91C1C] mt-1">
                                      {action.errorMessage}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {action.status === 'pending' && (
                                <div className="flex items-center gap-2 shrink-0 sm:ml-4">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void runSingleAction(msg.id, action);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-md transition-colors cursor-pointer"
                                  >
                                    <Play className="w-3 h-3" />
                                    <span>Ejecutar solicitud</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDismissAction(msg.id, action.id)
                                    }
                                    className="px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-white border border-[#E5DFD5] rounded-md transition-colors cursor-pointer"
                                  >
                                    Descartar
                                  </button>
                                </div>
                              )}

                              {action.status === 'error' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void runSingleAction(msg.id, action);
                                  }}
                                  className="px-3 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-[#FCA5A5] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer shrink-0"
                                >
                                  Reintentar
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))
          )}

          {chatLoading && (
            <div className="max-w-4xl bg-white border border-[#E5DFD5] border-l-[3px] border-l-[#1B4D3E] rounded-xl px-4 py-3.5 flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 text-[#1B4D3E] animate-spin shrink-0" />
              <span className="text-xs text-[#6B645C]">
                Analizando tu consulta y preparando respuesta...
              </span>
            </div>
          )}

          {chatError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                <p className="text-xs text-[#991B1B] leading-relaxed">
                  {chatError}
                </p>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  disabled={chatLoading}
                  onClick={() => {
                    void handleSendMessage(lastFailedPrompt, true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-[#FCA5A5] hover:bg-[#FEE2E2] rounded-md transition-colors cursor-pointer shrink-0"
                >
                  Reintentar
                </button>
              )}
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Prominent Composer Box */}
        <form
          onSubmit={handleFormSubmit}
          className="px-5 sm:px-6 py-4 border-t border-[#E5DFD5] bg-white"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1">
              <label htmlFor="analyst-command-input" className="sr-only">
                Escribe una pregunta, consulta o solicitud para el analista IA
              </label>
              <textarea
                id="analyst-command-input"
                ref={textareaRef}
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value.slice(0, 1500))}
                onKeyDown={handleTextareaKeyDown}
                disabled={loading || chatLoading}
                placeholder='Escribe una pregunta o solicitud… Ej. "Pasa 300.000 de Cuenta Nu a Cajita Nu", "Registra gasto de 60.000 en mercado con Bancolombia" o "¿Cuánto pago en cuotas de manejo?"'
                className="w-full resize-none bg-[#FAF8F5] focus:bg-white border border-[#D6CFC5] focus:border-[#1B4D3E] focus:outline-none rounded-lg px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9287] transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={loading || chatLoading || !inputText.trim()}
              className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-45 text-sm font-medium text-white transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px] text-[#8C847A]">
            <span>
              {autoExecute
                ? 'Modo ejecución directa activo: tus solicitudes operativas se aplican automáticamente en tus cuentas y movimientos.'
                : 'Modo confirmación activo: revisas cada solicitud antes de aplicarla.'}
            </span>
            <span className="num-tabular">
              {inputText.length > 1100
                ? `${inputText.length}/1500`
                : 'Enter para enviar · Shift+Enter nueva línea'}
            </span>
          </div>
        </form>
      </section>

      {/* Executive Financial Diagnosis Section */}
      <section aria-label="Diagnóstico financiero ejecutivo" className="space-y-6">
        {diagnosisError && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-[#991B1B]">
                  No se pudo completar el diagnóstico
                </p>
                <p className="text-xs text-[#7F1D1D] mt-0.5 leading-relaxed">
                  {diagnosisError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleRunDiagnosis();
              }}
              className="px-3.5 py-2 text-xs font-medium text-[#991B1B] bg-white border border-[#FCA5A5] hover:bg-[#FEE2E2] rounded-lg transition-colors cursor-pointer shrink-0"
            >
              Reintentar
            </button>
          </div>
        )}

        {diagnosisLoading && !diagnosis && (
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-7 sm:p-8 space-y-6">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-[#1B4D3E] animate-spin shrink-0" />
              <div>
                <p className="font-editorial text-lg font-medium text-[#1C1917]">
                  Preparando tu diagnóstico financiero...
                </p>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Evaluando tu consolidado de Ahorro, Liquidez y Binance, tasas y cuotas de manejo de tarjetas, deudas y flujo de {snapshot.monthLabel}.
                </p>
              </div>
            </div>
            <div className="space-y-3 animate-pulse">
              <div className="h-3 bg-[#F3EFE8] rounded w-3/4" />
              <div className="h-3 bg-[#F3EFE8] rounded w-full" />
              <div className="h-3 bg-[#F3EFE8] rounded w-5/6" />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-pulse pt-2">
              <div className="h-20 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg" />
              <div className="h-20 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg" />
              <div className="h-20 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg" />
              <div className="h-20 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg" />
            </div>
          </div>
        )}

        {!diagnosis && !diagnosisLoading && (
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#1B4D3E] mb-1.5">
                Informe ejecutivo bajo demanda
              </p>
              <h2 className="font-editorial text-xl sm:text-2xl font-medium text-[#1C1917] leading-snug">
                Diagnóstico financiero integral de {snapshot.monthLabel}
              </h2>
              <p className="text-sm text-[#6B645C] leading-relaxed mt-2">
                Genera un informe estructurado con puntaje de salud financiera, indicadores clave, fortalezas, alertas de riesgo en tarjetas o cripto y plan de acción priorizado.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  void handleRunDiagnosis();
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-55 rounded-lg transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Generar diagnóstico financiero</span>
              </button>
              <button
                type="button"
                onClick={onNavigateAccounts}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] transition-colors cursor-pointer"
              >
                <span>Revisar cuentas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {diagnosis && (
          <div className="space-y-6">
            {/* Score & Executive Summary Card */}
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-7">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pb-6 border-b border-[#E5DFD5]">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium uppercase tracking-[0.12em]">
                    <span className={getHealthLabelStyle(diagnosis.healthLabel)}>
                      Estado: {diagnosis.healthLabel}
                    </span>
                    {diagnosisTimeLabel && (
                      <span className="text-[#8C847A]">
                        Actualizado {diagnosisTimeLabel}
                      </span>
                    )}
                  </div>
                  <h2 className="font-editorial text-xl sm:text-2xl font-medium text-[#1C1917] leading-snug">
                    {diagnosis.headline}
                  </h2>
                  <p className="text-sm text-[#4A443D] leading-relaxed">
                    {diagnosis.executiveSummary}
                  </p>
                </div>

                {/* Numeric Health Score */}
                <div className="sm:w-36 shrink-0 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg p-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8C847A]">
                    Puntaje
                  </p>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span
                      className={`font-editorial text-4xl font-medium num-tabular ${
                        getScoreTone(diagnosis.healthScore).textClass
                      }`}
                    >
                      {diagnosis.healthScore}
                    </span>
                    <span className="text-xs text-[#8C847A] num-tabular">
                      / 100
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E5DFD5] rounded-full overflow-hidden mt-3">
                    <div
                      className={`h-full transition-all duration-500 ${
                        getScoreTone(diagnosis.healthScore).barClass
                      }`}
                      style={{
                        width: `${Math.max(4, Math.min(100, diagnosis.healthScore))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Key Ratios */}
              {diagnosis.keyRatios.length > 0 && (
                <div className="pt-6">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A] mb-3.5">
                    Indicadores clave
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {diagnosis.keyRatios.map((ratio, idx) => {
                      const accent =
                        ratio.status === 'positive'
                          ? 'border-l-[#1B4D3E]'
                          : ratio.status === 'warning'
                            ? 'border-l-[#B91C1C]'
                            : 'border-l-[#A67432]';
                      return (
                        <div
                          key={idx}
                          className={`bg-[#FAF8F5] border border-[#E5DFD5] border-l-[3px] ${accent} rounded-lg p-3.5`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-medium text-[#6B645C]">
                              {ratio.label}
                            </span>
                            <span className="text-sm font-semibold text-[#1C1917] num-tabular shrink-0">
                              {ratio.value}
                            </span>
                          </div>
                          <p className="text-xs text-[#575049] mt-1.5 leading-relaxed">
                            {ratio.assessment}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Strengths & Risks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Strengths */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-6">
                <div className="flex items-center gap-2 pb-3 border-b border-[#E5DFD5]">
                  <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0" />
                  <h3 className="font-editorial text-lg font-medium text-[#1C1917]">
                    Fortalezas
                  </h3>
                </div>
                <div className="divide-y divide-[#EFEAE2] mt-1">
                  {diagnosis.strengths.map((item, idx) => (
                    <div key={idx} className="py-3.5 first:pt-3 last:pb-0">
                      <p className="text-sm font-medium text-[#1C1917]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Risks */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-6">
                <div className="flex items-center gap-2 pb-3 border-b border-[#E5DFD5]">
                  <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                  <h3 className="font-editorial text-lg font-medium text-[#1C1917]">
                    Alertas y riesgos
                  </h3>
                </div>
                <div className="space-y-3 mt-4">
                  {diagnosis.risks.map((risk, idx) => {
                    const meta = getSeverityMeta(risk.severity);
                    return (
                      <div
                        key={idx}
                        className={`pl-3.5 border-l-2 ${meta.accentClass}`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-sm font-medium text-[#1C1917]">
                            {risk.title}
                          </p>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-[0.08em] shrink-0 ${meta.textClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                          {risk.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Action Plan */}
            {diagnosis.actionPlan.length > 0 && (
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-6">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C847A]">
                      Hoja de ruta
                    </p>
                    <h3 className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5">
                      Plan de acción recomendado
                    </h3>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={onNavigateAccounts}
                      className="text-[#1B4D3E] hover:underline font-medium cursor-pointer"
                    >
                      Ir a Cuentas
                    </button>
                    <span className="text-[#D6CFC5]">·</span>
                    <button
                      type="button"
                      onClick={onNavigateDebts}
                      className="text-[#1B4D3E] hover:underline font-medium cursor-pointer"
                    >
                      Ir a Deudas
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#EFEAE2]">
                  {diagnosis.actionPlan.map((action, idx) => (
                    <div
                      key={idx}
                      className="py-4 first:pt-4 last:pb-1 flex items-start gap-4"
                    >
                      <span className="font-editorial text-lg font-medium text-[#1B4D3E] num-tabular w-7 shrink-0 pt-0.5">
                        {String(action.priority || idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                          <p className="text-sm font-semibold text-[#1C1917]">
                            {action.title}
                          </p>
                          {action.impact && (
                            <span className="text-xs font-medium text-[#166534] shrink-0">
                              {action.impact}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#575049] mt-1.5 leading-relaxed">
                          {action.step}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-[#8C847A] mt-5 pt-4 border-t border-[#EFEAE2]">
                  Análisis informativo basado únicamente en los saldos, tasas y movimientos registrados en Kaudal. No constituye asesoría tributaria ni recomendación regulada de inversión.
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
