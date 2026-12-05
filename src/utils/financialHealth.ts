import type { BinancePriceMap } from '../services/binanceService';
import type {
  CategoryBudget,
  Debt,
  FinancialAccount,
  Transaction,
} from '../types/finance';
import {
  computePortfolioConsolidation,
  getTodayDateKey,
  toCOP,
} from './format';

export type HealthActionTarget = 'budgets' | 'goals' | 'debts' | 'accounts';

export interface FinancialHealthPillar {
  id: 'savings' | 'emergency' | 'debt' | 'budgets';
  label: string;
  score: number;
  maxScore: number;
  metricLabel: string;
  detail: string;
  actionTarget: HealthActionTarget;
  actionLabel: string;
}

export interface FinancialHealthTip {
  id: string;
  text: string;
  actionTarget: HealthActionTarget;
  actionLabel: string;
}

export interface FinancialHealthReport {
  score: number;
  tierLabel: string;
  tierTone: 'excellent' | 'good' | 'fair' | 'attention';
  summaryLine: string;
  pillars: FinancialHealthPillar[];
  tips: FinancialHealthTip[];
}

function daysAgoKey(days: number): string {
  const today = getTodayDateKey();
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y, m - 1, d - days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function computeFinancialHealth(params: {
  transactions: Transaction[];
  accounts: FinancialAccount[];
  debts: Debt[];
  budgets: CategoryBudget[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
}): FinancialHealthReport {
  const {
    transactions,
    accounts,
    debts,
    budgets,
    usdToCopRate,
    binancePrices,
  } = params;

  const todayKey = getTodayDateKey();
  const currentMonthKey = todayKey.slice(0, 7);
  const last30Key = daysAgoKey(30);
  const last90Key = daysAgoKey(90);

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  // --- Pillar 1: Savings Rate (last 30 days, fallback to current month) ---
  let income30 = 0;
  let expense30 = 0;
  for (const tx of transactions) {
    if (tx.date >= last30Key && tx.date <= todayKey) {
      if (tx.type === 'income') income30 += tx.amount;
      else if (tx.type === 'expense') expense30 += tx.amount;
    }
  }

  let savingsScore = 12;
  let savingsMetric = 'Sin datos';
  let savingsDetail = 'Registra tus ingresos de los últimos 30 días para medir ahorro.';
  if (income30 > 0) {
    const rate = ((income30 - expense30) / income30) * 100;
    const roundedRate = Math.round(rate);
    savingsMetric = `${roundedRate}%`;
    if (rate >= 25) {
      savingsScore = 25;
      savingsDetail = 'Ahorras más del 25% de tus ingresos recientes.';
    } else if (rate >= 20) {
      savingsScore = 23;
      savingsDetail = 'Cumples la regla de ahorrar al menos el 20%.';
    } else if (rate >= 10) {
      savingsScore = Math.round(15 + ((rate - 10) / 10) * 7);
      savingsDetail = 'Buen ritmo; subir al 20% fortalecerá tu colchón.';
    } else if (rate > 0) {
      savingsScore = Math.round(8 + (rate / 10) * 7);
      savingsDetail = 'Superávit ajustado; revisa gastos hormiga o recurrentes.';
    } else {
      savingsScore = Math.max(0, Math.round(6 + rate / 8));
      savingsDetail = 'Tus gastos superan tus ingresos en los últimos 30 días.';
    }
  }

  // --- Pillar 2: Emergency Fund (Liquid + Savings / Monthly Avg Expense) ---
  const liquidReserveCOP = consolidation.ahorroCOP + consolidation.liquidityCOP;
  let expense90 = 0;
  const activeExpenseMonths = new Set<string>();
  for (const tx of transactions) {
    if (tx.type === 'expense' && tx.date >= last90Key && tx.date <= todayKey) {
      expense90 += tx.amount;
      activeExpenseMonths.add(tx.monthKey);
    }
  }
  const monthDivisor = Math.max(1, Math.min(3, activeExpenseMonths.size || 1));
  const avgMonthlyExpense = expense90 > 0 ? expense90 / monthDivisor : expense30;

  let emergencyScore = 10;
  let emergencyMetric = '0 meses';
  let emergencyDetail = 'Agrega tus cuentas de ahorro o liquidez para calcular cobertura.';

  if (avgMonthlyExpense > 0) {
    const monthsCovered = liquidReserveCOP / avgMonthlyExpense;
    emergencyMetric = `${monthsCovered.toFixed(1)} meses`;
    if (monthsCovered >= 6) {
      emergencyScore = 25;
      emergencyDetail = 'Fondo sólido: cubres 6 o más meses de gastos.';
    } else if (monthsCovered >= 3) {
      emergencyScore = Math.round(18 + ((monthsCovered - 3) / 3) * 6);
      emergencyDetail = 'Cobertura saludable; meta ideal de 6 meses.';
    } else if (monthsCovered >= 1) {
      emergencyScore = Math.round(9 + ((monthsCovered - 1) / 2) * 8);
      emergencyDetail = 'Cubres más de 1 mes; apunta a llegar a 3 meses.';
    } else {
      emergencyScore = Math.round(monthsCovered * 8);
      emergencyDetail = 'Menos de 1 mes cubierto; prioriza construir reserva líquida.';
    }
  } else if (liquidReserveCOP > 0) {
    emergencyScore = 20;
    emergencyMetric = 'Con reserva';
    emergencyDetail = 'Tienes liquidez registrada; suma gastos para medir cobertura exacta.';
  }

  // --- Pillar 3: Debt & Credit Card Control ---
  let cardLimitCOP = 0;
  let cardUsedCOP = 0;
  for (const acc of accounts) {
    if (acc.kind === 'credit_card') {
      cardLimitCOP += toCOP(acc.creditLimit, acc.currency, usdToCopRate);
      cardUsedCOP += toCOP(acc.balance, acc.currency, usdToCopRate);
    }
  }
  const cardUtilPct =
    cardLimitCOP > 0 ? Math.round((cardUsedCOP / cardLimitCOP) * 100) : null;
  const debtToAssetRatio =
    consolidation.totalAssetsCOP > 0
      ? consolidation.totalLiabilitiesCOP / consolidation.totalAssetsCOP
      : consolidation.totalLiabilitiesCOP > 0
        ? 1.5
        : 0;

  let debtScore = 25;
  if (cardUtilPct !== null) {
    if (cardUtilPct > 75) debtScore -= 12;
    else if (cardUtilPct > 50) debtScore -= 8;
    else if (cardUtilPct > 30) debtScore -= 4;
  }
  if (debtToAssetRatio > 1) debtScore -= 13;
  else if (debtToAssetRatio > 0.6) debtScore -= 9;
  else if (debtToAssetRatio > 0.35) debtScore -= 5;
  else if (debtToAssetRatio > 0.15) debtScore -= 2;
  debtScore = Math.max(0, Math.min(25, debtScore));

  let debtMetric = 'Sin deudas';
  let debtDetail = 'Nivel de endeudamiento muy controlado.';
  if (consolidation.totalLiabilitiesCOP === 0) {
    debtMetric = 'Libre de deuda';
    debtDetail = 'No tienes saldos de pasivos ni tarjetas usadas.';
  } else if (cardUtilPct !== null) {
    debtMetric = `${cardUtilPct}% cupo TC`;
    debtDetail =
      cardUtilPct <= 30
        ? 'Uso de tarjetas sano (por debajo del 30% del cupo).'
        : 'Reducir el uso de tarjeta debajo del 30% mejora tu puntaje e intereses.';
  } else {
    const ratioPct = Math.round(debtToAssetRatio * 100);
    debtMetric = `${ratioPct}% pasivo/activo`;
    debtDetail =
      debtToAssetRatio <= 0.35
        ? 'Relación de deuda manejable frente a tu patrimonio.'
        : 'Tu carga de pasivos es alta respecto a tus activos actuales.';
  }

  // --- Pillar 4: Budget Discipline ---
  let budgetScore = 18;
  let budgetMetric = 'Sin topes';
  let budgetDetail = 'Define presupuestos mensuales para elevar tu control de gasto.';

  if (budgets.length > 0) {
    const spentByCat = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.monthKey === currentMonthKey) {
        spentByCat.set(tx.categoryId, (spentByCat.get(tx.categoryId) ?? 0) + tx.amount);
      }
    }
    let withinLimit = 0;
    let exceeded = 0;
    for (const b of budgets) {
      const spent = spentByCat.get(b.categoryId) ?? 0;
      if (spent > b.monthlyLimit) exceeded += 1;
      else withinLimit += 1;
    }
    const complianceRatio = withinLimit / budgets.length;
    budgetScore = Math.round(complianceRatio * 25);
    budgetMetric = `${withinLimit}/${budgets.length} en meta`;
    budgetDetail =
      exceeded === 0
        ? 'Todos tus presupuestos del mes están bajo control.'
        : `${exceeded} ${exceeded === 1 ? 'categoría superó' : 'categorías superaron'} el límite mensual.`;
  } else if (avgMonthlyExpense > 0) {
    let currMonthExpense = 0;
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.monthKey === currentMonthKey) {
        currMonthExpense += tx.amount;
      }
    }
    if (currMonthExpense <= avgMonthlyExpense) {
      budgetScore = 19;
      budgetMetric = 'Estable';
      budgetDetail = 'Gasto del mes dentro de tu promedio; crea topes para ganar 6 pts más.';
    } else {
      budgetScore = 12;
      budgetMetric = 'Por encima';
      budgetDetail = 'Este mes gastas más que tu promedio reciente; configura presupuestos.';
    }
  }

  const pillars: FinancialHealthPillar[] = [
    {
      id: 'savings',
      label: 'Tasa de ahorro',
      score: savingsScore,
      maxScore: 25,
      metricLabel: savingsMetric,
      detail: savingsDetail,
      actionTarget: 'goals',
      actionLabel: 'Ver metas',
    },
    {
      id: 'emergency',
      label: 'Fondo de emergencia',
      score: emergencyScore,
      maxScore: 25,
      metricLabel: emergencyMetric,
      detail: emergencyDetail,
      actionTarget: 'accounts',
      actionLabel: 'Ver cuentas',
    },
    {
      id: 'debt',
      label: 'Control de deuda',
      score: debtScore,
      maxScore: 25,
      metricLabel: debtMetric,
      detail: debtDetail,
      actionTarget: 'debts',
      actionLabel: 'Ver deudas',
    },
    {
      id: 'budgets',
      label: 'Disciplina de presupuesto',
      score: budgetScore,
      maxScore: 25,
      metricLabel: budgetMetric,
      detail: budgetDetail,
      actionTarget: 'budgets',
      actionLabel: 'Presupuestos',
    },
  ];

  const score = Math.max(
    0,
    Math.min(100, pillars.reduce((sum, p) => sum + p.score, 0)),
  );

  let tierLabel = 'Requiere atención';
  let tierTone: FinancialHealthReport['tierTone'] = 'attention';
  let summaryLine = 'Hay oportunidades claras para equilibrar liquidez y gastos.';

  if (score >= 80) {
    tierLabel = 'Excelente';
    tierTone = 'excellent';
    summaryLine = 'Tus hábitos de ahorro, reserva y control están en gran forma.';
  } else if (score >= 65) {
    tierLabel = 'Saludable';
    tierTone = 'good';
    summaryLine = 'Base financiera sólida con espacio puntual para optimizar.';
  } else if (score >= 45) {
    tierLabel = 'En equilibrio';
    tierTone = 'fair';
    summaryLine = 'Estabilidad moderada; fortalecer un par de pilares marcará la diferencia.';
  }

  // Pick top 2 lowest-scoring pillars as concrete recommendations
  const tips: FinancialHealthTip[] = [...pillars]
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .filter((p) => p.score < 24)
    .map((p) => ({
      id: `tip-${p.id}`,
      text: `${p.label}: ${p.detail}`,
      actionTarget: p.actionTarget,
      actionLabel: p.actionLabel,
    }));

  return {
    score,
    tierLabel,
    tierTone,
    summaryLine,
    pillars,
    tips,
  };
}
