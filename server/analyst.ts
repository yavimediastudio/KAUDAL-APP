import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type GenerateContentResponse,
} from '@google/genai';
import crypto from 'crypto';
import type { Request, Response } from 'express';
import type {
  AnalystActionToolName,
  AnalystProposedAction,
  FinancialAnalystSnapshot,
  FinancialDiagnosis,
  HealthLabel,
} from '../src/types/analyst.ts';
import { verifyFirebaseRequestUser } from './security.ts';

export { verifyFirebaseRequestUser };

const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ATTEMPT_TIMEOUT_MS = 22_000;
const MAX_MESSAGE_LENGTH = 1500;
const MAX_HISTORY_TURNS = 12;
const MAX_HISTORY_TEXT_LENGTH = 2500;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: GEMINI_ATTEMPT_TIMEOUT_MS,
    },
  });
}

function isRetryableGeminiError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('aborted') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  buildCall: (model: string) => Promise<GenerateContentResponse>,
): Promise<GenerateContentResponse> {
  const attemptModels = [
    GEMINI_MODEL,
    GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL,
    GEMINI_MODEL,
  ];
  const retryDelaysMs = [900, 1500, 2200];
  let lastError: unknown;

  for (let i = 0; i < attemptModels.length; i += 1) {
    const model = attemptModels[i];
    try {
      return await buildCall(model);
    } catch (err) {
      lastError = err;
      const canRetry = i < attemptModels.length - 1 && isRetryableGeminiError(err);
      if (!canRetry) {
        throw err;
      }
      await sleep(retryDelaysMs[i] ?? 1500);
    }
  }

  throw lastError;
}

function extractResponseText(response: GenerateContentResponse): string {
  const direct = (response.text ?? '').trim();
  if (direct) return direct;

  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as { text?: unknown }).text === 'string' &&
        !(p as { thought?: unknown }).thought,
    )
    .map((p) => String((p as { text: string }).text))
    .join('')
    .trim();
}

function safeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function safeNum(value: unknown, min = -1e15, max = 1e15): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(max, Math.max(min, num));
}

function safeNullableNum(value: unknown, min = -1e15, max = 1e15): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(max, Math.max(min, num));
}

function sanitizeSnapshot(raw: unknown): FinancialAnalystSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const consRaw =
    obj.consolidation && typeof obj.consolidation === 'object'
      ? (obj.consolidation as Record<string, unknown>)
      : {};
  const yieldRaw =
    obj.yieldEarned && typeof obj.yieldEarned === 'object'
      ? (obj.yieldEarned as Record<string, unknown>)
      : {};
  const ccRaw =
    obj.creditCards && typeof obj.creditCards === 'object'
      ? (obj.creditCards as Record<string, unknown>)
      : {};
  const flowRaw =
    obj.monthlyCashflow && typeof obj.monthlyCashflow === 'object'
      ? (obj.monthlyCashflow as Record<string, unknown>)
      : {};

  const accountsRaw = Array.isArray(obj.accounts) ? obj.accounts.slice(0, 40) : [];
  const debtsRaw = Array.isArray(obj.activeDebts) ? obj.activeDebts.slice(0, 25) : [];
  const recurringRaw = Array.isArray(obj.recurringExpenses)
    ? obj.recurringExpenses.slice(0, 30)
    : [];
  const categoriesRaw = Array.isArray(obj.categories)
    ? obj.categories.slice(0, 40)
    : [];
  const topExpRaw = Array.isArray(flowRaw.topExpenseCategories)
    ? flowRaw.topExpenseCategories.slice(0, 8)
    : [];
  const topIncRaw = Array.isArray(flowRaw.topIncomeCategories)
    ? flowRaw.topIncomeCategories.slice(0, 8)
    : [];

  const sourceRaw = safeStr(obj.usdtCopSource, 20);
  const usdtCopSource =
    sourceRaw === 'binance_spot' || sourceRaw === 'binance_p2p'
      ? sourceRaw
      : 'manual';

  return {
    todayDate: safeStr(obj.todayDate, 12) || new Date().toISOString().slice(0, 10),
    monthKey: safeStr(obj.monthKey, 10) || '2026-01',
    monthLabel: safeStr(obj.monthLabel, 40) || 'Mes actual',
    usdToCopRate: safeNum(obj.usdToCopRate, 100, 100_000) || 4200,
    usdtCopSource,
    netWorthCOP: Math.round(safeNum(obj.netWorthCOP)),
    totalAssetsCOP: Math.round(safeNum(obj.totalAssetsCOP, 0)),
    totalLiabilitiesCOP: Math.round(safeNum(obj.totalLiabilitiesCOP, 0)),
    consolidation: {
      ahorroCOP: Math.round(safeNum(consRaw.ahorroCOP, 0)),
      ahorroPct: Math.round(safeNum(consRaw.ahorroPct, 0, 100)),
      liquidityCOP: Math.round(safeNum(consRaw.liquidityCOP, 0)),
      liquidityPct: Math.round(safeNum(consRaw.liquidityPct, 0, 100)),
      investmentCOP: Math.round(safeNum(consRaw.investmentCOP, 0)),
      investmentPct: Math.round(safeNum(consRaw.investmentPct, 0, 100)),
      cryptoCOP: Math.round(safeNum(consRaw.cryptoCOP, 0)),
      cryptoUSD: Math.round(safeNum(consRaw.cryptoUSD, 0) * 100) / 100,
      cryptoPct: Math.round(safeNum(consRaw.cryptoPct, 0, 100)),
      cryptoWeightedChange24hPct: safeNullableNum(
        consRaw.cryptoWeightedChange24hPct,
        -100,
        10_000,
      ),
    },
    yieldEarned: {
      totalCOP: Math.round(safeNum(yieldRaw.totalCOP, 0)),
      totalUSD: Math.round(safeNum(yieldRaw.totalUSD, 0) * 100) / 100,
      yieldingAccountCount: Math.round(safeNum(yieldRaw.yieldingAccountCount, 0, 100)),
    },
    creditCards: {
      usedCOP: Math.round(safeNum(ccRaw.usedCOP, 0)),
      limitCOP: Math.round(safeNum(ccRaw.limitCOP, 0)),
      availableCOP: Math.round(safeNum(ccRaw.availableCOP, 0)),
      utilizationPct: Math.round(safeNum(ccRaw.utilizationPct, 0, 1000)),
      totalMonthlyManagementFeeCOP: Math.round(
        safeNum(ccRaw.totalMonthlyManagementFeeCOP, 0),
      ),
    },
    loansCOP: Math.round(safeNum(obj.loansCOP, 0)),
    standaloneDebtsCOP: Math.round(safeNum(obj.standaloneDebtsCOP, 0)),
    monthlyCashflow: {
      incomeCOP: Math.round(safeNum(flowRaw.incomeCOP, 0)),
      expenseCOP: Math.round(safeNum(flowRaw.expenseCOP, 0)),
      balanceCOP: Math.round(safeNum(flowRaw.balanceCOP)),
      savingsRatePct: safeNullableNum(flowRaw.savingsRatePct, -1000, 100),
      transactionCount: Math.round(safeNum(flowRaw.transactionCount, 0, 10_000)),
      topExpenseCategories: topExpRaw.map((item) => {
        const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          name: safeStr(rec.name, 45) || 'Categoría',
          amountCOP: Math.round(safeNum(rec.amountCOP, 0)),
          sharePct: Math.round(safeNum(rec.sharePct, 0, 100)),
        };
      }),
      topIncomeCategories: topIncRaw.map((item) => {
        const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          name: safeStr(rec.name, 45) || 'Ingreso',
          amountCOP: Math.round(safeNum(rec.amountCOP, 0)),
          sharePct: Math.round(safeNum(rec.sharePct, 0, 100)),
        };
      }),
    },
    recurringMonthlyTotalCOP: Math.round(
      safeNum(obj.recurringMonthlyTotalCOP, 0),
    ),
    recurringExpenses: recurringRaw.map((item) => {
      const rec =
        item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        id: safeStr(rec.id, 80),
        name: safeStr(rec.name, 80) || 'Gasto fijo',
        provider: safeStr(rec.provider, 60),
        amountCOP: Math.round(safeNum(rec.amountCOP, 0)),
        variableAmount: Boolean(rec.variableAmount),
        section: safeStr(rec.section, 15) === 'work' ? 'work' : 'personal',
        monthlyEquivalentCOP: Math.round(safeNum(rec.monthlyEquivalentCOP, 0)),
        frequency: safeStr(rec.frequency, 20) || 'monthly',
        billingDay: Math.round(safeNum(rec.billingDay, 1, 31)) || 1,
        categoryName: safeStr(rec.categoryName, 40) || 'Gasto',
        autoDebit: Boolean(rec.autoDebit),
        paidThisMonth: Boolean(rec.paidThisMonth),
      };
    }),
    categories: categoriesRaw.map((item) => {
      const rec =
        item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        id: safeStr(rec.id, 80),
        name: safeStr(rec.name, 50) || 'Categoría',
        type: safeStr(rec.type, 10) === 'income' ? 'income' : 'expense',
      };
    }),
    accounts: accountsRaw.map((item) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const kindRaw = safeStr(rec.kind, 20);
      const kind =
        kindRaw === 'savings' ||
        kindRaw === 'savings_box' ||
        kindRaw === 'etf' ||
        kindRaw === 'crypto' ||
        kindRaw === 'credit_card' ||
        kindRaw === 'loan' ||
        kindRaw === 'cash'
          ? kindRaw
          : 'savings';
      const groupRaw = safeStr(rec.consolidationGroup, 20);
      const consolidationGroup =
        groupRaw === 'savings' ||
        groupRaw === 'liquidity' ||
        groupRaw === 'investment' ||
        groupRaw === 'crypto'
          ? groupRaw
          : '';
      const currency = safeStr(rec.currency, 5) === 'USD' ? 'USD' : 'COP';
      return {
        id: safeStr(rec.id, 80),
        name: safeStr(rec.name, 65) || 'Producto',
        institution: safeStr(rec.institution, 65) || 'Entidad',
        kind,
        consolidationGroup,
        currency,
        balanceNative: safeNum(rec.balanceNative, 0, 1e14),
        valueCOP: Math.round(safeNum(rec.valueCOP, 0)),
        valueUSD: Math.round(safeNum(rec.valueUSD, 0) * 100) / 100,
        annualRate: Math.round(safeNum(rec.annualRate, 0, 200) * 100) / 100,
        yieldEarnedCOP: Math.round(safeNum(rec.yieldEarnedCOP, 0)),
        creditLimitCOP: Math.round(safeNum(rec.creditLimitCOP, 0)),
        purchaseRate: Math.round(safeNum(rec.purchaseRate, 0, 200) * 100) / 100,
        cashAdvanceRate: Math.round(safeNum(rec.cashAdvanceRate, 0, 200) * 100) / 100,
        latePaymentRate: Math.round(safeNum(rec.latePaymentRate, 0, 200) * 100) / 100,
        managementFeeCOP: Math.round(safeNum(rec.managementFeeCOP, 0)),
        cryptoSymbol: safeStr(rec.cryptoSymbol, 12).toUpperCase(),
        cryptoQuantity: safeNum(rec.cryptoQuantity, 0, 1e14),
        unitPriceUSD: safeNullableNum(rec.unitPriceUSD, 0, 1e9),
        change24hPct: safeNullableNum(rec.change24hPct, -100, 10_000),
      };
    }),
    activeDebts: debtsRaw.map((item) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        id: safeStr(rec.id, 80),
        title: safeStr(rec.title, 85) || 'Deuda',
        creditor: safeStr(rec.creditor, 65) || 'Acreedor',
        totalAmountCOP: Math.round(safeNum(rec.totalAmountCOP, 0)),
        paidAmountCOP: Math.round(safeNum(rec.paidAmountCOP, 0)),
        remainingAmountCOP: Math.round(safeNum(rec.remainingAmountCOP, 0)),
        dueDate: safeStr(rec.dueDate, 12),
      };
    }),
  };
}

function formatCopBrief(amount: number): string {
  const formatted = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(Math.round(Math.abs(amount)));
  return amount < 0 ? `-$${formatted} COP` : `$${formatted} COP`;
}

function buildSnapshotPromptContext(snapshot: FinancialAnalystSnapshot): string {
  const lines: string[] = [
    `RESUMEN FINANCIERO EN TIEMPO REAL (${snapshot.monthLabel} · ${snapshot.monthKey})`,
    `- Fecha actual (hoy): ${snapshot.todayDate || new Date().toISOString().slice(0, 10)}`,
    `- Tasa USD/USDT→COP vigente: ${formatCopBrief(snapshot.usdToCopRate)} (fuente: ${snapshot.usdtCopSource})`,
    `- Patrimonio neto: ${formatCopBrief(snapshot.netWorthCOP)}`,
    `- Activos totales: ${formatCopBrief(snapshot.totalAssetsCOP)}`,
    `  · Ahorro (reservado/cajitas): ${formatCopBrief(snapshot.consolidation.ahorroCOP)} (${snapshot.consolidation.ahorroPct}%)`,
    `  · Liquidez (disponible para gastos): ${formatCopBrief(snapshot.consolidation.liquidityCOP)} (${snapshot.consolidation.liquidityPct}%)`,
    `  · Inversión (ETFs/portafolio): ${formatCopBrief(snapshot.consolidation.investmentCOP)} (${snapshot.consolidation.investmentPct}%)`,
    `  · Binance / Cripto: ${formatCopBrief(snapshot.consolidation.cryptoCOP)} (US$${snapshot.consolidation.cryptoUSD.toFixed(2)}, ${snapshot.consolidation.cryptoPct}%${snapshot.consolidation.cryptoWeightedChange24hPct !== null ? `, cambio 24h: ${snapshot.consolidation.cryptoWeightedChange24hPct.toFixed(2)}%` : ''})`,
    `- Rendimientos acumulados registrados: ${formatCopBrief(snapshot.yieldEarned.totalCOP)} en ${snapshot.yieldEarned.yieldingAccountCount} producto(s)`,
    `- Pasivos totales: ${formatCopBrief(snapshot.totalLiabilitiesCOP)}`,
    `  · Tarjetas de crédito usadas: ${formatCopBrief(snapshot.creditCards.usedCOP)} de cupo total ${formatCopBrief(snapshot.creditCards.limitCOP)} (${snapshot.creditCards.utilizationPct}% uso; cuotas de manejo mensuales: ${formatCopBrief(snapshot.creditCards.totalMonthlyManagementFeeCOP)})`,
    `  · Préstamos bancarios: ${formatCopBrief(snapshot.loansCOP)}`,
    `  · Otras deudas activas: ${formatCopBrief(snapshot.standaloneDebtsCOP)}`,
    `- Flujo mensual (${snapshot.monthLabel}):`,
    `  · Ingresos: ${formatCopBrief(snapshot.monthlyCashflow.incomeCOP)}`,
    `  · Gastos: ${formatCopBrief(snapshot.monthlyCashflow.expenseCOP)}`,
    `  · Balance neto del mes: ${formatCopBrief(snapshot.monthlyCashflow.balanceCOP)}${snapshot.monthlyCashflow.savingsRatePct !== null ? ` (tasa de ahorro: ${snapshot.monthlyCashflow.savingsRatePct.toFixed(1)}%)` : ''}`,
    `  · Movimientos registrados en el mes: ${snapshot.monthlyCashflow.transactionCount}`,
  ];

  if (snapshot.monthlyCashflow.topExpenseCategories.length > 0) {
    lines.push(
      `  · Principales categorías de gasto: ${snapshot.monthlyCashflow.topExpenseCategories
        .map((c) => `${c.name}: ${formatCopBrief(c.amountCOP)} (${c.sharePct}%)`)
        .join('; ')}`,
    );
  }
  if (snapshot.monthlyCashflow.topIncomeCategories.length > 0) {
    lines.push(
      `  · Principales categorías de ingreso: ${snapshot.monthlyCashflow.topIncomeCategories
        .map((c) => `${c.name}: ${formatCopBrief(c.amountCOP)} (${c.sharePct}%)`)
        .join('; ')}`,
    );
  }

  lines.push('\nDETALLE DE PRODUCTOS Y CUENTAS:');
  if (snapshot.accounts.length === 0) {
    lines.push('- Sin productos registrados todavía.');
  } else {
    for (const acc of snapshot.accounts) {
      const idTag = acc.id ? ` [id: ${acc.id}]` : '';
      const parts: string[] = [
        `${acc.name}${idTag} (${acc.institution}, tipo: ${acc.kind}, moneda: ${acc.currency}${acc.consolidationGroup ? `, bloque: ${acc.consolidationGroup}` : ''})`,
        acc.currency === 'USD'
          ? `saldo: US$${acc.balanceNative.toFixed(2)} (${formatCopBrief(acc.valueCOP)})`
          : `saldo: ${formatCopBrief(acc.valueCOP)}`,
      ];
      if (acc.kind === 'crypto' && acc.cryptoSymbol) {
        parts.push(
          `posición: ${acc.cryptoQuantity} ${acc.cryptoSymbol} (US$${acc.valueUSD.toFixed(2)}${acc.unitPriceUSD !== null ? `, precio: US$${acc.unitPriceUSD}` : ''}${acc.change24hPct !== null ? `, 24h: ${acc.change24hPct.toFixed(2)}%` : ''})`,
        );
      }
      if (acc.annualRate > 0) {
        parts.push(`tasa E.A.: ${acc.annualRate}%`);
      }
      if (acc.yieldEarnedCOP > 0) {
        parts.push(`rendimiento acumulado: ${formatCopBrief(acc.yieldEarnedCOP)}`);
      }
      if (acc.kind === 'credit_card') {
        parts.push(`cupo: ${formatCopBrief(acc.creditLimitCOP)}`);
        if (acc.purchaseRate > 0) parts.push(`tasa compras: ${acc.purchaseRate}% E.A.`);
        if (acc.cashAdvanceRate > 0) parts.push(`tasa avances: ${acc.cashAdvanceRate}% E.A.`);
        if (acc.latePaymentRate > 0) parts.push(`tasa mora: ${acc.latePaymentRate}% E.A.`);
        if (acc.managementFeeCOP > 0) {
          parts.push(`cuota de manejo: ${formatCopBrief(acc.managementFeeCOP)}/mes`);
        }
      }
      lines.push(`- ${parts.join(' | ')}`);
    }
  }

  if (snapshot.activeDebts.length > 0) {
    lines.push('\nDEUDAS ACTIVAS ADICIONALES:');
    for (const d of snapshot.activeDebts) {
      const idTag = d.id ? ` [id: ${d.id}]` : '';
      lines.push(
        `- ${d.title}${idTag} (${d.creditor}): pendiente ${formatCopBrief(d.remainingAmountCOP)} de ${formatCopBrief(d.totalAmountCOP)}${d.dueDate ? `, vence ${d.dueDate}` : ''}`,
      );
    }
  }

  if (snapshot.recurringExpenses && snapshot.recurringExpenses.length > 0) {
    lines.push(
      `\nGASTOS RECURRENTES ACTIVOS (equivalente mensual total estimado: ${formatCopBrief(snapshot.recurringMonthlyTotalCOP ?? 0)}):`,
    );
    for (const r of snapshot.recurringExpenses) {
      const idTag = r.id ? ` [id: ${r.id}]` : '';
      const priceDesc = r.variableAmount
        ? r.amountCOP > 0
          ? `~${formatCopBrief(r.amountCOP)} (variable estimado)`
          : 'monto variable sin estimado fijo'
        : `${formatCopBrief(r.amountCOP)} (precio fijo)`;
      const sectionLabel = r.section === 'work' ? 'Trabajo' : 'Personal';
      lines.push(
        `- ${r.name}${idTag}${r.provider ? ` (${r.provider})` : ''}: ${priceDesc} [sección: ${sectionLabel}, ${r.frequency}, día ${r.billingDay}, cat: ${r.categoryName}, ${r.autoDebit ? 'débito automático' : 'pago manual'}, ${r.paidThisMonth ? 'pagado este mes' : 'pendiente este mes'}]`,
      );
    }
  }

  if (snapshot.categories && snapshot.categories.length > 0) {
    const expCats = snapshot.categories.filter((c) => c.type === 'expense');
    const incCats = snapshot.categories.filter((c) => c.type === 'income');
    lines.push('\nCATEGORÍAS DISPONIBLES:');
    if (expCats.length > 0) {
      lines.push(
        `- Gastos: ${expCats.map((c) => `${c.name}${c.id ? ` [id: ${c.id}]` : ''}`).join(', ')}`,
      );
    }
    if (incCats.length > 0) {
      lines.push(
        `- Ingresos: ${incCats.map((c) => `${c.name}${c.id ? ` [id: ${c.id}]` : ''}`).join(', ')}`,
      );
    }
  }

  return lines.join('\n');
}

const DIAGNOSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    healthScore: {
      type: Type.NUMBER,
      description: 'Puntaje de salud financiera entre 0 y 100.',
    },
    healthLabel: {
      type: Type.STRING,
      description: 'Uno de: Excelente, Saludable, Estable, Atención, Crítico.',
    },
    headline: {
      type: Type.STRING,
      description: 'Titular ejecutivo corto de 6 a 12 palabras que resume la situación financiera actual.',
    },
    executiveSummary: {
      type: Type.STRING,
      description: 'Resumen ejecutivo de 2 a 3 oraciones con cifras reales del usuario en COP/USD.',
    },
    keyRatios: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          value: { type: Type.STRING },
          assessment: { type: Type.STRING },
          status: { type: Type.STRING, description: 'positive, neutral o warning' },
        },
        required: ['label', 'value', 'assessment', 'status'],
      },
    },
    strengths: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
        required: ['title', 'detail'],
      },
    },
    risks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
          severity: { type: Type.STRING, description: 'high, medium o low' },
        },
        required: ['title', 'detail', 'severity'],
      },
    },
    actionPlan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          priority: { type: Type.NUMBER },
          title: { type: Type.STRING },
          impact: { type: Type.STRING },
          step: { type: Type.STRING },
        },
        required: ['priority', 'title', 'impact', 'step'],
      },
    },
  },
  required: [
    'healthScore',
    'healthLabel',
    'headline',
    'executiveSummary',
    'keyRatios',
    'strengths',
    'risks',
    'actionPlan',
  ],
};

function normalizeHealthLabel(raw: unknown, score: number): HealthLabel {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (
    s === 'Excelente' ||
    s === 'Saludable' ||
    s === 'Estable' ||
    s === 'Atención' ||
    s === 'Crítico'
  ) {
    return s;
  }
  if (score >= 85) return 'Excelente';
  if (score >= 70) return 'Saludable';
  if (score >= 50) return 'Estable';
  if (score >= 30) return 'Atención';
  return 'Crítico';
}

function normalizeDiagnosisPayload(raw: unknown): FinancialDiagnosis {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const healthScore = Math.round(safeNum(obj.healthScore, 0, 100));
  const healthLabel = normalizeHealthLabel(obj.healthLabel, healthScore);

  const rawRatios = Array.isArray(obj.keyRatios) ? obj.keyRatios.slice(0, 4) : [];
  const rawStrengths = Array.isArray(obj.strengths) ? obj.strengths.slice(0, 4) : [];
  const rawRisks = Array.isArray(obj.risks) ? obj.risks.slice(0, 4) : [];
  const rawActions = Array.isArray(obj.actionPlan) ? obj.actionPlan.slice(0, 4) : [];

  return {
    healthScore,
    healthLabel,
    headline: safeStr(obj.headline, 160) || 'Diagnóstico de tu situación financiera',
    executiveSummary:
      safeStr(obj.executiveSummary, 900) ||
      'No se pudo generar un resumen detallado con los datos actuales.',
    keyRatios: rawRatios.map((item) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const st = safeStr(rec.status, 15).toLowerCase();
      return {
        label: safeStr(rec.label, 60) || 'Indicador',
        value: safeStr(rec.value, 45) || '—',
        assessment: safeStr(rec.assessment, 160) || '',
        status: st === 'positive' || st === 'warning' ? st : 'neutral',
      };
    }),
    strengths: rawStrengths.map((item) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        title: safeStr(rec.title, 90) || 'Fortaleza',
        detail: safeStr(rec.detail, 260) || '',
      };
    }),
    risks: rawRisks.map((item) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const sev = safeStr(rec.severity, 12).toLowerCase();
      return {
        title: safeStr(rec.title, 90) || 'Punto de atención',
        detail: safeStr(rec.detail, 280) || '',
        severity: sev === 'high' || sev === 'low' ? sev : 'medium',
      };
    }),
    actionPlan: rawActions.map((item, idx) => {
      const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        priority: Math.round(safeNum(rec.priority, 1, 10)) || idx + 1,
        title: safeStr(rec.title, 100) || `Acción ${idx + 1}`,
        impact: safeStr(rec.impact, 140) || '',
        step: safeStr(rec.step, 320) || '',
      };
    }),
  };
}

function extractGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 503,
      message: 'El servicio de análisis IA no está configurado correctamente en el servidor.',
    };
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message: 'Se alcanzó temporalmente el límite de consultas del analista IA. Intenta de nuevo en unos segundos.',
    };
  }
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('aborted') ||
    lower.includes('timeout')
  ) {
    return {
      status: 503,
      message: 'El servicio de IA está con alta demanda temporal en este momento. Pulsa Reintentar en unos segundos.',
    };
  }
  return {
    status: 502,
    message: 'No pudimos completar el análisis financiero en este momento. Intenta nuevamente.',
  };
}

export async function handleAnalystDiagnose(
  req: Request,
  res: Response,
): Promise<void> {
  const user = await verifyFirebaseRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Debes iniciar sesión para usar el analista financiero.' });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'El analista IA aún no tiene configurada la clave de servicio en el servidor.',
    });
    return;
  }

  const body = req.body as { snapshot?: unknown } | undefined;
  const snapshot = sanitizeSnapshot(body?.snapshot);
  if (!snapshot) {
    res.status(400).json({ error: 'El resumen financiero enviado no es válido.' });
    return;
  }

  const contextBlock = buildSnapshotPromptContext(snapshot);
  const systemInstruction = [
    'Eres un analista financiero personal senior especializado en finanzas personales en Colombia (pesos colombianos COP, tasas E.A., tarjetas de crédito colombianas con intereses de compras/avances/mora y cuotas de manejo, cuentas remuneradas como Cajitas Nu/Lulo/Bancolombia/Nequi, y portafolios cripto en Binance con tasa USDT/COP).',
    'Tu trabajo es entregar un diagnóstico financiero honesto, claro, sobrio y accionable basado EXCLUSIVAMENTE en los números reales suministrados.',
    'Reglas estrictas:',
    '- Responde siempre en español natural de Colombia, con tono editorial ejecutivo, directo y sin clichés ni exageraciones.',
    '- Cita siempre nombres exactos de los productos del usuario (por ejemplo Cajita Nu, Bancolombia, Nequi, tarjetas específicas, PEPE, NEAR, etc.) y montos reales en COP o USD.',
    '- No inventes saldos, tasas ni movimientos que no aparezcan en el resumen. Si faltan datos (por ejemplo, pocos movimientos del mes o sin deudas), dilo con claridad y enfócate en lo que sí existe.',
    '- Evalúa: (1) distribución Ahorro vs Liquidez vs Binance/Cripto y concentración de riesgo/volatilidad cripto; (2) costo real de tarjetas de crédito (utilización de cupo, tasas de compras/avances/mora y cuotas de manejo mensuales); (3) deudas y préstamos; (4) balance y tasa de ahorro del mes.',
    '- Genera exactamente 4 indicadores clave en keyRatios, 2 a 3 fortalezas en strengths, 2 a 3 riesgos en risks y 3 a 4 pasos concretos en actionPlan ordenados por prioridad.',
  ].join('\n');

  try {
    const response = await generateContentWithRetry(ai, (model) =>
      ai.models.generateContent({
        model,
        contents: `Analiza esta fotografía financiera actualizada y devuelve el diagnóstico estructurado en JSON:\n\n${contextBlock}`,
        config: {
          systemInstruction,
          ...(model === GEMINI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: DIAGNOSIS_RESPONSE_SCHEMA,
        },
      }),
    );

    const rawText = extractResponseText(response);
    if (!rawText) {
      res.status(502).json({
        error: 'El analista no devolvió una respuesta válida. Intenta nuevamente.',
      });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(502).json({
          error: 'No pudimos interpretar el diagnóstico recibido. Intenta regenerarlo.',
        });
        return;
      }
      parsed = JSON.parse(jsonMatch[0]);
    }

    const diagnosis = normalizeDiagnosisPayload(parsed);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      diagnosis,
      generatedAt: Date.now(),
    });
  } catch (err) {
    console.error('Analyst diagnose error:', err);
    const { status, message } = extractGeminiErrorMessage(err);
    res.status(status).json({ error: message });
  }
}

const ALLOWED_TOOL_NAMES = new Set<AnalystActionToolName>([
  'create_transaction',
  'create_transfer',
  'adjust_account_balance',
  'create_account',
  'create_recurring_expense',
  'record_recurring_payment',
  'create_debt',
  'record_debt_payment',
  'create_category',
]);

const ANALYST_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'create_transaction',
    description:
      'Registra un ingreso o un gasto en Movimientos y, si se indica una cuenta, actualiza automáticamente su saldo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          description: '"income" para ingreso o "expense" para gasto.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Monto en pesos colombianos (COP), número entero positivo.',
        },
        description: {
          type: Type.STRING,
          description: 'Descripción corta del movimiento (ej. Almuerzo, Pago nómina).',
        },
        categoryId: {
          type: Type.STRING,
          description: 'ID exacto de la categoría disponible si coincide.',
        },
        categoryName: {
          type: Type.STRING,
          description: 'Nombre de la categoría de ingreso o gasto.',
        },
        accountId: {
          type: Type.STRING,
          description: 'ID exacto de la cuenta asociada si el usuario la menciona.',
        },
        accountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta desde donde salió el gasto o entró el ingreso.',
        },
        date: {
          type: Type.STRING,
          description: 'Fecha en formato YYYY-MM-DD. Si el usuario no la indica, usa la fecha actual.',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales del movimiento.',
        },
      },
      required: ['type', 'amount', 'description'],
    },
  },
  {
    name: 'create_transfer',
    description:
      'Registra un movimiento entre cuentas propias (por ejemplo de Cuenta de ahorros Nu a Cajita Nu, o de Bancolombia a Nequi). Descuenta de origen y suma en destino sin afectar ingresos ni gastos del mes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: {
          type: Type.NUMBER,
          description: 'Monto a trasladar en pesos colombianos (COP), mayor a 0.',
        },
        fromAccountId: {
          type: Type.STRING,
          description: 'ID exacto de la cuenta de origen.',
        },
        fromAccountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta de origen.',
        },
        toAccountId: {
          type: Type.STRING,
          description: 'ID exacto de la cuenta de destino.',
        },
        toAccountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta de destino.',
        },
        description: {
          type: Type.STRING,
          description: 'Descripción breve del traslado.',
        },
        date: {
          type: Type.STRING,
          description: 'Fecha en formato YYYY-MM-DD (por defecto hoy).',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales.',
        },
      },
      required: ['amount', 'fromAccountName', 'toAccountName'],
    },
  },
  {
    name: 'adjust_account_balance',
    description:
      'Actualiza directamente el saldo, los rendimientos acumulados o la cantidad de criptomonedas de una cuenta existente.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        accountId: {
          type: Type.STRING,
          description: 'ID exacto de la cuenta a actualizar.',
        },
        accountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta a actualizar.',
        },
        newBalance: {
          type: Type.NUMBER,
          description: 'Nuevo saldo en la moneda nativa de la cuenta (COP o USD).',
        },
        newYieldEarned: {
          type: Type.NUMBER,
          description: 'Nuevo valor de rendimientos acumulados (opcional).',
        },
        newCryptoQuantity: {
          type: Type.NUMBER,
          description: 'Nueva cantidad de tokens cripto (solo para cuentas cripto, opcional).',
        },
      },
      required: ['accountName'],
    },
  },
  {
    name: 'create_account',
    description:
      'Crea un nuevo producto financiero (cuenta de ahorros, cajita remunerada, ETF, efectivo, cripto en Binance, tarjeta de crédito o préstamo).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Nombre del producto (ej. Cajita Vacaciones Nu, S&P 500 VOO, Tarjeta Bancolombia).',
        },
        institution: {
          type: Type.STRING,
          description: 'Entidad, broker o banco (ej. Nu, Bancolombia, Hapi, Trii, Interactive Brokers, Nequi, Binance).',
        },
        kind: {
          type: Type.STRING,
          description:
            'Tipo: "savings", "savings_box", "etf", "crypto", "cash", "credit_card" o "loan".',
        },
        currency: {
          type: Type.STRING,
          description: '"COP" o "USD".',
        },
        consolidationGroup: {
          type: Type.STRING,
          description:
            '"savings" (Ahorro), "liquidity" (Liquidez), "investment" (Inversión) o "crypto" (Binance/Cripto).',
        },
        balance: {
          type: Type.NUMBER,
          description: 'Saldo actual o deuda usada en la moneda de la cuenta.',
        },
        creditLimit: {
          type: Type.NUMBER,
          description: 'Cupo total si es tarjeta de crédito (COP).',
        },
        annualRate: {
          type: Type.NUMBER,
          description: 'Tasa efectiva anual % E.A. (para ahorros, cajitas o préstamos).',
        },
        purchaseRate: {
          type: Type.NUMBER,
          description: 'Tasa % E.A. para compras en tarjeta de crédito.',
        },
        cashAdvanceRate: {
          type: Type.NUMBER,
          description: 'Tasa % E.A. para avances en tarjeta de crédito.',
        },
        latePaymentRate: {
          type: Type.NUMBER,
          description: 'Tasa % E.A. de mora en tarjeta de crédito.',
        },
        managementFee: {
          type: Type.NUMBER,
          description: 'Cuota de manejo mensual en COP para tarjetas de crédito.',
        },
        yieldEarned: {
          type: Type.NUMBER,
          description: 'Rendimientos acumulados iniciales (opcional).',
        },
        cryptoSymbol: {
          type: Type.STRING,
          description: 'Símbolo cripto si kind="crypto" (ej. BTC, ETH, SOL, PEPE, NEAR, USDT).',
        },
        cryptoQuantity: {
          type: Type.NUMBER,
          description: 'Cantidad de tokens si kind="crypto".',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales.',
        },
      },
      required: ['name', 'institution', 'kind'],
    },
  },
  {
    name: 'create_recurring_expense',
    description:
      'Crea un nuevo gasto recurrente (arriendo, servicios públicos fijos o de precio variable, internet, gimnasio, suscripciones).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Nombre del gasto recurrente (ej. Energía, Agua, Arriendo, Spotify).',
        },
        provider: {
          type: Type.STRING,
          description: 'Proveedor o empresa (ej. Enel, EPM, Claro, Spotify).',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Monto en COP (puede ser 0 o un estimado si variableAmount=true).',
        },
        variableAmount: {
          type: Type.BOOLEAN,
          description: 'true si el precio cambia cada periodo (ej. servicios públicos), false si es fijo.',
        },
        section: {
          type: Type.STRING,
          description: '"personal" (Personal) o "work" (Trabajo: software, oficina, herramientas, seguridad social, operación laboral). Por defecto "personal".',
        },
        frequency: {
          type: Type.STRING,
          description:
            '"weekly", "biweekly", "monthly", "quarterly" o "yearly". Por defecto "monthly".',
        },
        billingDay: {
          type: Type.NUMBER,
          description: 'Día de pago/corte del mes (1 a 31).',
        },
        categoryId: {
          type: Type.STRING,
          description: 'ID exacto de la categoría de gasto.',
        },
        categoryName: {
          type: Type.STRING,
          description: 'Nombre de la categoría de gasto.',
        },
        accountId: {
          type: Type.STRING,
          description: 'ID exacto de la cuenta habitual de pago (opcional).',
        },
        accountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta habitual de pago (opcional).',
        },
        autoDebit: {
          type: Type.BOOLEAN,
          description: 'true si tiene débito automático.',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales.',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'record_recurring_payment',
    description:
      'Marca un gasto recurrente existente como pagado en el mes y opcionalmente lo registra en Movimientos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        recurringId: {
          type: Type.STRING,
          description: 'ID exacto del gasto recurrente.',
        },
        recurringName: {
          type: Type.STRING,
          description: 'Nombre del gasto recurrente a pagar.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Monto exacto pagado en COP (obligatorio si el gasto es variable sin estimado).',
        },
        date: {
          type: Type.STRING,
          description: 'Fecha del pago YYYY-MM-DD (por defecto hoy).',
        },
        recordInTransactions: {
          type: Type.BOOLEAN,
          description: 'true para crear también el gasto en Movimientos y descontarlo de la cuenta (por defecto true).',
        },
        updateEstimate: {
          type: Type.BOOLEAN,
          description: 'true para actualizar el estimado del gasto variable con este monto.',
        },
      },
      required: ['recurringName'],
    },
  },
  {
    name: 'create_debt',
    description: 'Registra una nueva deuda personal o compromiso de pago en la sección Deudas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Título o concepto de la deuda.',
        },
        creditor: {
          type: Type.STRING,
          description: 'Persona o entidad a la que se le debe.',
        },
        totalAmount: {
          type: Type.NUMBER,
          description: 'Monto total de la deuda en COP.',
        },
        startDate: {
          type: Type.STRING,
          description: 'Fecha de inicio YYYY-MM-DD (por defecto hoy).',
        },
        dueDate: {
          type: Type.STRING,
          description: 'Fecha límite de pago YYYY-MM-DD (opcional).',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales.',
        },
      },
      required: ['title', 'creditor', 'totalAmount'],
    },
  },
  {
    name: 'record_debt_payment',
    description: 'Registra un abono a una deuda activa existente.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        debtId: {
          type: Type.STRING,
          description: 'ID exacto de la deuda.',
        },
        debtTitle: {
          type: Type.STRING,
          description: 'Título de la deuda activa.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Monto del abono en COP.',
        },
        date: {
          type: Type.STRING,
          description: 'Fecha del abono YYYY-MM-DD (por defecto hoy).',
        },
        recordAsExpense: {
          type: Type.BOOLEAN,
          description: 'true para registrar el abono también como gasto en Movimientos (por defecto true).',
        },
        expenseCategoryId: {
          type: Type.STRING,
          description: 'ID de categoría de gasto si recordAsExpense=true.',
        },
        expenseCategoryName: {
          type: Type.STRING,
          description: 'Nombre de categoría de gasto si recordAsExpense=true.',
        },
        expenseAccountId: {
          type: Type.STRING,
          description: 'ID de la cuenta desde donde se paga el abono.',
        },
        expenseAccountName: {
          type: Type.STRING,
          description: 'Nombre de la cuenta desde donde se paga el abono.',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas opcionales.',
        },
      },
      required: ['debtTitle', 'amount'],
    },
  },
  {
    name: 'create_category',
    description: 'Crea una nueva categoría de ingreso o gasto.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Nombre de la nueva categoría.',
        },
        type: {
          type: Type.STRING,
          description: '"income" o "expense".',
        },
        colorToken: {
          type: Type.STRING,
          description:
            '"forest", "ochre", "terracotta", "slate", "plum", "teal", "rose" o "stone".',
        },
      },
      required: ['name', 'type'],
    },
  },
];

function sanitizeActionArgs(rawArgs: unknown): Record<string, unknown> {
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawArgs as Record<string, unknown>)) {
    if (typeof key !== 'string' || key.length > 40) continue;
    if (typeof value === 'string') {
      clean[key] = safeStr(value, 240);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

function describeProposedAction(
  toolName: AnalystActionToolName,
  args: Record<string, unknown>,
  snapshot: FinancialAnalystSnapshot,
): { title: string; summary: string } {
  const str = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim() : '');
  const num = (k: string) => (typeof args[k] === 'number' && Number.isFinite(args[k] as number) ? (args[k] as number) : 0);

  const resolveAccountLabel = (idKey: string, nameKey: string): string => {
    const byId = str(idKey)
      ? snapshot.accounts.find((a) => a.id === str(idKey))
      : undefined;
    return byId?.name || str(nameKey);
  };

  switch (toolName) {
    case 'create_transaction': {
      const isIncome = str('type') === 'income';
      const amt = formatCopBrief(num('amount'));
      const desc = str('description') || str('categoryName') || (isIncome ? 'Ingreso' : 'Gasto');
      const accLabel = resolveAccountLabel('accountId', 'accountName');
      return {
        title: isIncome ? 'Registrar ingreso' : 'Registrar gasto',
        summary: `${desc} · ${amt}${accLabel ? ` (${accLabel})` : ''}`,
      };
    }
    case 'create_transfer': {
      const amt = formatCopBrief(num('amount'));
      const fromLabel = resolveAccountLabel('fromAccountId', 'fromAccountName') || 'Origen';
      const toLabel = resolveAccountLabel('toAccountId', 'toAccountName') || 'Destino';
      return {
        title: 'Traslado entre cuentas',
        summary: `${amt} de ${fromLabel} → ${toLabel}`,
      };
    }
    case 'adjust_account_balance': {
      const accLabel = resolveAccountLabel('accountId', 'accountName') || 'Cuenta';
      const acc = snapshot.accounts.find(
        (a) => a.id === str('accountId') || a.name.toLowerCase() === accLabel.toLowerCase(),
      );
      if (typeof args.newCryptoQuantity === 'number' && acc?.cryptoSymbol) {
        return {
          title: 'Actualizar posición cripto',
          summary: `${accLabel}: ${args.newCryptoQuantity} ${acc.cryptoSymbol}`,
        };
      }
      const valLabel =
        acc?.currency === 'USD'
          ? `US$${num('newBalance').toFixed(2)}`
          : formatCopBrief(num('newBalance'));
      return {
        title: 'Actualizar saldo de cuenta',
        summary: `${accLabel} → ${valLabel}`,
      };
    }
    case 'create_account': {
      const name = str('name') || 'Nuevo producto';
      const inst = str('institution');
      return {
        title: 'Crear producto financiero',
        summary: `${name}${inst && inst.toLowerCase() !== name.toLowerCase() ? ` (${inst})` : ''}`,
      };
    }
    case 'create_recurring_expense': {
      const name = str('name') || 'Gasto recurrente';
      const isVar = Boolean(args.variableAmount);
      const isWork = str('section').toLowerCase() === 'work';
      const amt = num('amount');
      const priceLabel = isVar
        ? amt > 0
          ? `variable (~${formatCopBrief(amt)})`
          : 'monto variable'
        : formatCopBrief(amt);
      return {
        title: isWork ? 'Crear gasto recurrente (Trabajo)' : 'Crear gasto recurrente',
        summary: `${name} · ${priceLabel}`,
      };
    }
    case 'record_recurring_payment': {
      const name = str('recurringName') || 'Gasto recurrente';
      const amt = num('amount');
      return {
        title: 'Registrar pago recurrente',
        summary: amt > 0 ? `${name} · ${formatCopBrief(amt)}` : name,
      };
    }
    case 'create_debt': {
      const title = str('title') || 'Deuda';
      const creditor = str('creditor');
      return {
        title: 'Registrar deuda',
        summary: `${title}${creditor ? ` (${creditor})` : ''} · ${formatCopBrief(num('totalAmount'))}`,
      };
    }
    case 'record_debt_payment': {
      const title = str('debtTitle') || 'Deuda';
      return {
        title: 'Registrar abono a deuda',
        summary: `${title} · ${formatCopBrief(num('amount'))}`,
      };
    }
    case 'create_category': {
      const name = str('name') || 'Categoría';
      const kind = str('type') === 'income' ? 'Ingreso' : 'Gasto';
      return {
        title: 'Crear categoría',
        summary: `${name} (${kind})`,
      };
    }
  }
}

function sanitizeFunctionCalls(
  rawCalls: Array<{ name?: string; args?: Record<string, unknown> }> | undefined,
  snapshot: FinancialAnalystSnapshot,
): AnalystProposedAction[] {
  if (!Array.isArray(rawCalls) || rawCalls.length === 0) return [];
  const actions: AnalystProposedAction[] = [];

  for (const call of rawCalls.slice(0, 4)) {
    const rawName = typeof call.name === 'string' ? call.name.trim() : '';
    if (!ALLOWED_TOOL_NAMES.has(rawName as AnalystActionToolName)) continue;
    const toolName = rawName as AnalystActionToolName;
    const args = sanitizeActionArgs(call.args);
    const { title, summary } = describeProposedAction(toolName, args, snapshot);
    actions.push({
      id: `act-${Date.now()}-${actions.length}-${crypto.randomBytes(3).toString('hex')}`,
      toolName,
      title,
      summary,
      args,
    });
  }

  return actions;
}

export async function handleAnalystChat(
  req: Request,
  res: Response,
): Promise<void> {
  const user = await verifyFirebaseRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Debes iniciar sesión para consultar al analista financiero.' });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'El analista IA aún no tiene configurada la clave de servicio en el servidor.',
    });
    return;
  }

  const body = req.body as
    | {
        snapshot?: unknown;
        history?: unknown;
        message?: unknown;
      }
    | undefined;

  const snapshot = sanitizeSnapshot(body?.snapshot);
  if (!snapshot) {
    res.status(400).json({ error: 'El contexto financiero enviado no es válido.' });
    return;
  }

  const message = safeStr(body?.message, MAX_MESSAGE_LENGTH);
  if (!message) {
    res.status(400).json({ error: 'Escribe una pregunta o solicitud para el analista.' });
    return;
  }

  const rawHistory = Array.isArray(body?.history)
    ? body.history.slice(-MAX_HISTORY_TURNS)
    : [];

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of rawHistory) {
    if (!turn || typeof turn !== 'object') continue;
    const rec = turn as Record<string, unknown>;
    const role = rec.role === 'model' ? 'model' : rec.role === 'user' ? 'user' : null;
    const text = safeStr(rec.text, MAX_HISTORY_TEXT_LENGTH);
    if (!role || !text) continue;
    contents.push({ role, parts: [{ text }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const contextBlock = buildSnapshotPromptContext(snapshot);
  const systemInstruction = [
    'Eres el analista y asistente financiero personal del usuario dentro de su aplicación de finanzas personales en Colombia (Kaudal).',
    'Tienes acceso en tiempo real a su fotografía financiera actual:',
    '',
    contextBlock,
    '',
    'Capacidades que puedes realizar:',
    '1) PREGUNTAS, CONSULTAS, SIMULACIONES Y ORIENTACIÓN FISCAL/LEGAL COLOMBIA: Responde dudas financieras, fiscales y legales en Colombia con base en las cifras reales del usuario y esta normativa vigente verificada:',
    '   - UVT oficial DIAN: 2025 = $49.799 COP (Res. 000193/2024); 2026 = $52.374 COP (Res. 000238/2025). SMMLV 2026 = $1.750.905 COP + auxilio transporte $249.095 COP.',
    '   - Declaración de Renta Personas Naturales (Art. 592 y 594-3 E.T.): obligado si supera UNO solo de estos topes en el año gravable: patrimonio bruto > 4.500 UVT ($224.095.500 en 2025 / $235.683.000 en 2026); ingresos brutos, consumos con tarjeta de crédito, compras totales o consignaciones/depósitos acumulados > 1.400 UVT ($69.718.600 en 2025 / $73.323.600 en 2026). Sanción mínima DIAN: 10 UVT ($524.000 en 2026).',
    '   - Tabla Art. 241 E.T. y Ley 2277/2022: 0% hasta 1.090 UVT de renta líquida gravable; luego tramos marginales 19%, 28%, 33%, 35%, 37%, 39%. Límite general de deducciones/rentas exentas: 40% del ingreso neto o 1.340 UVT anuales. Fuera de ese límite aplican: dependientes (72 UVT c/u hasta 4) y 1% de compras con factura electrónica pagadas por medio bancario (hasta 240 UVT).',
    '   - 4x1000 / GMF (Art. 879 E.T. y Art. 65 Ley 2277): exención mensual hasta 350 UVT ($18.330.900 en 2026). Depósitos de bajo monto (Nequi/DaviPlata) tienen exención propia hasta 65 UVT ($3.404.310 en 2026). Traslados entre cuentas del mismo titular dentro del mismo banco están exentos.',
    '   - Retención en la fuente rendimientos financieros: 7% en cuentas de ahorro y cajitas remuneradas (Nu, Lulo, Pibank); 4% en CDTs. Se descuenta como anticipo al declarar renta.',
    '   - Criptoactivos ante la DIAN (Conceptos 20436 / 100208192): son activos intangibles (no moneda legal), se declaran en patrimonio por costo fiscal; se realiza ganancia/pérdida al vender, hacer swap o monetizar por P2P (las consignaciones P2P suman al tope de 1.400 UVT). Si activos en el exterior (exchanges extranjeros/brokers) superan 2.000 UVT ($104.748.000 en 2026) al 1 de enero, aplica Declaración de Activos en el Exterior (Formulario 160).',
    '   - Seguridad Social PILA Independientes: IBC = 40% del ingreso neto mensual (mínimo 1 SMMLV, máximo 25 SMMLV): Salud 12,5%, Pensión 16%, ARL 0,522%–6,96%, Fondo de Solidaridad Pensional 1%–2% desde 4 SMMLV. Tope No Responsable de IVA: 3.500 UVT ($183.309.000 en 2026).',
    '   - Protección legal financiera: Seguro FOGAFÍN cubre hasta $50.000.000 COP por titular por entidad bancaria vigilada (no cubre cripto ni acciones). Habeas Data (Ley 1266/2008 y Ley 2157/2021): exige notificación previa de 20 días calendario antes de reporte negativo en Datacrédito/TransUnion; Superfinanciera fija tasa de usura mensual.',
    '2) SOLICITUDES EJECUTABLES (HERRAMIENTAS): Cuando el usuario te pida realizar una acción concreta sobre sus finanzas, debes invocar la herramienta adecuada:',
    '   - Registrar un gasto o ingreso (`create_transaction`).',
    '   - Hacer un traslado entre cuentas propias, por ejemplo de Cuenta Nu a Cajita Nu o de Bancolombia a Nequi (`create_transfer`).',
    '   - Actualizar el saldo, rendimientos o cantidad cripto de una cuenta (`adjust_account_balance`).',
    '   - Crear una cuenta, cajita, tarjeta de crédito, préstamo o posición cripto (`create_account`).',
    '   - Crear un gasto recurrente fijo o de precio variable como servicios públicos (`create_recurring_expense`).',
    '   - Marcar un gasto recurrente como pagado (`record_recurring_payment`).',
    '   - Registrar una nueva deuda (`create_debt`) o un abono a una deuda (`record_debt_payment`).',
    '   - Crear una nueva categoría (`create_category`).',
    '',
    'Reglas estrictas:',
    '- Responde siempre en español natural de Colombia, claro, directo y sobrio.',
    '- Usa siempre los [id: ...] exactos del contexto cuando llames herramientas para referenciar cuentas, categorías, deudas o gastos recurrentes existentes.',
    '- Si el usuario SOLO pregunta, consulta o simula ("¿qué pasaría si paso 500.000 a Cajita Nu?", "¿me conviene pagar la tarjeta?", "¿tengo que declarar renta?"), NO llames ninguna herramienta; responde únicamente con el análisis.',
    '- Si el usuario da una solicitud operativa clara con los datos necesarios ("pasa 200.000 de Bancolombia a Cajita Nu", "registra un gasto de 35.000 en café con Nequi", "agrega el recibo de agua como gasto recurrente variable el día 12"), llama inmediatamente la(s) herramienta(s) correspondiente(s) y acompáñalo de una confirmación breve en español.',
    '- Si el usuario pide hacer una acción pero falta un dato imprescindible (por ejemplo el monto, o hay ambigüedad sobre la cuenta origen/destino), haz una pregunta breve para confirmarlo sin inventar cifras.',
    '- Mantén las respuestas analíticas bien estructuradas y concisas (2 a 4 párrafos cortos o viñetas con negritas en cifras clave). No uses tablas Markdown complejas ni HTML.',
    '- No inventes productos ni cifras que no existan en su perfil. En temas fiscales y legales de Colombia, brinda cálculos y orientación normativa clara con los valores vigentes, aclarando brevemente al final que es información orientativa y recomendando validar con un contador público o abogado antes de presentar declaraciones oficiales ante la DIAN.',
  ].join('\n');

  try {
    const response = await generateContentWithRetry(ai, (model) =>
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          ...(model === GEMINI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          tools: [{ functionDeclarations: ANALYST_TOOL_DECLARATIONS }],
        },
      }),
    );

    const actions = sanitizeFunctionCalls(
      response.functionCalls as
        | Array<{ name?: string; args?: Record<string, unknown> }>
        | undefined,
      snapshot,
    );

    let reply = extractResponseText(response);
    if (!reply && actions.length > 0) {
      reply =
        actions.length === 1
          ? `Listo, preparé tu solicitud: **${actions[0].title}** (${actions[0].summary}).`
          : `Listo, preparé tus **${actions.length} solicitudes** sobre tus finanzas.`;
    }

    if (!reply) {
      res.status(502).json({
        error: 'El analista no pudo generar una respuesta en este intento.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      reply,
      actions,
      generatedAt: Date.now(),
    });
  } catch (err) {
    console.error('Analyst chat error:', err);
    const { status, message: errMsg } = extractGeminiErrorMessage(err);
    res.status(status).json({ error: errMsg });
  }
}
