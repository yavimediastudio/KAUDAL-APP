import type { BinancePriceMap } from '../services/binanceService';
import type { Debt, FinancialAccount, Transaction } from '../types/finance';
import {
  computePortfolioConsolidation,
  resolveAccountLiveValuation,
} from './format';

export type TaxYear = 2026 | 2025;

export interface ColombiaTaxYearConfig {
  year: TaxYear;
  uvt: number;
  uvtResolution: string;
  smmlv: number;
  transportAid: number;
  gmfMonthlyExemptUvt: number;
  gmfMonthlyExemptCOP: number;
  lowAmountDepositExemptUvt: number;
  lowAmountDepositExemptCOP: number;
  rentaGrossWealthUvt: number;
  rentaGrossWealthCOP: number;
  rentaIncomeUvt: number;
  rentaIncomeCOP: number;
  rentaCardSpendUvt: number;
  rentaCardSpendCOP: number;
  rentaTotalPurchasesUvt: number;
  rentaTotalPurchasesCOP: number;
  rentaDepositsUvt: number;
  rentaDepositsCOP: number;
  minPenaltyUvt: number;
  minPenaltyCOP: number;
  ivaThresholdUvt: number;
  ivaThresholdCOP: number;
  foreignAssetsForm160Uvt: number;
  foreignAssetsForm160COP: number;
  wealthTaxNetUvt: number;
  wealthTaxNetCOP: number;
  fogafinLimitCOP: number;
  filingCalendarLabel: string;
}

export const COLOMBIA_TAX_CONFIG: Record<TaxYear, ColombiaTaxYearConfig> = {
  2026: {
    year: 2026,
    uvt: 52_374,
    uvtResolution: 'Resolución DIAN 000238 de 2025',
    smmlv: 1_750_905,
    transportAid: 249_095,
    gmfMonthlyExemptUvt: 350,
    gmfMonthlyExemptCOP: 350 * 52_374, // $18.330.900
    lowAmountDepositExemptUvt: 65,
    lowAmountDepositExemptCOP: 65 * 52_374, // $3.404.310
    rentaGrossWealthUvt: 4_500,
    rentaGrossWealthCOP: 4_500 * 52_374, // $235.683.000
    rentaIncomeUvt: 1_400,
    rentaIncomeCOP: 1_400 * 52_374, // $73.323.600
    rentaCardSpendUvt: 1_400,
    rentaCardSpendCOP: 1_400 * 52_374,
    rentaTotalPurchasesUvt: 1_400,
    rentaTotalPurchasesCOP: 1_400 * 52_374,
    rentaDepositsUvt: 1_400,
    rentaDepositsCOP: 1_400 * 52_374,
    minPenaltyUvt: 10,
    minPenaltyCOP: 524_000,
    ivaThresholdUvt: 3_500,
    ivaThresholdCOP: 3_500 * 52_374, // $183.309.000
    foreignAssetsForm160Uvt: 2_000,
    foreignAssetsForm160COP: 2_000 * 52_374, // $104.748.000
    wealthTaxNetUvt: 72_000,
    wealthTaxNetCOP: 72_000 * 52_374, // $3.770.928.000
    fogafinLimitCOP: 50_000_000,
    filingCalendarLabel: 'Agosto – Octubre 2027 (para año gravable 2026)',
  },
  2025: {
    year: 2025,
    uvt: 49_799,
    uvtResolution: 'Resolución DIAN 000193 de 2024',
    smmlv: 1_423_500,
    transportAid: 200_000,
    gmfMonthlyExemptUvt: 350,
    gmfMonthlyExemptCOP: 350 * 49_799, // $17.429.650
    lowAmountDepositExemptUvt: 65,
    lowAmountDepositExemptCOP: 65 * 49_799, // $3.236.935
    rentaGrossWealthUvt: 4_500,
    rentaGrossWealthCOP: 4_500 * 49_799, // $224.095.500
    rentaIncomeUvt: 1_400,
    rentaIncomeCOP: 1_400 * 49_799, // $69.718.600
    rentaCardSpendUvt: 1_400,
    rentaCardSpendCOP: 1_400 * 49_799,
    rentaTotalPurchasesUvt: 1_400,
    rentaTotalPurchasesCOP: 1_400 * 49_799,
    rentaDepositsUvt: 1_400,
    rentaDepositsCOP: 1_400 * 49_799,
    minPenaltyUvt: 10,
    minPenaltyCOP: 498_000,
    ivaThresholdUvt: 3_500,
    ivaThresholdCOP: 3_500 * 49_799, // $174.296.500
    foreignAssetsForm160Uvt: 2_000,
    foreignAssetsForm160COP: 2_000 * 49_799, // $99.598.000
    wealthTaxNetUvt: 72_000,
    wealthTaxNetCOP: 72_000 * 49_799,
    fogafinLimitCOP: 50_000_000,
    filingCalendarLabel: '12 de agosto – 26 de octubre de 2026 (AG 2025)',
  },
};

export type ThresholdStatus = 'below' | 'approaching' | 'exceeded';

export interface RentaThresholdMetric {
  id: 'wealth' | 'income' | 'credit_cards' | 'purchases' | 'deposits';
  label: string;
  legalBasis: string;
  currentCOP: number;
  limitCOP: number;
  limitUvt: number;
  currentUvt: number;
  pct: number;
  status: ThresholdStatus;
  sourceNote: string;
}

export interface YieldWithholdingEstimate {
  accountId: string;
  accountName: string;
  institution: string;
  balanceCOP: number;
  annualRatePct: number;
  withholdingRatePct: number; // 7% cajitas/ahorro, 4% CDT
  productTaxType: 'CDT (4%)' | 'Ahorro / Cajita (7%)';
  estimatedAnnualGrossCOP: number;
  estimatedAnnualWithholdingCOP: number;
  estimatedAnnualNetCOP: number;
  recordedYieldCOP: number;
}

export interface FogafinExposureItem {
  institution: string;
  totalDepositedCOP: number;
  coveredCOP: number;
  excessUninsuredCOP: number;
  isCoveredEntity: boolean;
}

export interface UserColombiaTaxSnapshot {
  config: ColombiaTaxYearConfig;
  grossWealthCOP: number;
  netWorthCOP: number;
  liabilitiesCOP: number;
  annualIncomeCOP: number;
  annualCardSpendCOP: number;
  annualTotalPurchasesCOP: number;
  annualTrackedDepositsCOP: number;
  currentMonthBankOutflowsCOP: number;
  cryptoTotalCOP: number;
  cryptoTotalUvt: number;
  usdNonCryptoCOP: number;
  foreignExposureCOP: number;
  foreignExposureUvt: number;
  mustFileRenta: boolean;
  approachingRenta: boolean;
  thresholds: RentaThresholdMetric[];
  yieldWithholdings: YieldWithholdingEstimate[];
  totalEstimatedAnnualGrossYieldCOP: number;
  totalEstimatedAnnualWithholdingCOP: number;
  fogafinExposure: FogafinExposureItem[];
}

function classifyThresholdStatus(pct: number): ThresholdStatus {
  if (pct >= 100) return 'exceeded';
  if (pct >= 75) return 'approaching';
  return 'below';
}

export function isLikelyCdtAccount(account: FinancialAccount): boolean {
  const haystack = `${account.name} ${account.notes}`.toLowerCase();
  return /\bcdt\b|certificado de dep[oó]sito|renta fija/.test(haystack);
}

export function computeUserColombiaTaxSnapshot(params: {
  taxYear: TaxYear;
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  currentMonthKey: string;
}): UserColombiaTaxSnapshot {
  const {
    taxYear,
    accounts,
    debts,
    transactions,
    usdToCopRate,
    binancePrices,
    currentMonthKey,
  } = params;
  const config = COLOMBIA_TAX_CONFIG[taxYear];
  const yearPrefix = `${taxYear}-`;

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const yearTxs = transactions.filter((t) => t.date.startsWith(yearPrefix));

  let annualIncomeCOP = 0;
  let annualCardSpendCOP = 0;
  let annualTotalPurchasesCOP = 0;
  let annualTrackedDepositsCOP = 0;

  for (const tx of yearTxs) {
    if (tx.type === 'income') {
      annualIncomeCOP += tx.amount;
      annualTrackedDepositsCOP += tx.amount;
    } else if (tx.type === 'expense') {
      annualTotalPurchasesCOP += tx.amount;
      const acc = tx.accountId ? accountById.get(tx.accountId) : undefined;
      if (acc?.kind === 'credit_card') {
        annualCardSpendCOP += tx.amount;
      }
    } else if (tx.type === 'transfer') {
      // Bank-to-bank incoming transfers also count toward DIAN's 1,400 UVT consignaciones threshold
      const toAcc = tx.toAccountId ? accountById.get(tx.toAccountId) : undefined;
      if (toAcc && toAcc.kind !== 'cash') {
        annualTrackedDepositsCOP += tx.amount;
      }
    }
  }

  // Current month bank/electronic outflows (excluding physical cash & credit card purchases) for 4x1000 monitor
  let currentMonthBankOutflowsCOP = 0;
  for (const tx of transactions) {
    if (!tx.date.startsWith(`${currentMonthKey}-`)) continue;
    if (tx.type === 'expense' || tx.type === 'transfer') {
      const fromAcc = tx.accountId ? accountById.get(tx.accountId) : undefined;
      if (
        fromAcc &&
        (fromAcc.kind === 'savings' || fromAcc.kind === 'savings_box')
      ) {
        currentMonthBankOutflowsCOP += tx.amount;
      }
    }
  }

  // Crypto & foreign exposure
  let cryptoTotalCOP = 0;
  let usdNonCryptoCOP = 0;
  const yieldWithholdings: YieldWithholdingEstimate[] = [];
  const fogafinMap = new Map<string, number>();

  for (const acc of accounts) {
    const val = resolveAccountLiveValuation(acc, usdToCopRate, binancePrices);
    if (acc.kind === 'crypto') {
      cryptoTotalCOP += val.valueCOP;
    } else if (
      acc.currency === 'USD' &&
      acc.kind !== 'credit_card' &&
      acc.kind !== 'loan'
    ) {
      usdNonCryptoCOP += val.valueCOP;
    }

    if (
      acc.annualRate > 0 &&
      (acc.kind === 'savings' || acc.kind === 'savings_box') &&
      val.valueCOP > 0
    ) {
      const isCdt = isLikelyCdtAccount(acc);
      const withholdingRatePct = isCdt ? 4 : 7;
      const estimatedAnnualGrossCOP = Math.round(
        val.valueCOP * (acc.annualRate / 100),
      );
      const estimatedAnnualWithholdingCOP = Math.round(
        estimatedAnnualGrossCOP * (withholdingRatePct / 100),
      );
      yieldWithholdings.push({
        accountId: acc.id,
        accountName: acc.name,
        institution: acc.institution,
        balanceCOP: Math.round(val.valueCOP),
        annualRatePct: acc.annualRate,
        withholdingRatePct,
        productTaxType: isCdt ? 'CDT (4%)' : 'Ahorro / Cajita (7%)',
        estimatedAnnualGrossCOP,
        estimatedAnnualWithholdingCOP,
        estimatedAnnualNetCOP:
          estimatedAnnualGrossCOP - estimatedAnnualWithholdingCOP,
        recordedYieldCOP: Math.round(acc.yieldEarned || 0),
      });
    }

    // Group Colombian bank/deposit balances per institution for FOGAFIN $50M check
    if (
      (acc.kind === 'savings' || acc.kind === 'savings_box') &&
      acc.currency === 'COP' &&
      val.valueCOP > 0
    ) {
      const instKey = (acc.institution || acc.name).trim() || 'Entidad';
      fogafinMap.set(instKey, (fogafinMap.get(instKey) ?? 0) + val.valueCOP);
    }
  }

  yieldWithholdings.sort(
    (a, b) => b.estimatedAnnualGrossCOP - a.estimatedAnnualGrossCOP,
  );

  const fogafinExposure: FogafinExposureItem[] = Array.from(
    fogafinMap.entries(),
  )
    .map(([institution, totalDepositedCOP]) => {
      const rounded = Math.round(totalDepositedCOP);
      const coveredCOP = Math.min(rounded, config.fogafinLimitCOP);
      const excessUninsuredCOP = Math.max(0, rounded - config.fogafinLimitCOP);
      return {
        institution,
        totalDepositedCOP: rounded,
        coveredCOP,
        excessUninsuredCOP,
        isCoveredEntity: true,
      };
    })
    .sort((a, b) => b.totalDepositedCOP - a.totalDepositedCOP);

  const makeThreshold = (
    id: RentaThresholdMetric['id'],
    label: string,
    legalBasis: string,
    currentCOP: number,
    limitCOP: number,
    limitUvt: number,
    sourceNote: string,
  ): RentaThresholdMetric => {
    const rounded = Math.round(currentCOP);
    const pct = limitCOP > 0 ? Math.round((rounded / limitCOP) * 100) : 0;
    return {
      id,
      label,
      legalBasis,
      currentCOP: rounded,
      limitCOP,
      limitUvt,
      currentUvt: Math.round((rounded / config.uvt) * 10) / 10,
      pct,
      status: classifyThresholdStatus(pct),
      sourceNote,
    };
  };

  const thresholds: RentaThresholdMetric[] = [
    makeThreshold(
      'wealth',
      'Patrimonio bruto',
      '4.500 UVT · Art. 592 E.T.',
      consolidation.totalAssetsCOP,
      config.rentaGrossWealthCOP,
      config.rentaGrossWealthUvt,
      'Suma actual de ahorros, cajitas, efectivo y criptoactivos sin restar deudas.',
    ),
    makeThreshold(
      'income',
      `Ingresos brutos ${taxYear}`,
      '1.400 UVT · Art. 592 E.T.',
      annualIncomeCOP,
      config.rentaIncomeCOP,
      config.rentaIncomeUvt,
      `Ingresos registrados en Kaudal durante ${taxYear}.`,
    ),
    makeThreshold(
      'credit_cards',
      `Consumos tarjeta de crédito ${taxYear}`,
      '1.400 UVT · Art. 594-3 E.T.',
      annualCardSpendCOP,
      config.rentaCardSpendCOP,
      config.rentaCardSpendUvt,
      `Gastos asociados a tus tarjetas de crédito en ${taxYear}.`,
    ),
    makeThreshold(
      'purchases',
      `Compras y consumos totales ${taxYear}`,
      '1.400 UVT · Art. 594-3 E.T.',
      annualTotalPurchasesCOP,
      config.rentaTotalPurchasesCOP,
      config.rentaTotalPurchasesUvt,
      `Total de gastos registrados en ${taxYear}.`,
    ),
    makeThreshold(
      'deposits',
      `Consignaciones y depósitos ${taxYear}`,
      '1.400 UVT · Art. 594-3 E.T.',
      annualTrackedDepositsCOP,
      config.rentaDepositsCOP,
      config.rentaDepositsUvt,
      'Ingresos y traslados entrantes a cuentas bancarias/digitales en el año.',
    ),
  ];

  const mustFileRenta = thresholds.some((t) => t.status === 'exceeded');
  const approachingRenta =
    !mustFileRenta && thresholds.some((t) => t.status === 'approaching');

  const foreignExposureCOP = Math.round(cryptoTotalCOP + usdNonCryptoCOP);

  return {
    config,
    grossWealthCOP: Math.round(consolidation.totalAssetsCOP),
    netWorthCOP: Math.round(consolidation.netWorthCOP),
    liabilitiesCOP: Math.round(consolidation.totalLiabilitiesCOP),
    annualIncomeCOP: Math.round(annualIncomeCOP),
    annualCardSpendCOP: Math.round(annualCardSpendCOP),
    annualTotalPurchasesCOP: Math.round(annualTotalPurchasesCOP),
    annualTrackedDepositsCOP: Math.round(annualTrackedDepositsCOP),
    currentMonthBankOutflowsCOP: Math.round(currentMonthBankOutflowsCOP),
    cryptoTotalCOP: Math.round(cryptoTotalCOP),
    cryptoTotalUvt: Math.round((cryptoTotalCOP / config.uvt) * 10) / 10,
    usdNonCryptoCOP: Math.round(usdNonCryptoCOP),
    foreignExposureCOP,
    foreignExposureUvt: Math.round((foreignExposureCOP / config.uvt) * 10) / 10,
    mustFileRenta,
    approachingRenta,
    thresholds,
    yieldWithholdings,
    totalEstimatedAnnualGrossYieldCOP: yieldWithholdings.reduce(
      (s, i) => s + i.estimatedAnnualGrossCOP,
      0,
    ),
    totalEstimatedAnnualWithholdingCOP: yieldWithholdings.reduce(
      (s, i) => s + i.estimatedAnnualWithholdingCOP,
      0,
    ),
    fogafinExposure,
  };
}

// ---------------------------------------------------------------------------
// Impuesto de Renta Personas Naturales Simulator (Art. 241 E.T. + Ley 2277)
// ---------------------------------------------------------------------------

export interface RentaSimulationInput {
  taxYear: TaxYear;
  annualGrossIncomeCOP: number;
  nonTaxableIncrngoCOP: number; // Aportes obligatorios salud + pensión
  deductionsAndExemptCOP: number; // Medicina prepagada, intereses vivienda, 25% exenta, AFC
  dependentsCount: number; // 0-4 (72 UVT c/u, fuera del límite 40% según Art. 336 E.T.)
  electronicInvoiceSpendCOP: number; // 1% deducible hasta 240 UVT, fuera del límite 40%
  withholdingsPaidCOP: number; // Retenciones practicadas en el año
}

export interface RentaSimulationResult {
  netIncomeCOP: number;
  cappedGeneralDeductionsCOP: number;
  generalCapCOP: number;
  dependentsDeductionCOP: number;
  electronicInvoiceDeductionCOP: number;
  taxableBaseCOP: number;
  taxableBaseUvt: number;
  marginalRatePct: number;
  estimatedTaxCOP: number;
  estimatedBalanceToPayCOP: number; // Positive = saldo a pagar, Negative = saldo a favor
  effectiveRatePct: number;
}

export function simulateColombiaRenta(
  input: RentaSimulationInput,
): RentaSimulationResult {
  const { uvt } = COLOMBIA_TAX_CONFIG[input.taxYear];
  const gross = Math.max(0, input.annualGrossIncomeCOP);
  const incrngo = Math.min(gross, Math.max(0, input.nonTaxableIncrngoCOP));
  const netIncomeCOP = Math.max(0, gross - incrngo);

  // Ley 2277 de 2022: límite conjunto de deducciones y rentas exentas = menor entre 40% ingreso neto y 1.340 UVT
  const generalCapCOP = Math.min(netIncomeCOP * 0.4, 1_340 * uvt);
  const cappedGeneralDeductionsCOP = Math.min(
    Math.max(0, input.deductionsAndExemptCOP),
    generalCapCOP,
  );

  // Beneficios adicionales Ley 2277 fuera del tope de 1.340 UVT:
  const validDependents = Math.max(0, Math.min(4, Math.floor(input.dependentsCount)));
  const dependentsDeductionCOP = validDependents * 72 * uvt;
  const electronicInvoiceDeductionCOP = Math.min(
    Math.max(0, input.electronicInvoiceSpendCOP) * 0.01,
    240 * uvt,
  );

  const taxableBaseCOP = Math.max(
    0,
    netIncomeCOP -
      cappedGeneralDeductionsCOP -
      dependentsDeductionCOP -
      electronicInvoiceDeductionCOP,
  );
  const taxableBaseUvt = taxableBaseCOP / uvt;

  let taxUvt = 0;
  let marginalRatePct = 0;

  // Tabla oficial Art. 241 Estatuto Tributario
  if (taxableBaseUvt <= 1_090) {
    taxUvt = 0;
    marginalRatePct = 0;
  } else if (taxableBaseUvt <= 1_700) {
    taxUvt = (taxableBaseUvt - 1_090) * 0.19;
    marginalRatePct = 19;
  } else if (taxableBaseUvt <= 4_100) {
    taxUvt = (taxableBaseUvt - 1_700) * 0.28 + 116;
    marginalRatePct = 28;
  } else if (taxableBaseUvt <= 8_670) {
    taxUvt = (taxableBaseUvt - 4_100) * 0.33 + 788;
    marginalRatePct = 33;
  } else if (taxableBaseUvt <= 18_970) {
    taxUvt = (taxableBaseUvt - 8_670) * 0.35 + 2_296;
    marginalRatePct = 35;
  } else if (taxableBaseUvt <= 31_000) {
    taxUvt = (taxableBaseUvt - 18_970) * 0.37 + 5_901;
    marginalRatePct = 37;
  } else {
    taxUvt = (taxableBaseUvt - 31_000) * 0.39 + 10_352;
    marginalRatePct = 39;
  }

  const estimatedTaxCOP = Math.round(taxUvt * uvt);
  const estimatedBalanceToPayCOP = Math.round(
    estimatedTaxCOP - Math.max(0, input.withholdingsPaidCOP),
  );
  const effectiveRatePct =
    gross > 0 ? Math.round((estimatedTaxCOP / gross) * 1000) / 10 : 0;

  return {
    netIncomeCOP: Math.round(netIncomeCOP),
    cappedGeneralDeductionsCOP: Math.round(cappedGeneralDeductionsCOP),
    generalCapCOP: Math.round(generalCapCOP),
    dependentsDeductionCOP: Math.round(dependentsDeductionCOP),
    electronicInvoiceDeductionCOP: Math.round(electronicInvoiceDeductionCOP),
    taxableBaseCOP: Math.round(taxableBaseCOP),
    taxableBaseUvt: Math.round(taxableBaseUvt * 10) / 10,
    marginalRatePct,
    estimatedTaxCOP,
    estimatedBalanceToPayCOP,
    effectiveRatePct,
  };
}

// ---------------------------------------------------------------------------
// PILA Independientes Calculator (Regla del 40% IBC)
// ---------------------------------------------------------------------------

export type ArlRiskLevel = 1 | 2 | 3 | 4 | 5;

export const ARL_RISK_RATES: Record<
  ArlRiskLevel,
  { label: string; ratePct: number; examples: string }
> = {
  1: { label: 'Riesgo I (0,522%)', ratePct: 0.522, examples: 'Oficina, tecnología, diseño, consultoría' },
  2: { label: 'Riesgo II (1,044%)', ratePct: 1.044, examples: 'Comercio, visitas técnicas ligeras' },
  3: { label: 'Riesgo III (2,436%)', ratePct: 2.436, examples: 'Manufactura, transporte liviano' },
  4: { label: 'Riesgo IV (4,350%)', ratePct: 4.35, examples: 'Transporte público, obra técnica' },
  5: { label: 'Riesgo V (6,960%)', ratePct: 6.96, examples: 'Construcción pesada, alturas, minería' },
};

export interface PilaCalculationResult {
  ibcCOP: number;
  isMinimumFloor: boolean;
  isMaximumCap: boolean;
  healthCOP: number; // 12.5%
  pensionCOP: number; // 16%
  arlCOP: number;
  solidarityFundCOP: number; // 1% - 2% desde 4 SMMLV
  solidarityRatePct: number;
  totalMonthlyPilaCOP: number;
  pctOfGrossIncome: number;
}

export function calculateIndependentPila(params: {
  monthlyNetIncomeCOP: number;
  arlLevel: ArlRiskLevel;
  taxYear: TaxYear;
}): PilaCalculationResult {
  const { smmlv } = COLOMBIA_TAX_CONFIG[params.taxYear];
  const income = Math.max(0, params.monthlyNetIncomeCOP);
  const rawIbc = income * 0.4;
  const maxIbc = smmlv * 25;

  const isMinimumFloor = rawIbc < smmlv;
  const isMaximumCap = rawIbc > maxIbc;
  const ibcCOP = Math.round(Math.min(maxIbc, Math.max(smmlv, rawIbc)));

  const healthCOP = Math.round(ibcCOP * 0.125);
  const pensionCOP = Math.round(ibcCOP * 0.16);
  const arlRate = ARL_RISK_RATES[params.arlLevel].ratePct / 100;
  const arlCOP = Math.round(ibcCOP * arlRate);

  // Fondo de Solidaridad Pensional (FSP) para IBC >= 4 SMMLV
  const ibcInSmmlv = ibcCOP / smmlv;
  let solidarityRatePct = 0;
  if (ibcInSmmlv >= 20) solidarityRatePct = 2.0;
  else if (ibcInSmmlv >= 19) solidarityRatePct = 1.8;
  else if (ibcInSmmlv >= 18) solidarityRatePct = 1.6;
  else if (ibcInSmmlv >= 17) solidarityRatePct = 1.4;
  else if (ibcInSmmlv >= 16) solidarityRatePct = 1.2;
  else if (ibcInSmmlv >= 4) solidarityRatePct = 1.0;

  const solidarityFundCOP = Math.round(ibcCOP * (solidarityRatePct / 100));
  const totalMonthlyPilaCOP =
    healthCOP + pensionCOP + arlCOP + solidarityFundCOP;
  const pctOfGrossIncome =
    income > 0 ? Math.round((totalMonthlyPilaCOP / income) * 1000) / 10 : 0;

  return {
    ibcCOP,
    isMinimumFloor,
    isMaximumCap,
    healthCOP,
    pensionCOP,
    arlCOP,
    solidarityFundCOP,
    solidarityRatePct,
    totalMonthlyPilaCOP,
    pctOfGrossIncome,
  };
}

// ---------------------------------------------------------------------------
// DIAN Calendar Estimation by Last 2 Digits of Cédula/NIT (Aug–Oct Window)
// ---------------------------------------------------------------------------

export function estimateDianFilingWindow(
  lastTwoDigitsRaw: string,
  taxYear: TaxYear,
): { valid: boolean; label: string; detail: string } {
  const cleaned = lastTwoDigitsRaw.replace(/\D/g, '').slice(-2);
  if (cleaned.length !== 2) {
    return {
      valid: false,
      label: 'Ingresa los 2 últimos dígitos',
      detail: 'La DIAN asigna vencimientos ascendentes del 01 al 00 entre agosto y octubre.',
    };
  }
  const num = cleaned === '00' ? 100 : Number(cleaned);
  const filingYear = taxYear + 1;

  if (num <= 26) {
    return {
      valid: true,
      label: `Mediados a finales de agosto ${filingYear}`,
      detail: `Los dígitos ${cleaned} corresponden al primer bloque del calendario DIAN (agosto ${filingYear}). Verifica la fecha exacta en el calendario oficial DIAN antes de presentar.`,
    };
  }
  if (num <= 66) {
    return {
      valid: true,
      label: `Septiembre ${filingYear}`,
      detail: `Los dígitos ${cleaned} corresponden al bloque intermedio del calendario DIAN (septiembre ${filingYear}). Revisa tu información exógena DIAN desde julio.`,
    };
  }
  return {
    valid: true,
    label: `Octubre ${filingYear}`,
    detail: `Los dígitos ${cleaned} corresponden al último bloque del calendario DIAN (octubre ${filingYear}). Aprovecha para reunir certificados bancarios y facturas electrónicas con tiempo.`,
  };
}

// ---------------------------------------------------------------------------
// Colombian Legal & Fiscal Reference Library
// ---------------------------------------------------------------------------

export type LegalTopicCategory =
  | 'tributario'
  | 'bancos'
  | 'inversiones'
  | 'laboral';

export interface ColombiaLegalGuide {
  id: string;
  category: LegalTopicCategory;
  categoryLabel: string;
  title: string;
  legalReference: string;
  summary: string;
  keyPoints: string[];
  practicalTip: string;
  analystPrompt: string;
}

export const COLOMBIA_LEGAL_GUIDES: ColombiaLegalGuide[] = [
  {
    id: 'gmf-4x1000',
    category: 'tributario',
    categoryLabel: 'Tributario DIAN',
    title: 'Exención del 4x1000 (GMF) hasta 350 UVT mensuales',
    legalReference: 'Art. 879 Estatuto Tributario · Art. 65 Ley 2277 de 2022',
    summary:
      'El Gravamen a los Movimientos Financieros cobra $4 por cada $1.000 retirados o transferidos desde cuentas bancarias. Las personas naturales tienen derecho a exención de hasta 350 UVT mensuales ($18.330.900 en 2026).',
    keyPoints: [
      'Aplica a retiros, transferencias y pagos desde cuentas de ahorro o corriente; no se cobra al recibir dinero.',
      'Los depósitos de bajo monto (como Nequi o DaviPlata sin romper topes) tienen una exención propia de hasta 65 UVT/mes ($3.404.310 en 2026) aparte de tu cuenta principal.',
      'Los traslados entre cuentas del mismo titular dentro del mismo banco están exentos de 4x1000 (por ejemplo, de Cuenta Nu a Cajita Nu).',
    ],
    practicalTip:
      'Marca como exenta la cuenta donde concentres tus salidas más altas del mes y evita pasar plata innecesariamente entre bancos distintos.',
    analystPrompt:
      'Explícame cómo optimizar el 4x1000 (GMF) usando exactamente las cuentas que tengo registradas hoy en Kaudal.',
  },
  {
    id: 'renta-personas-naturales',
    category: 'tributario',
    categoryLabel: 'Tributario DIAN',
    title: 'Declaración de Renta vs. Pagar Impuesto de Renta',
    legalReference: 'Art. 241, 592 y 594-3 E.T. · Ley 2277 de 2022',
    summary:
      'Superar cualquiera de los 5 topes de la DIAN (4.500 UVT de patrimonio o 1.400 UVT en ingresos, tarjetas, compras o consignaciones) obliga a declarar renta, pero declarar NO significa automáticamente que debas pagar impuesto.',
    keyPoints: [
      'Basta con superar UNO solo de los 5 topes durante el año gravable para quedar obligado a presentar declaración.',
      'Recibir plata prestada, recaudar colectas o mover dinero entre bancos propios infla tus consignaciones y puede activarte el tope de 1.400 UVT.',
      'La sanción mínima por extemporaneidad en 2026 es de 10 UVT ($524.000 COP), más intereses moratorios si había saldo a pagar.',
    ],
    practicalTip:
      'Si tu renta líquida gravable queda por debajo de 1.090 UVT ($57.087.660 en 2026), la tarifa del Art. 241 E.T. es 0%, pero igual debes presentar la declaración a tiempo si superaste algún tope.',
    analystPrompt:
      'Con base en mis cuentas, patrimonio e ingresos registrados en Kaudal, evalúa si estoy cerca de declarar renta en Colombia y qué debo preparar.',
  },
  {
    id: 'factura-electronica-deducciones',
    category: 'tributario',
    categoryLabel: 'Tributario DIAN',
    title: 'Deducción del 1% por Factura Electrónica y Beneficios Ley 2277',
    legalReference: 'Art. 336 Estatuto Tributario (mod. Ley 2277 de 2022)',
    summary:
      'Aunque la Ley 2277 redujo el límite general de deducciones y rentas exentas a 1.340 UVT anuales, dejó por fuera de ese tope dos beneficios muy valiosos para personas naturales.',
    keyPoints: [
      '1% de compras con factura electrónica (hasta 240 UVT = $12.569.760 en 2026): exige pedir factura a tu nombre/cédula y pagar con tarjeta, PSE o transferencia (no efectivo).',
      'Dependientes económicos: 72 UVT anuales por cada dependiente (hasta 4 dependientes = 288 UVT), adicional al límite general de 1.340 UVT.',
      'También suman dentro del límite general: aportes a medicina prepagada (hasta 16 UVT/mes), intereses de crédito hipotecario (hasta 100 UVT/mes) y cuentas AFC / pensión voluntaria.',
    ],
    practicalTip:
      'Pide factura electrónica en mercado, restaurantes, tecnología y viajes cuando pagues con tarjeta o débito; la DIAN cruza esas facturas automáticamente en tu exógena.',
    analystPrompt:
      'Según mis gastos y categorías actuales, ¿qué deducciones legales de la Ley 2277 en Colombia puedo aprovechar para bajar mi impuesto de renta?',
  },
  {
    id: 'retencion-cajitas-cdts',
    category: 'inversiones',
    categoryLabel: 'Inversiones y Cripto',
    title: 'Retención en la Fuente en Cajitas Remuneradas (7%) y CDTs (4%)',
    legalReference: 'Decreto 1625 de 2016 · Art. 1.2.4.2.5 y 1.2.4.2.83',
    summary:
      'Los bancos y fintechs en Colombia aplican retención en la fuente directamente sobre los intereses que ganan tus ahorros y CDTs. Esa retención funciona como anticipo de tu impuesto de renta.',
    keyPoints: [
      'Cuentas de ahorro y cajitas remuneradas (Nu, Lulo, Pibank, Ualá, etc.): retención del 7% sobre los rendimientos abonados.',
      'CDTs (Certificados de Depósito a Término): retención preferencial del 4% sobre los intereses generados.',
      'En tu declaración de renta, solo tributa el componente real (intereses por encima de la inflación, llamado "componente inflacionario" que publica el Gobierno cada año), y la retención que te descontaron se resta de tu impuesto.',
    ],
    practicalTip:
      'Descarga cada marzo el certificado tributario de cada entidad (Nu, Bancolombia, Lulo, etc.): allí viene exacto el saldo a dic 31, los intereses ganados y la retención practicada.',
    analystPrompt:
      'Calcula cuánto me están reteniendo al año mis cajitas y cuentas remuneradas actuales y compara si me conviene un CDT en Colombia.',
  },
  {
    id: 'criptoactivos-dian',
    category: 'inversiones',
    categoryLabel: 'Inversiones y Cripto',
    title: 'Tributación de Criptoactivos y Activos en el Exterior (Formulario 160)',
    legalReference: 'Conceptos DIAN 20436 / 100208192 · Art. 607 E.T.',
    summary:
      'Para la DIAN las criptomonedas (BTC, ETH, USDT, altcoins en Binance o wallets) son activos intangibles susceptibles de valoración patrimonial, no divisas ni dinero legal.',
    keyPoints: [
      'Patrimonio: deben incluirse en tu declaración de renta por su costo fiscal (valor de adquisición en COP) si estás obligado a declarar.',
      'Impuesto a la ganancia: solo se genera renta gravada cuando vendes, haces swap (ej. BTC → USDT) o cambias a pesos con utilidad; si mantienes ("holdeas") sin vender, no realizas ingreso tributario.',
      'Activos en el exterior (Formulario 160): si al 1 de enero posees activos fuera de Colombia (exchanges extranjeros, cuentas en USD en el exterior o brokers de EE. UU.) que superen 2.000 UVT ($104.748.000 en 2026), debes presentar la Declaración Anual de Activos en el Exterior.',
    ],
    practicalTip:
      'Guarda siempre el historial CSV de compras y ventas de Binance (precio en USD y fecha) para demostrar tu costo fiscal y no tributar sobre el capital completo al monetizar por P2P.',
    analystPrompt:
      'Analiza mi portafolio cripto y en USD actual frente a las reglas de la DIAN en Colombia (patrimonio, costo fiscal y Formulario 160 de activos en el exterior).',
  },
  {
    id: 'fogafin-seguro-depositos',
    category: 'bancos',
    categoryLabel: 'Bancos y Consumidor',
    title: 'Seguro de Depósitos FOGAFÍN ($50.000.000 por entidad)',
    legalReference: 'Estatuto Orgánico del Sistema Financiero · Fogafín',
    summary:
      'Si una entidad financiera vigilada por la Superfinanciera e inscrita en Fogafín entra en liquidación, el seguro protege automáticamente tus depósitos hasta por $50.000.000 COP por titular en cada entidad.',
    keyPoints: [
      'Cubre cuentas de ahorro, cuentas corrientes, cajitas bancarias, depósitos de bajo monto (Nequi/DaviPlata) y CDTs en entidades inscritas (Nu, Bancolombia, Davivienda, Lulo, Pibank, etc.).',
      'El tope de $50.000.000 es por persona y por entidad: si tienes $40M en Cuenta Nu y $30M en Cajita Nu, ambos suman $70M dentro de la misma entidad.',
      'NO cubre fondos de inversión colectiva (FICs), acciones, ETFs ni criptoactivos en exchanges extranjeros como Binance.',
    ],
    practicalTip:
      'Si tu ahorro líquido supera $50 millones, diversificarlo entre dos entidades vigiladas distintas mantiene el 100% cubierto por Fogafín.',
    analystPrompt:
      'Revisa la distribución de mis ahorros por entidad en Kaudal y dime si supero el tope de $50 millones de Fogafín en algún banco.',
  },
  {
    id: 'habeas-data-usura',
    category: 'bancos',
    categoryLabel: 'Bancos y Consumidor',
    title: 'Habeas Data Financiero, Datacrédito y Tasa de Usura',
    legalReference: 'Ley 1266 de 2008 · Ley 2157 de 2021 · Superfinanciera',
    summary:
      'Como consumidor financiero en Colombia cuentas con protección legal frente a reportes negativos injustificados en centrales de riesgo y límites máximos a las tasas de interés de tarjetas y créditos.',
    keyPoints: [
      'Notificación previa obligatoria: ningún banco o comercio puede reportarte negativamente en Datacrédito o TransUnion sin avisarte con al menos 20 días calendario de anticipación.',
      'Permanencia del reporte negativo: tras pagar una mora, el reporte dura el doble del tiempo de la mora (máximo 4 años), y si la deuda era menor al 15% del SMMLV se exige doble comunicación previa.',
      'Tasa de usura: la Superfinanciera certifica mensualmente el tope máximo legal de interés efectivo anual (E.A.). Ninguna tarjeta de crédito puede cobrarte intereses por encima de ese techo.',
    ],
    practicalTip:
      'Revisa las tasas E.A. de compras, avances y mora de tus tarjetas en Kaudal; pagar a 1 cuota o negociar compra de cartera ahorra más que casi cualquier inversión.',
    analystPrompt:
      'Revisa las tasas de mis tarjetas de crédito actuales frente a las reglas de consumo financiero en Colombia y dime cuál priorizar.',
  },
  {
    id: 'pila-independientes-rst',
    category: 'laboral',
    categoryLabel: 'Laboral e Independientes',
    title: 'Seguridad Social PILA (Regla del 40%) y Régimen Simple (RST)',
    legalReference: 'Ley 1955 de 2019 · Ley 2277 de 2022 · Art. 903 E.T.',
    summary:
      'Quienes perciben ingresos como independientes, freelancers o por prestación de servicios deben cotizar mensualmente a salud y pensión mes vencido sobre el 40% de sus ingresos netos.',
    keyPoints: [
      'Base mínima de cotización (IBC): nunca puede ser inferior a 1 SMMLV ($1.750.905 en 2026), y el tope máximo es de 25 SMMLV.',
      'Tarifas estándar: 12,5% Salud + 16% Pensión + ARL (desde 0,522% en Riesgo I) + Fondo de Solidaridad Pensional (1% a 2% si tu IBC es >= 4 SMMLV).',
      'Los aportes obligatorios a salud y pensión son Ingresos No Constitutivos de Renta (INCRNGO): bajan directamente tu base gravable en la declaración de renta.',
    ],
    practicalTip:
      'Si facturas servicios como persona natural y tus ingresos brutos superan 3.500 UVT ($183.309.000 en 2026), pasas a ser Responsable de IVA y conviene evaluar si te sirve el Régimen Simple (RST).',
    analystPrompt:
      'Según mi promedio de ingresos actual en Kaudal, ayúdame a calcular cuánto debería reservar para PILA (seguridad social) y qué impacto tiene en mi declaración de renta.',
  },
];

export interface TaxDocumentChecklistItem {
  id: string;
  label: string;
  detail: string;
  appliesTo: string;
}

export const DIAN_CHECKLIST_ITEMS: TaxDocumentChecklistItem[] = [
  {
    id: 'rut-actualizado',
    label: 'RUT actualizado con correo y actividad económica',
    detail: 'Descargable gratis desde el portal Muisca de la DIAN.',
    appliesTo: 'Todos',
  },
  {
    id: 'exogena-dian',
    label: 'Reporte de Información Exógena DIAN',
    detail: 'Disponible en tu cuenta DIAN; cruza lo que bancos y pagadores reportaron de ti.',
    appliesTo: 'Todos',
  },
  {
    id: 'certificado-ingresos',
    label: 'Certificado de Ingresos y Retenciones (Formulario 220) o cuentas de cobro',
    detail: 'Entregado por tu empleador o clientes que te practicaron retención en la fuente.',
    appliesTo: 'Asalariados e independientes',
  },
  {
    id: 'certificados-bancarios',
    label: 'Certificados tributarios bancarios a diciembre 31',
    detail: 'Saldos, rendimientos financieros, retención (7% cajitas / 4% CDTs) y 4x1000 pagado.',
    appliesTo: 'Cuentas, cajitas y CDTs',
  },
  {
    id: 'soporte-cripto',
    label: 'Historial de compras, ventas y saldos cripto (Binance / wallets)',
    detail: 'Soporte del costo fiscal en COP al 31 de diciembre y ganancias realizadas.',
    appliesTo: 'Cripto y divisas',
  },
  {
    id: 'deducciones-soportes',
    label: 'Soportes de deducciones (PILA, medicina prepagada, intereses vivienda, dependientes)',
    detail: 'Incluye facturas electrónicas pagadas por medios bancarios para el beneficio del 1%.',
    appliesTo: 'Ahorro en impuestos',
  },
  {
    id: 'deudas-pasivos',
    label: 'Certificados de saldos de tarjetas de crédito y préstamos a diciembre 31',
    detail: 'Los pasivos respaldados en documento de fecha cierta reducen tu patrimonio líquido.',
    appliesTo: 'Deudas y tarjetas',
  },
];
