import { auth } from '../lib/firebase';
import type {
  AnalystAccountSnapshot,
  AnalystCategoryFlowSnapshot,
  AnalystCategorySnapshot,
  AnalystChatMessage,
  AnalystDebtSnapshot,
  AnalystProposedAction,
  AnalystRecurringSnapshot,
  FinancialAnalystSnapshot,
  FinancialDiagnosis,
} from '../types/analyst';
import {
  toMonthlyRecurringAmount,
  type Category,
  type Debt,
  type FinancialAccount,
  type RecurringExpense,
  type Transaction,
} from '../types/finance';
import { apiUrl } from '../utils/apiBase';
import {
  computePortfolioConsolidation,
  formatMonthLabel,
  getTodayDateKey,
  resolveAccountConsolidationGroup,
  resolveAccountLiveValuation,
  toCOP,
} from '../utils/format';
import { extractApiResponseMessage } from '../utils/apiResponse';
import type { BinancePriceMap, BinanceUsdtCopQuote } from './binanceService';

export function buildFinancialAnalystSnapshot(params: {
  accounts: FinancialAccount[];
  categories?: Category[];
  debts: Debt[];
  transactions: Transaction[];
  recurringExpenses?: RecurringExpense[];
  monthKey: string;
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  binancePrices: BinancePriceMap;
}): FinancialAnalystSnapshot {
  const {
    accounts,
    categories = [],
    debts,
    transactions,
    recurringExpenses = [],
    monthKey,
    usdToCopRate,
    usdtCopQuote,
    binancePrices,
  } = params;

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  const monthTransactions = transactions.filter((tx) => tx.monthKey === monthKey);
  let incomeCOP = 0;
  let expenseCOP = 0;
  let cashflowTxCount = 0;
  const expenseByCategory = new Map<string, number>();
  const incomeByCategory = new Map<string, number>();

  for (const tx of monthTransactions) {
    if (tx.type === 'income') {
      incomeCOP += tx.amount;
      cashflowTxCount += 1;
      incomeByCategory.set(
        tx.categoryName || 'Otros ingresos',
        (incomeByCategory.get(tx.categoryName || 'Otros ingresos') ?? 0) + tx.amount,
      );
    } else if (tx.type === 'expense') {
      expenseCOP += tx.amount;
      cashflowTxCount += 1;
      expenseByCategory.set(
        tx.categoryName || 'Otros gastos',
        (expenseByCategory.get(tx.categoryName || 'Otros gastos') ?? 0) + tx.amount,
      );
    }
  }

  const balanceCOP = incomeCOP - expenseCOP;
  const savingsRatePct =
    incomeCOP > 0 ? Math.round((balanceCOP / incomeCOP) * 1000) / 10 : null;

  const toCategoryList = (
    map: Map<string, number>,
    total: number,
  ): AnalystCategoryFlowSnapshot[] =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, amountCOP]) => ({
        name,
        amountCOP: Math.round(amountCOP),
        sharePct: total > 0 ? Math.round((amountCOP / total) * 100) : 0,
      }));

  const accountSnapshots: AnalystAccountSnapshot[] = accounts
    .slice(0, 40)
    .map((acc) => {
      const valuation = resolveAccountLiveValuation(
        acc,
        usdToCopRate,
        binancePrices,
      );
      return {
        id: acc.id,
        name: acc.name,
        institution: acc.institution,
        kind: acc.kind,
        consolidationGroup: resolveAccountConsolidationGroup(acc),
        currency: acc.currency,
        balanceNative: acc.balance,
        valueCOP: valuation.valueCOP,
        valueUSD: valuation.valueUSD,
        annualRate: acc.annualRate || 0,
        yieldEarnedCOP:
          acc.yieldEarned > 0
            ? toCOP(acc.yieldEarned, acc.currency, usdToCopRate)
            : 0,
        creditLimitCOP:
          acc.creditLimit > 0
            ? toCOP(acc.creditLimit, acc.currency, usdToCopRate)
            : 0,
        purchaseRate: acc.purchaseRate || 0,
        cashAdvanceRate: acc.cashAdvanceRate || 0,
        latePaymentRate: acc.latePaymentRate || 0,
        managementFeeCOP: Math.max(0, Math.round(acc.managementFee || 0)),
        cryptoSymbol: acc.cryptoSymbol || '',
        cryptoQuantity: acc.cryptoQuantity || 0,
        unitPriceUSD: valuation.unitPriceUSD,
        change24hPct: valuation.change24hPct,
      };
    });

  const activeDebts: AnalystDebtSnapshot[] = debts
    .filter((d) => d.status === 'active')
    .slice(0, 25)
    .map((d) => ({
      id: d.id,
      title: d.title,
      creditor: d.creditor,
      totalAmountCOP: Math.round(d.totalAmount),
      paidAmountCOP: Math.round(d.paidAmount),
      remainingAmountCOP: Math.max(0, Math.round(d.totalAmount - d.paidAmount)),
      dueDate: d.dueDate || '',
    }));

  const categorySnapshots: AnalystCategorySnapshot[] = categories
    .slice(0, 40)
    .map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    }));

  const totalAssets = consolidation.totalAssetsCOP;
  const ahorroPct =
    totalAssets > 0 ? Math.round((consolidation.ahorroCOP / totalAssets) * 100) : 0;
  const liquidityPct =
    totalAssets > 0
      ? Math.round((consolidation.liquidityCOP / totalAssets) * 100)
      : 0;
  const investmentPct =
    totalAssets > 0
      ? Math.round((consolidation.investmentCOP / totalAssets) * 100)
      : 0;
  const cryptoPct =
    totalAssets > 0 ? Math.round((consolidation.cryptoCOP / totalAssets) * 100) : 0;

  const utilizationPct =
    consolidation.creditCardsLimitCOP > 0
      ? Math.round(
          (consolidation.creditCardsUsedCOP / consolidation.creditCardsLimitCOP) *
            100,
        )
      : 0;

  const activeRecurring: AnalystRecurringSnapshot[] = recurringExpenses
    .filter((r) => r.active)
    .slice(0, 30)
    .map((r) => ({
      id: r.id,
      name: r.name,
      provider: r.provider,
      amountCOP: Math.round(r.amount),
      variableAmount: Boolean(r.variableAmount),
      section: r.section === 'work' ? 'work' : 'personal',
      monthlyEquivalentCOP: toMonthlyRecurringAmount(r.amount, r.frequency),
      frequency: r.frequency,
      billingDay: r.billingDay,
      categoryName: r.categoryName,
      autoDebit: r.autoDebit,
      paidThisMonth: r.lastPaidMonth === monthKey,
    }));

  const recurringMonthlyTotalCOP = activeRecurring.reduce(
    (sum, r) => sum + r.monthlyEquivalentCOP,
    0,
  );

  return {
    todayDate: getTodayDateKey(),
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    usdToCopRate,
    usdtCopSource: usdtCopQuote?.source ?? 'manual',
    netWorthCOP: consolidation.netWorthCOP,
    totalAssetsCOP: consolidation.totalAssetsCOP,
    totalLiabilitiesCOP: consolidation.totalLiabilitiesCOP,
    consolidation: {
      ahorroCOP: consolidation.ahorroCOP,
      ahorroPct,
      liquidityCOP: consolidation.liquidityCOP,
      liquidityPct,
      investmentCOP: consolidation.investmentCOP,
      investmentPct,
      cryptoCOP: consolidation.cryptoCOP,
      cryptoUSD: consolidation.cryptoUSD,
      cryptoPct,
      cryptoWeightedChange24hPct: consolidation.cryptoWeightedChange24hPct,
    },
    yieldEarned: {
      totalCOP: consolidation.totalYieldEarnedCOP,
      totalUSD: consolidation.totalYieldEarnedUSD,
      yieldingAccountCount: consolidation.yieldingAccountCount,
    },
    creditCards: {
      usedCOP: consolidation.creditCardsUsedCOP,
      limitCOP: consolidation.creditCardsLimitCOP,
      availableCOP: consolidation.creditCardsAvailableCOP,
      utilizationPct,
      totalMonthlyManagementFeeCOP: consolidation.creditCardsManagementFeeCOP,
    },
    loansCOP: consolidation.loansAccountsCOP,
    standaloneDebtsCOP: consolidation.standaloneDebtsCOP,
    monthlyCashflow: {
      incomeCOP: Math.round(incomeCOP),
      expenseCOP: Math.round(expenseCOP),
      balanceCOP: Math.round(balanceCOP),
      savingsRatePct,
      transactionCount: cashflowTxCount,
      topExpenseCategories: toCategoryList(expenseByCategory, expenseCOP),
      topIncomeCategories: toCategoryList(incomeByCategory, incomeCOP),
    },
    recurringMonthlyTotalCOP,
    recurringExpenses: activeRecurring,
    categories: categorySnapshots,
    accounts: accountSnapshots,
    activeDebts,
  };
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

const ANALYST_CLIENT_TIMEOUT_MS = 75_000;

async function postAnalystJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ANALYST_CLIENT_TIMEOUT_MS);
  try {
    return await fetch(apiUrl(url), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La consulta tardó demasiado porque el servicio de IA está con alta demanda temporal. Intenta de nuevo en unos segundos.',
      );
    }
    throw new Error(
      'No pudimos conectar con el servidor del analista IA. Verifica tu conexión e intenta nuevamente.',
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestFinancialDiagnosis(
  snapshot: FinancialAnalystSnapshot,
): Promise<{ diagnosis: FinancialDiagnosis; generatedAt: number }> {
  const headers = await getAuthHeaders();
  const res = await postAnalystJson('/api/analyst/diagnose', headers, {
    snapshot,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    diagnosis?: FinancialDiagnosis;
    generatedAt?: number;
    error?: unknown;
  };

  if (!res.ok || !payload.diagnosis) {
    const fallback =
      res.status === 503
        ? 'El servicio de IA está con alta demanda temporal. Intenta de nuevo en unos segundos.'
        : 'No se pudo generar el diagnóstico financiero en este momento.';
    throw new Error(extractApiResponseMessage(payload, res.status, fallback));
  }

  return {
    diagnosis: payload.diagnosis,
    generatedAt: payload.generatedAt || Date.now(),
  };
}

export async function sendAnalystChatMessage(
  snapshot: FinancialAnalystSnapshot,
  history: AnalystChatMessage[],
  message: string,
): Promise<{
  reply: string;
  actions: AnalystProposedAction[];
  generatedAt: number;
}> {
  const headers = await getAuthHeaders();
  const compactHistory = history.slice(-12).map((item) => {
    const actionNotes =
      item.actions && item.actions.length > 0
        ? `\n[Acciones ejecutadas: ${item.actions
            .map(
              (a) =>
                `${a.title} (${a.status}${a.resultMessage ? `: ${a.resultMessage}` : ''})`,
            )
            .join('; ')}]`
        : '';
    return {
      role: item.role,
      text: `${item.text}${actionNotes}`.slice(0, 2400),
    };
  });

  const res = await postAnalystJson('/api/analyst/chat', headers, {
    snapshot,
    history: compactHistory,
    message,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    reply?: string;
    actions?: AnalystProposedAction[];
    generatedAt?: number;
    error?: unknown;
  };

  if (!res.ok || (typeof payload.reply !== 'string' && !Array.isArray(payload.actions))) {
    const fallback =
      res.status === 503
        ? 'El servicio de IA está con alta demanda temporal. Intenta de nuevo en unos segundos.'
        : 'No se pudo obtener respuesta del analista en este momento.';
    throw new Error(extractApiResponseMessage(payload, res.status, fallback));
  }

  return {
    reply: payload.reply || '',
    actions: Array.isArray(payload.actions) ? payload.actions : [],
    generatedAt: payload.generatedAt || Date.now(),
  };
}
