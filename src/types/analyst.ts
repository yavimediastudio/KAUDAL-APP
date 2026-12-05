import type {
  AccountCurrency,
  AccountKind,
  ConsolidationGroup,
  FlowType,
  RecurringSection,
} from './finance';

export interface AnalystAccountSnapshot {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
  consolidationGroup: ConsolidationGroup;
  currency: AccountCurrency;
  balanceNative: number;
  valueCOP: number;
  valueUSD: number;
  annualRate: number;
  yieldEarnedCOP: number;
  creditLimitCOP: number;
  purchaseRate: number;
  cashAdvanceRate: number;
  latePaymentRate: number;
  managementFeeCOP: number;
  cryptoSymbol: string;
  cryptoQuantity: number;
  unitPriceUSD: number | null;
  change24hPct: number | null;
}

export interface AnalystDebtSnapshot {
  id: string;
  title: string;
  creditor: string;
  totalAmountCOP: number;
  paidAmountCOP: number;
  remainingAmountCOP: number;
  dueDate: string;
}

export interface AnalystCategorySnapshot {
  id: string;
  name: string;
  type: FlowType;
}

export interface AnalystCategoryFlowSnapshot {
  name: string;
  amountCOP: number;
  sharePct: number;
}

export interface AnalystRecurringSnapshot {
  id: string;
  name: string;
  provider: string;
  amountCOP: number;
  variableAmount: boolean;
  section: RecurringSection;
  monthlyEquivalentCOP: number;
  frequency: string;
  billingDay: number;
  categoryName: string;
  autoDebit: boolean;
  paidThisMonth: boolean;
}

export interface FinancialAnalystSnapshot {
  todayDate?: string;
  monthKey: string;
  monthLabel: string;
  usdToCopRate: number;
  usdtCopSource: 'binance_spot' | 'binance_p2p' | 'manual';
  netWorthCOP: number;
  totalAssetsCOP: number;
  totalLiabilitiesCOP: number;
  consolidation: {
    ahorroCOP: number;
    ahorroPct: number;
    liquidityCOP: number;
    liquidityPct: number;
    investmentCOP: number;
    investmentPct: number;
    cryptoCOP: number;
    cryptoUSD: number;
    cryptoPct: number;
    cryptoWeightedChange24hPct: number | null;
  };
  yieldEarned: {
    totalCOP: number;
    totalUSD: number;
    yieldingAccountCount: number;
  };
  creditCards: {
    usedCOP: number;
    limitCOP: number;
    availableCOP: number;
    utilizationPct: number;
    totalMonthlyManagementFeeCOP: number;
  };
  loansCOP: number;
  standaloneDebtsCOP: number;
  monthlyCashflow: {
    incomeCOP: number;
    expenseCOP: number;
    balanceCOP: number;
    savingsRatePct: number | null;
    transactionCount: number;
    topExpenseCategories: AnalystCategoryFlowSnapshot[];
    topIncomeCategories: AnalystCategoryFlowSnapshot[];
  };
  recurringMonthlyTotalCOP?: number;
  recurringExpenses?: AnalystRecurringSnapshot[];
  categories?: AnalystCategorySnapshot[];
  accounts: AnalystAccountSnapshot[];
  activeDebts: AnalystDebtSnapshot[];
}

export type HealthLabel =
  | 'Excelente'
  | 'Saludable'
  | 'Estable'
  | 'Atención'
  | 'Crítico';

export interface DiagnosisRatio {
  label: string;
  value: string;
  assessment: string;
  status: 'positive' | 'neutral' | 'warning';
}

export interface DiagnosisStrength {
  title: string;
  detail: string;
}

export interface DiagnosisRisk {
  title: string;
  detail: string;
  severity: 'high' | 'medium' | 'low';
}

export interface DiagnosisActionItem {
  priority: number;
  title: string;
  impact: string;
  step: string;
}

export interface FinancialDiagnosis {
  healthScore: number;
  healthLabel: HealthLabel;
  headline: string;
  executiveSummary: string;
  keyRatios: DiagnosisRatio[];
  strengths: DiagnosisStrength[];
  risks: DiagnosisRisk[];
  actionPlan: DiagnosisActionItem[];
}

export type AnalystActionToolName =
  | 'create_transaction'
  | 'create_transfer'
  | 'adjust_account_balance'
  | 'create_account'
  | 'create_recurring_expense'
  | 'record_recurring_payment'
  | 'create_debt'
  | 'record_debt_payment'
  | 'create_category';

export type AnalystActionStatus =
  | 'pending'
  | 'executing'
  | 'executed'
  | 'error'
  | 'dismissed';

export interface AnalystProposedAction {
  id: string;
  toolName: AnalystActionToolName;
  title: string;
  summary: string;
  args: Record<string, unknown>;
}

export interface AnalystActionItem extends AnalystProposedAction {
  status: AnalystActionStatus;
  resultMessage?: string;
  errorMessage?: string;
}

export interface AnalystChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  actions?: AnalystActionItem[];
  createdAt: number;
}
