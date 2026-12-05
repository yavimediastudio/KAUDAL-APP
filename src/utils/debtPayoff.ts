import type { Debt, FinancialAccount } from '../types/finance';
import { getCurrentMonthKey, shiftMonthKey, toCOP } from './format';

export type PayoffStrategy = 'avalanche' | 'snowball';

export interface PayoffDebtItem {
  id: string;
  name: string;
  source: 'credit_card' | 'loan' | 'debt';
  entityLabel: string;
  balanceCOP: number;
  aprEA: number; // Tasa efectiva anual (% E.A.)
  monthlyMinPaymentCOP: number;
}

export interface DebtPayoffMilestone {
  id: string;
  name: string;
  entityLabel: string;
  initialBalanceCOP: number;
  aprEA: number;
  payoffMonthIndex: number; // 1-based month index when paid off
  payoffMonthKey: string;
  totalInterestCOP: number;
}

export interface DebtPayoffPoint {
  monthIndex: number;
  monthKey: string;
  remainingBalanceCOP: number;
  cumulativeInterestCOP: number;
}

export interface DebtPayoffSimulation {
  strategy: PayoffStrategy;
  monthsToPayoff: number;
  payoffMonthKey: string;
  totalInitialBalanceCOP: number;
  totalInterestCOP: number;
  totalPaidCOP: number;
  monthlyBudgetCOP: number;
  completedWithinCap: boolean;
  milestones: DebtPayoffMilestone[];
  timeline: DebtPayoffPoint[];
}

export function buildPayoffDebtItems(
  accounts: FinancialAccount[],
  debts: Debt[],
  usdToCopRate: number,
): PayoffDebtItem[] {
  const items: PayoffDebtItem[] = [];

  for (const acc of accounts) {
    if (acc.kind !== 'credit_card' && acc.kind !== 'loan') continue;
    const balanceCOP = toCOP(acc.balance, acc.currency, usdToCopRate);
    if (balanceCOP <= 0) continue;

    const rawApr =
      acc.kind === 'credit_card'
        ? acc.purchaseRate || acc.annualRate || 28
        : acc.annualRate || 18;
    // Realistic Colombian minimum monthly payment heuristic (~5% for credit cards, ~4% for loans, min $50k)
    const minPayment = Math.min(
      balanceCOP,
      Math.max(
        50_000,
        Math.round(
          (balanceCOP * (acc.kind === 'credit_card' ? 0.055 : 0.045)) / 1000,
        ) * 1000,
      ),
    );

    items.push({
      id: `acc-${acc.id}`,
      name: acc.name,
      source: acc.kind,
      entityLabel: acc.institution || (acc.kind === 'credit_card' ? 'Tarjeta' : 'Préstamo'),
      balanceCOP,
      aprEA: Math.max(0, Math.min(80, Number(rawApr))),
      monthlyMinPaymentCOP: minPayment,
    });
  }

  for (const debt of debts) {
    if (debt.status !== 'active') continue;
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    if (remaining <= 0) continue;

    const minPayment = Math.min(
      remaining,
      Math.max(50_000, Math.round((remaining * 0.06) / 1000) * 1000),
    );

    items.push({
      id: `debt-${debt.id}`,
      name: debt.title,
      source: 'debt',
      entityLabel: debt.creditor || 'Deuda personal',
      balanceCOP: remaining,
      aprEA: 0, // Personal debts default to 0% E.A. unless user adjusts in simulator
      monthlyMinPaymentCOP: minPayment,
    });
  }

  return items;
}

export function simulateDebtPayoff(
  items: PayoffDebtItem[],
  strategy: PayoffStrategy,
  extraMonthlyPaymentCOP: number,
  startMonthKey: string = getCurrentMonthKey(),
): DebtPayoffSimulation {
  const activeInput = items.filter((d) => d.balanceCOP > 0);
  const totalInitialBalanceCOP = activeInput.reduce(
    (sum, d) => sum + d.balanceCOP,
    0,
  );
  const baseMinTotal = activeInput.reduce(
    (sum, d) => sum + Math.max(10_000, d.monthlyMinPaymentCOP),
    0,
  );
  const safeExtra = Math.max(0, Math.round(extraMonthlyPaymentCOP));
  const monthlyBudgetCOP = baseMinTotal + safeExtra;

  if (activeInput.length === 0) {
    return {
      strategy,
      monthsToPayoff: 0,
      payoffMonthKey: startMonthKey,
      totalInitialBalanceCOP: 0,
      totalInterestCOP: 0,
      totalPaidCOP: 0,
      monthlyBudgetCOP: 0,
      completedWithinCap: true,
      milestones: [],
      timeline: [
        {
          monthIndex: 0,
          monthKey: startMonthKey,
          remainingBalanceCOP: 0,
          cumulativeInterestCOP: 0,
        },
      ],
    };
  }

  interface SimDebt {
    item: PayoffDebtItem;
    balance: number;
    monthlyRate: number;
    interestAccrued: number;
    paidOffMonth: number | null;
  }

  const working: SimDebt[] = activeInput.map((item) => ({
    item,
    balance: item.balanceCOP,
    // Colombian Effective Annual (E.A.) to Effective Monthly (E.M.) conversion
    monthlyRate:
      item.aprEA > 0 ? Math.pow(1 + item.aprEA / 100, 1 / 12) - 1 : 0,
    interestAccrued: 0,
    paidOffMonth: null,
  }));

  const MAX_MONTHS = 240; // 20 years cap
  const timeline: DebtPayoffPoint[] = [
    {
      monthIndex: 0,
      monthKey: startMonthKey,
      remainingBalanceCOP: Math.round(totalInitialBalanceCOP),
      cumulativeInterestCOP: 0,
    },
  ];

  let month = 0;
  let totalInterest = 0;
  let totalPaid = 0;

  while (month < MAX_MONTHS) {
    const alive = working.filter((d) => d.balance > 0.5);
    if (alive.length === 0) break;

    month += 1;
    let availableBudget = monthlyBudgetCOP;

    // 1. Accrue monthly interest
    for (const d of alive) {
      const interest = d.balance * d.monthlyRate;
      d.balance += interest;
      d.interestAccrued += interest;
      totalInterest += interest;
    }

    // 2. Pay required minimum on each active debt
    for (const d of alive) {
      const minRequired = Math.max(10_000, d.item.monthlyMinPaymentCOP);
      const payment = Math.min(d.balance, minRequired, availableBudget);
      d.balance -= payment;
      availableBudget -= payment;
      totalPaid += payment;
      if (d.balance <= 1) {
        d.balance = 0;
        if (d.paidOffMonth === null) d.paidOffMonth = month;
      }
    }

    // 3. Apply snowball / avalanche extra pool in strategy priority order
    if (availableBudget > 1) {
      const priorityQueue = working
        .filter((d) => d.balance > 0.5)
        .sort((a, b) => {
          if (strategy === 'avalanche') {
            if (b.item.aprEA !== a.item.aprEA) return b.item.aprEA - a.item.aprEA;
            return a.balance - b.balance;
          }
          if (a.balance !== b.balance) return a.balance - b.balance;
          return b.item.aprEA - a.item.aprEA;
        });

      for (const target of priorityQueue) {
        if (availableBudget <= 1) break;
        const extraApplied = Math.min(target.balance, availableBudget);
        target.balance -= extraApplied;
        availableBudget -= extraApplied;
        totalPaid += extraApplied;
        if (target.balance <= 1) {
          target.balance = 0;
          if (target.paidOffMonth === null) target.paidOffMonth = month;
        }
      }
    }

    const remainingTotal = working.reduce((sum, d) => sum + d.balance, 0);
    timeline.push({
      monthIndex: month,
      monthKey: shiftMonthKey(startMonthKey, month),
      remainingBalanceCOP: Math.round(remainingTotal),
      cumulativeInterestCOP: Math.round(totalInterest),
    });

    if (remainingTotal <= 1) break;
  }

  const completedWithinCap = working.every((d) => d.balance <= 1);
  const milestones: DebtPayoffMilestone[] = working
    .map((d) => {
      const payoffIdx = d.paidOffMonth ?? MAX_MONTHS;
      return {
        id: d.item.id,
        name: d.item.name,
        entityLabel: d.item.entityLabel,
        initialBalanceCOP: d.item.balanceCOP,
        aprEA: d.item.aprEA,
        payoffMonthIndex: payoffIdx,
        payoffMonthKey: shiftMonthKey(startMonthKey, payoffIdx),
        totalInterestCOP: Math.round(d.interestAccrued),
      };
    })
    .sort((a, b) => a.payoffMonthIndex - b.payoffMonthIndex);

  return {
    strategy,
    monthsToPayoff: month,
    payoffMonthKey: shiftMonthKey(startMonthKey, month),
    totalInitialBalanceCOP: Math.round(totalInitialBalanceCOP),
    totalInterestCOP: Math.round(totalInterest),
    totalPaidCOP: Math.round(totalPaid),
    monthlyBudgetCOP: Math.round(monthlyBudgetCOP),
    completedWithinCap,
    milestones,
    timeline,
  };
}
