import {
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckSquare,
  Download,
  Info,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrivacy } from '../context/PrivacyContext';
import type { BinancePriceMap } from '../services/binanceService';
import type {
  Debt,
  FinancialAccount,
  SyncedTaxPreferences,
  TaxpayerProfileType,
  Transaction,
} from '../types/finance';
import {
  ARL_RISK_RATES,
  COLOMBIA_LEGAL_GUIDES,
  COLOMBIA_TAX_CONFIG,
  DIAN_CHECKLIST_ITEMS,
  calculateIndependentPila,
  computeUserColombiaTaxSnapshot,
  estimateDianFilingWindow,
  simulateColombiaRenta,
  type ArlRiskLevel,
  type LegalTopicCategory,
  type TaxYear,
  type ThresholdStatus,
} from '../utils/colombiaTax';
import { formatCOP, getCurrentMonthKey } from '../utils/format';

type LegalTaxTab = 'radar' | 'accounts_tax' | 'simulators' | 'guides';
type LegalCategoryFilter = 'all' | LegalTopicCategory;

interface StoredTaxPreferences {
  lastTwoDigits: string;
  taxpayerType: TaxpayerProfileType;
  exempt4x1000AccountId: string;
  checklistByYear: Record<string, string[]>;
}

const DEFAULT_TAX_PREFS: StoredTaxPreferences = {
  lastTwoDigits: '',
  taxpayerType: 'asalariado',
  exempt4x1000AccountId: '',
  checklistByYear: {},
};

const TAX_PREFS_STORAGE_PREFIX = 'caudal_colombia_tax_prefs_v1:';

function toSyncedTaxPrefs(prefs: StoredTaxPreferences): SyncedTaxPreferences {
  const checklistCompleted: string[] = [];
  const seen = new Set<string>();
  const years = Object.keys(prefs.checklistByYear).sort();
  for (const year of years) {
    const ids = prefs.checklistByYear[year];
    if (!Array.isArray(ids)) continue;
    for (const id of ids) {
      if (typeof id !== 'string' || !id.trim()) continue;
      const key = `${year}:${id.trim()}`.slice(0, 48);
      if (!seen.has(key)) {
        seen.add(key);
        checklistCompleted.push(key);
        if (checklistCompleted.length >= 40) break;
      }
    }
    if (checklistCompleted.length >= 40) break;
  }
  return {
    lastTwoDigits: prefs.lastTwoDigits.replace(/\D/g, '').slice(0, 2),
    taxpayerType: prefs.taxpayerType,
    exempt4x1000AccountId: prefs.exempt4x1000AccountId,
    checklistCompleted,
  };
}

function fromSyncedTaxPrefs(synced: SyncedTaxPreferences): StoredTaxPreferences {
  const checklistByYear: Record<string, string[]> = {};
  for (const entry of synced.checklistCompleted) {
    const sepIdx = entry.indexOf(':');
    if (sepIdx <= 0) continue;
    const year = entry.slice(0, sepIdx);
    const itemId = entry.slice(sepIdx + 1);
    if (!year || !itemId) continue;
    if (!checklistByYear[year]) checklistByYear[year] = [];
    if (!checklistByYear[year].includes(itemId)) {
      checklistByYear[year].push(itemId);
    }
  }
  return {
    lastTwoDigits: synced.lastTwoDigits.replace(/\D/g, '').slice(0, 2),
    taxpayerType: synced.taxpayerType,
    exempt4x1000AccountId: synced.exempt4x1000AccountId,
    checklistByYear,
  };
}

function isNonDefaultTaxPrefs(prefs: StoredTaxPreferences): boolean {
  return (
    prefs.lastTwoDigits.length > 0 ||
    prefs.taxpayerType !== 'asalariado' ||
    prefs.exempt4x1000AccountId.length > 0 ||
    Object.values(prefs.checklistByYear).some(
      (list) => Array.isArray(list) && list.length > 0,
    )
  );
}

function loadTaxPrefs(userId: string): StoredTaxPreferences {
  if (!userId || typeof window === 'undefined') return DEFAULT_TAX_PREFS;
  try {
    const raw = window.localStorage.getItem(`${TAX_PREFS_STORAGE_PREFIX}${userId}`);
    if (!raw) return DEFAULT_TAX_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredTaxPreferences>;
    return {
      lastTwoDigits:
        typeof parsed.lastTwoDigits === 'string'
          ? parsed.lastTwoDigits.replace(/\D/g, '').slice(0, 2)
          : '',
      taxpayerType:
        parsed.taxpayerType === 'independiente' ||
        parsed.taxpayerType === 'mixto' ||
        parsed.taxpayerType === 'pensionado'
          ? parsed.taxpayerType
          : 'asalariado',
      exempt4x1000AccountId:
        typeof parsed.exempt4x1000AccountId === 'string'
          ? parsed.exempt4x1000AccountId
          : '',
      checklistByYear:
        parsed.checklistByYear && typeof parsed.checklistByYear === 'object'
          ? parsed.checklistByYear
          : {},
    };
  } catch {
    return DEFAULT_TAX_PREFS;
  }
}

function saveTaxPrefs(userId: string, prefs: StoredTaxPreferences): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${TAX_PREFS_STORAGE_PREFIX}${userId}`,
      JSON.stringify(prefs),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function parseNumericInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? num : 0;
}

function formatInputDigits(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(
    Math.round(value),
  );
}

function getStatusMeta(status: ThresholdStatus): {
  label: string;
  textClass: string;
  barClass: string;
} {
  if (status === 'exceeded') {
    return {
      label: 'Supera tope (declara)',
      textClass: 'text-[#A63A3A]',
      barClass: 'bg-[#A63A3A]',
    };
  }
  if (status === 'approaching') {
    return {
      label: 'Cerca del tope',
      textClass: 'text-[#A67432]',
      barClass: 'bg-[#C48B3B]',
    };
  }
  return {
    label: 'Por debajo',
    textClass: 'text-[#1B4D3E]',
    barClass: 'bg-[#1B4D3E]',
  };
}

interface LegalTaxViewProps {
  userId: string;
  accounts: FinancialAccount[];
  debts: Debt[];
  transactions: Transaction[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  loading: boolean;
  profileReady?: boolean;
  cloudTaxPrefs?: SyncedTaxPreferences;
  onSaveTaxPrefs?: (next: SyncedTaxPreferences) => Promise<void> | void;
  onNavigateAccounts: () => void;
  onOpenExport: () => void;
  onAskAnalyst: (prompt: string) => void;
}

const SECTION_TABS: Array<{ id: LegalTaxTab; label: string }> = [
  { id: 'radar', label: 'Radar DIAN y renta' },
  { id: 'accounts_tax', label: '4x1000, retenciones y cripto' },
  { id: 'simulators', label: 'Simuladores fiscales' },
  { id: 'guides', label: 'Guía legal Colombia' },
];

const GUIDE_CATEGORIES: Array<{ id: LegalCategoryFilter; label: string }> = [
  { id: 'all', label: 'Todos los temas' },
  { id: 'tributario', label: 'Tributario DIAN' },
  { id: 'inversiones', label: 'Inversiones y Cripto' },
  { id: 'bancos', label: 'Bancos y Consumidor' },
  { id: 'laboral', label: 'Laboral y PILA' },
];

export function LegalTaxView({
  userId,
  accounts,
  debts,
  transactions,
  usdToCopRate,
  binancePrices,
  loading,
  profileReady = false,
  cloudTaxPrefs,
  onSaveTaxPrefs,
  onNavigateAccounts,
  onOpenExport,
  onAskAnalyst,
}: LegalTaxViewProps) {
  const { privacyMode } = usePrivacy();

  const [taxYear, setTaxYear] = useState<TaxYear>(2026);
  const [activeTab, setActiveTab] = useState<LegalTaxTab>('radar');
  const [prefs, setPrefs] = useState<StoredTaxPreferences>(() =>
    cloudTaxPrefs ? fromSyncedTaxPrefs(cloudTaxPrefs) : loadTaxPrefs(userId),
  );
  const lastCloudKeyRef = useRef<string>('');
  const migratedUidRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  // 4x1000 quick calculator state
  const [gmfSimAmount, setGmfSimAmount] = useState<string>('25.000.000');
  const [gmfAccountExempt, setGmfAccountExempt] = useState<boolean>(true);

  // Renta simulator state (Art. 241 E.T.)
  const [simGrossIncome, setSimGrossIncome] = useState<string>('96.000.000');
  const [simIncrngo, setSimIncrngo] = useState<string>('7.680.000');
  const [simGeneralDeductions, setSimGeneralDeductions] =
    useState<string>('22.000.000');
  const [simDependents, setSimDependents] = useState<number>(0);
  const [simElectronicSpend, setSimElectronicSpend] =
    useState<string>('18.000.000');
  const [simWithholdings, setSimWithholdings] = useState<string>('1.800.000');

  // PILA simulator state
  const [pilaMonthlyIncome, setPilaMonthlyIncome] = useState<string>('6.000.000');
  const [pilaArlLevel, setPilaArlLevel] = useState<ArlRiskLevel>(1);

  // UVT quick converter state
  const [uvtConvertInput, setUvtConvertInput] = useState<string>('350');
  const [uvtConvertMode, setUvtConvertMode] = useState<'uvt_to_cop' | 'cop_to_uvt'>(
    'uvt_to_cop',
  );

  // Legal guides filter state
  const [guideCategory, setGuideCategory] =
    useState<LegalCategoryFilter>('all');
  const [guideSearch, setGuideSearch] = useState('');

  // Clear pending sync timer on unmount
  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  // Hydrate from Firestore cloudTaxPrefs when available, or migrate existing local prefs once
  useEffect(() => {
    if (cloudTaxPrefs) {
      const nextKey = JSON.stringify(cloudTaxPrefs);
      if (nextKey !== lastCloudKeyRef.current) {
        lastCloudKeyRef.current = nextKey;
        const hydrated = fromSyncedTaxPrefs(cloudTaxPrefs);
        setPrefs(hydrated);
        saveTaxPrefs(userId, hydrated);
      }
      return;
    }

    const local = loadTaxPrefs(userId);
    setPrefs(local);

    if (
      profileReady &&
      onSaveTaxPrefs &&
      migratedUidRef.current !== userId &&
      isNonDefaultTaxPrefs(local)
    ) {
      migratedUidRef.current = userId;
      const synced = toSyncedTaxPrefs(local);
      lastCloudKeyRef.current = JSON.stringify(synced);
      void Promise.resolve(onSaveTaxPrefs(synced)).catch(() => {
        // Keep local cache even if offline
      });
    }
  }, [userId, cloudTaxPrefs, profileReady, onSaveTaxPrefs]);

  const updatePrefs = (updater: (prev: StoredTaxPreferences) => StoredTaxPreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      saveTaxPrefs(userId, next);
      if (onSaveTaxPrefs) {
        const synced = toSyncedTaxPrefs(next);
        lastCloudKeyRef.current = JSON.stringify(synced);
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
        }
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          void Promise.resolve(onSaveTaxPrefs(synced)).catch(() => {
            // Keep local cache silently if offline
          });
        }, 400);
      }
      return next;
    });
  };

  const currentMonthKey = getCurrentMonthKey();

  const snapshot = useMemo(
    () =>
      computeUserColombiaTaxSnapshot({
        taxYear,
        accounts,
        debts,
        transactions,
        usdToCopRate,
        binancePrices,
        currentMonthKey,
      }),
    [
      taxYear,
      accounts,
      debts,
      transactions,
      usdToCopRate,
      binancePrices,
      currentMonthKey,
    ],
  );

  const config = COLOMBIA_TAX_CONFIG[taxYear];

  const formatUserCOP = (amount: number) =>
    privacyMode ? '$ ••••••' : formatCOP(amount);

  const bankAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          (a.kind === 'savings' || a.kind === 'savings_box') &&
          a.currency === 'COP',
      ),
    [accounts],
  );

  const cryptoAccounts = useMemo(
    () => accounts.filter((a) => a.kind === 'crypto'),
    [accounts],
  );

  const dianWindow = useMemo(
    () => estimateDianFilingWindow(prefs.lastTwoDigits, taxYear),
    [prefs.lastTwoDigits, taxYear],
  );

  const yearChecklistKey = String(taxYear);
  const completedChecklistIds = prefs.checklistByYear[yearChecklistKey] ?? [];

  const toggleChecklistItem = (itemId: string) => {
    updatePrefs((prev) => {
      const current = prev.checklistByYear[yearChecklistKey] ?? [];
      const exists = current.includes(itemId);
      const nextIds = exists
        ? current.filter((id) => id !== itemId)
        : [...current, itemId];
      return {
        ...prev,
        checklistByYear: {
          ...prev.checklistByYear,
          [yearChecklistKey]: nextIds,
        },
      };
    });
  };

  // Live 4x1000 simulator computation
  const gmfSimulation = useMemo(() => {
    const amount = parseNumericInput(gmfSimAmount);
    const taxablePortion = gmfAccountExempt
      ? Math.max(0, amount - config.gmfMonthlyExemptCOP)
      : amount;
    const taxCOP = Math.round(taxablePortion * 0.004);
    return {
      amount,
      taxablePortion,
      taxCOP,
      exemptUsedCOP: gmfAccountExempt
        ? Math.min(amount, config.gmfMonthlyExemptCOP)
        : 0,
    };
  }, [gmfSimAmount, gmfAccountExempt, config.gmfMonthlyExemptCOP]);

  // Live Renta simulator computation
  const rentaSimResult = useMemo(
    () =>
      simulateColombiaRenta({
        taxYear,
        annualGrossIncomeCOP: parseNumericInput(simGrossIncome),
        nonTaxableIncrngoCOP: parseNumericInput(simIncrngo),
        deductionsAndExemptCOP: parseNumericInput(simGeneralDeductions),
        dependentsCount: simDependents,
        electronicInvoiceSpendCOP: parseNumericInput(simElectronicSpend),
        withholdingsPaidCOP: parseNumericInput(simWithholdings),
      }),
    [
      taxYear,
      simGrossIncome,
      simIncrngo,
      simGeneralDeductions,
      simDependents,
      simElectronicSpend,
      simWithholdings,
    ],
  );

  // Live PILA simulator computation
  const pilaResult = useMemo(
    () =>
      calculateIndependentPila({
        monthlyNetIncomeCOP: parseNumericInput(pilaMonthlyIncome),
        arlLevel: pilaArlLevel,
        taxYear,
      }),
    [pilaMonthlyIncome, pilaArlLevel, taxYear],
  );

  // UVT Converter computation
  const uvtConversion = useMemo(() => {
    const cleaned = uvtConvertInput.replace(/[^\d.,]/g, '').replace(',', '.');
    const numeric = Number(cleaned);
    const safeVal = Number.isFinite(numeric) && numeric >= 0 ? numeric : 0;
    if (uvtConvertMode === 'uvt_to_cop') {
      return {
        inputLabel: `${safeVal.toLocaleString('es-CO')} UVT`,
        outputLabel: formatCOP(Math.round(safeVal * config.uvt)),
      };
    }
    const copAmount = parseNumericInput(uvtConvertInput);
    const uvtVal = Math.round((copAmount / config.uvt) * 100) / 100;
    return {
      inputLabel: formatCOP(copAmount),
      outputLabel: `${uvtVal.toLocaleString('es-CO')} UVT`,
    };
  }, [uvtConvertInput, uvtConvertMode, config.uvt]);

  const filteredGuides = useMemo(() => {
    const q = guideSearch.trim().toLowerCase();
    return COLOMBIA_LEGAL_GUIDES.filter((g) => {
      if (guideCategory !== 'all' && g.category !== guideCategory) return false;
      if (q) {
        const hay =
          `${g.title} ${g.legalReference} ${g.summary} ${g.keyPoints.join(' ')} ${g.practicalTip}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [guideCategory, guideSearch]);

  const handleLoadUserDataIntoSimulators = () => {
    const estimatedAnnual =
      snapshot.annualIncomeCOP > 0
        ? snapshot.annualIncomeCOP
        : 72_000_000;
    const estMonthly = Math.round(estimatedAnnual / 12);
    setSimGrossIncome(formatInputDigits(estimatedAnnual));
    setSimIncrngo(formatInputDigits(Math.round(estimatedAnnual * 0.08)));
    setSimGeneralDeductions(
      formatInputDigits(Math.round(estimatedAnnual * 0.25)),
    );
    setSimElectronicSpend(
      formatInputDigits(
        snapshot.annualTotalPurchasesCOP > 0
          ? snapshot.annualTotalPurchasesCOP
          : Math.round(estimatedAnnual * 0.2),
      ),
    );
    setSimWithholdings(
      formatInputDigits(snapshot.totalEstimatedAnnualWithholdingCOP),
    );
    if (estMonthly > 0) {
      setPilaMonthlyIncome(formatInputDigits(estMonthly));
    }
  };

  const handleConsultFiscalAnalyst = () => {
    const summaryPrompt = `Actúa como asesor fiscal orientativo en Colombia (UVT ${taxYear}: ${formatCOP(config.uvt)}). Con base en mis cuentas, patrimonio bruto actual, rendimientos en cajitas/CDTs, criptoactivos y movimientos registrados en Kaudal, hazme un diagnóstico fiscal completo: 1) si estoy cerca o supero topes de declaración de renta, 2) cómo optimizar el 4x1000 y retenciones en mis cuentas actuales, 3) qué debo documentar de mis criptomonedas o activos en el exterior, y 4) qué pasos concretos debería seguir este año.`;
    onAskAnalyst(summaryPrompt);
  };

  const gmfMonthPct = Math.min(
    100,
    Math.round(
      (snapshot.currentMonthBankOutflowsCOP / config.gmfMonthlyExemptCOP) * 100,
    ),
  );
  const gmfMonthExceeded =
    snapshot.currentMonthBankOutflowsCOP > config.gmfMonthlyExemptCOP;

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-editorial text-3xl sm:text-[34px] font-medium tracking-tight text-[#1C1917] leading-tight">
            Fiscal y legal (Colombia)
          </h1>
          <p className="text-sm text-[#6B645C] max-w-2xl">
            Topes DIAN, 4x1000, retenciones en cajitas y CDTs, criptoactivos, PILA y derechos financieros conectados con tus cifras reales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Tax Year Segmented Toggle */}
          <div
            className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg"
            role="group"
            aria-label="Seleccionar año gravable"
          >
            {([2026, 2025] as TaxYear[]).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setTaxYear(yr)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  taxYear === yr
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Año {yr}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenExport}
            className="h-10 px-3.5 bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] text-[#1C1917] text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
            <span>Exportar para contador</span>
          </button>

          <button
            type="button"
            onClick={handleConsultFiscalAnalyst}
            className="h-10 px-4 bg-[#1B4D3E] hover:bg-[#143D31] text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Consultar al Analista</span>
          </button>
        </div>
      </header>

      {/* Top 4-Column Colombian Fiscal KPI Strip */}
      <section
        aria-label="Indicadores fiscales oficiales de Colombia"
        className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#F0ECE4]">
          <div className="px-4 py-3.5 sm:px-5">
            <p className="text-xs font-medium text-[#6B645C]">
              UVT oficial {taxYear}
            </p>
            <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-1">
              {formatCOP(config.uvt)}
            </p>
            <p className="text-[11px] text-[#8C847A] mt-0.5 truncate">
              {config.uvtResolution}
            </p>
          </div>

          <div className="px-4 py-3.5 sm:px-5">
            <p className="text-xs font-medium text-[#6B645C]">
              Patrimonio bruto actual
            </p>
            <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-1">
              {loading ? '—' : formatUserCOP(snapshot.grossWealthCOP)}
            </p>
            <p className="num-tabular text-[11px] text-[#8C847A] mt-0.5 truncate">
              Tope renta: {formatCOP(config.rentaGrossWealthCOP)} (4.500 UVT)
            </p>
          </div>

          <div className="px-4 py-3.5 sm:px-5">
            <p className="text-xs font-medium text-[#6B645C]">
              Exención 4x1000 mensual
            </p>
            <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-1">
              {formatCOP(config.gmfMonthlyExemptCOP)}
            </p>
            <p className="num-tabular text-[11px] text-[#8C847A] mt-0.5 truncate">
              350 UVT · SMMLV {taxYear}: {formatCOP(config.smmlv)}
            </p>
          </div>

          <div className="px-4 py-3.5 sm:px-5">
            <p className="text-xs font-medium text-[#6B645C]">
              Cripto y activos en USD
            </p>
            <p className="num-tabular text-lg sm:text-xl font-semibold text-[#1C1917] mt-1">
              {loading ? '—' : formatUserCOP(snapshot.foreignExposureCOP)}
            </p>
            <p className="num-tabular text-[11px] text-[#8C847A] mt-0.5 truncate">
              {privacyMode
                ? 'Tope Form. 160: 2.000 UVT'
                : `${snapshot.foreignExposureUvt.toLocaleString('es-CO')} UVT · Form. 160 > 2.000 UVT`}
            </p>
          </div>
        </div>
      </section>

      {/* Primary Workspace Sub-Navigation */}
      <div
        className="inline-flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-lg overflow-x-auto max-w-full"
        role="tablist"
        aria-label="Secciones fiscales y legales"
      >
        {SECTION_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: RADAR DIAN Y RENTA                                           */}
      {/* =================================================================== */}
      {activeTab === 'radar' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: 5 DIAN Thresholds Live Monitor */}
            <section className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#6B645C]">
                    <span className="font-medium text-[#1B4D3E]">
                      Radar automático DIAN
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Año gravable {taxYear}</span>
                  </div>
                  <h2 className="font-editorial text-2xl font-medium text-[#1C1917]">
                    {snapshot.mustFileRenta
                      ? 'Al menos un indicador supera el tope para declarar renta'
                      : snapshot.approachingRenta
                        ? 'Te acercas a los topes de declaración de renta'
                        : 'Tus cifras registradas están por debajo de los topes'}
                  </h2>
                  <p className="text-xs text-[#6B645C] leading-relaxed">
                    En Colombia basta con superar uno solo de estos 5 topes en el año gravable para estar obligado a declarar renta (declarar no siempre implica pagar impuesto).
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#F0ECE4] border-t border-[#F0ECE4]">
                {snapshot.thresholds.map((item) => {
                  const meta = getStatusMeta(item.status);
                  const visualPct = Math.min(100, item.pct);
                  return (
                    <div key={item.id} className="py-4 space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-[#1C1917]">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-[#8C847A]">
                            {item.legalBasis} · {item.sourceNote}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`text-xs font-medium ${meta.textClass}`}>
                            {meta.label} · {item.pct}%
                          </p>
                          <p className="num-tabular text-xs text-[#6B645C] mt-0.5">
                            <span className="font-medium text-[#1C1917]">
                              {formatUserCOP(item.currentCOP)}
                            </span>{' '}
                            / {formatCOP(item.limitCOP)}
                          </p>
                        </div>
                      </div>

                      <div className="h-2 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                          style={{ width: `${visualPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#8C847A] num-tabular">
                        <span>
                          {privacyMode
                            ? '••• UVT registradas'
                            : `${item.currentUvt.toLocaleString('es-CO')} UVT registradas`}
                        </span>
                        <span>
                          Tope legal: {item.limitUvt.toLocaleString('es-CO')} UVT
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#F0ECE4] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6B645C]">
                <span>
                  Sanción mínima por extemporaneidad ({taxYear}):{' '}
                  <strong className="num-tabular text-[#1C1917]">
                    {formatCOP(config.minPenaltyCOP)}
                  </strong>{' '}
                  (10 UVT)
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('simulators')}
                  className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Simular cuánto pagaría de renta</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* Right 5 cols: Personal Fiscal Profile & Filing Calendar */}
            <aside className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="font-editorial text-xl font-medium text-[#1C1917]">
                    Tu perfil fiscal en Colombia
                  </h3>
                  <p className="text-xs text-[#6B645C] mt-1">
                    Se guarda localmente en tu navegador para estimar tu ventana DIAN y recordar tu cuenta exenta del 4x1000.
                  </p>
                </div>

                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#1C1917]">
                        Últimos 2 dígitos cédula / NIT
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={prefs.lastTwoDigits}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/\D/g, '').slice(0, 2);
                          updatePrefs((prev) => ({ ...prev, lastTwoDigits: clean }));
                        }}
                        placeholder="Ej. 48"
                        className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#1C1917]">
                        Perfil de ingresos
                      </span>
                      <select
                        value={prefs.taxpayerType}
                        onChange={(e) =>
                          updatePrefs((prev) => ({
                            ...prev,
                            taxpayerType: e.target.value as TaxpayerProfileType,
                          }))
                        }
                        className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] outline-none"
                      >
                        <option value="asalariado">Asalariado</option>
                        <option value="independiente">Independiente / Servicios</option>
                        <option value="mixto">Mixto (salario + extra)</option>
                        <option value="pensionado">Pensionado</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#1C1917]">
                      Cuenta principal exenta del 4x1000
                    </span>
                    <select
                      value={prefs.exempt4x1000AccountId}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          exempt4x1000AccountId: e.target.value,
                        }))
                      }
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] outline-none"
                    >
                      <option value="">Sin seleccionar todavía</option>
                      {bankAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.institution})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="pt-3 border-t border-[#F0ECE4] space-y-1">
                    <p className="text-[11px] font-medium text-[#8C847A]">
                      Ventana estimada de declaración ({config.filingCalendarLabel})
                    </p>
                    <p className="text-sm font-semibold text-[#1B4D3E]">
                      {dianWindow.label}
                    </p>
                    <p className="text-xs text-[#6B645C] leading-relaxed">
                      {dianWindow.detail}
                    </p>
                  </div>
                </div>
              </div>

              {/* Additional Key Thresholds */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-3">
                <h3 className="font-editorial text-lg font-medium text-[#1C1917]">
                  Otros umbrales legales {taxYear}
                </h3>
                <dl className="divide-y divide-[#F0ECE4] text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[#6B645C]">Responsable de IVA (3.500 UVT)</dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(config.ivaThresholdCOP)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[#6B645C]">Activos en el exterior — Form. 160 (2.000 UVT)</dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(config.foreignAssetsForm160COP)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[#6B645C]">Impuesto al patrimonio (72.000 UVT)</dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(config.wealthTaxNetCOP)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[#6B645C]">Seguro depósitos FOGAFÍN (por entidad)</dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(config.fogafinLimitCOP)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[#6B645C]">SMMLV + Auxilio transporte {taxYear}</dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(config.smmlv + config.transportAid)}
                    </dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>

          {/* Interactive DIAN Document Checklist */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-editorial text-xl font-medium text-[#1C1917]">
                  Lista de documentos para tu declaración de renta {taxYear}
                </h3>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Marca los soportes que ya reuniste para llegar sin afanes a tu fecha límite DIAN.
                </p>
              </div>
              <span className="num-tabular text-xs font-medium text-[#1B4D3E] whitespace-nowrap">
                {completedChecklistIds.length} de {DIAN_CHECKLIST_ITEMS.length} listos
              </span>
            </div>

            <div className="divide-y divide-[#F0ECE4] border-t border-[#F0ECE4]">
              {DIAN_CHECKLIST_ITEMS.map((item) => {
                const checked = completedChecklistIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleChecklistItem(item.id)}
                    className="w-full py-3.5 flex items-start gap-3 text-left hover:bg-[#FAF8F5]/70 transition-colors cursor-pointer"
                  >
                    {checked ? (
                      <CheckSquare
                        className="w-4 h-4 text-[#1B4D3E] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <Square
                        className="w-4 h-4 text-[#8C847A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span
                          className={`font-medium ${
                            checked
                              ? 'line-through text-[#8C847A]'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {item.label}
                        </span>
                        <span className="text-[#8C847A]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#8C847A]">{item.appliesTo}</span>
                      </div>
                      <p className="text-xs text-[#6B645C] mt-0.5">
                        {item.detail}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: 4X1000, RETENCIONES Y CRIPTO                                 */}
      {/* =================================================================== */}
      {activeTab === 'accounts_tax' && (
        <div className="space-y-6">
          {/* 4x1000 Monitor + Quick Calculator */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#1B4D3E]">
                  Gravamen a los Movimientos Financieros (GMF)
                </p>
                <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mt-1">
                  Control mensual del 4x1000
                </h2>
                <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                  Tope exento mensual de 350 UVT ({formatCOP(config.gmfMonthlyExemptCOP)} en {taxYear}). Los depósitos de bajo monto (Nequi/DaviPlata) conservan además su exención de 65 UVT ({formatCOP(config.lowAmountDepositExemptCOP)}).
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#F0ECE4]">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-[#6B645C]">
                    Salidas bancarias registradas este mes
                  </span>
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {formatUserCOP(snapshot.currentMonthBankOutflowsCOP)}
                  </span>
                </div>
                <div className="h-2 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      gmfMonthExceeded ? 'bg-[#A63A3A]' : 'bg-[#1B4D3E]'
                    }`}
                    style={{ width: `${gmfMonthPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#8C847A] num-tabular">
                  <span>{gmfMonthPct}% del tope de 350 UVT</span>
                  <span>
                    {gmfMonthExceeded
                      ? `Excedente estimado: ${formatUserCOP(snapshot.currentMonthBankOutflowsCOP - config.gmfMonthlyExemptCOP)}`
                      : `Cupo libre estimado: ${formatUserCOP(Math.max(0, config.gmfMonthlyExemptCOP - snapshot.currentMonthBankOutflowsCOP))}`}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F0ECE4] space-y-3">
                <p className="text-xs font-medium text-[#1C1917]">
                  Calculadora rápida de 4x1000 por movimiento
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#6B645C]">
                      Monto total a mover en el mes (COP)
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={gmfSimAmount}
                      onChange={(e) =>
                        setGmfSimAmount(
                          formatInputDigits(parseNumericInput(e.target.value)),
                        )
                      }
                      placeholder="Ej. 25.000.000"
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                    />
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => setGmfAccountExempt((v) => !v)}
                      aria-pressed={gmfAccountExempt}
                      className={`w-full h-10 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        gmfAccountExempt
                          ? 'bg-[#1B4D3E] border-[#1B4D3E] text-white'
                          : 'bg-white border-[#E5DFD5] text-[#1C1917] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      {gmfAccountExempt
                        ? 'Cuenta marcada exenta (350 UVT)'
                        : 'Cuenta sin exención (cobra 0,4%)'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#F0ECE4] text-xs">
                  <div>
                    <p className="text-[#6B645C]">Base gravada GMF</p>
                    <p className="num-tabular text-base font-semibold text-[#1C1917] mt-0.5">
                      {formatCOP(gmfSimulation.taxablePortion)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B645C]">4x1000 estimado a pagar</p>
                    <p className="num-tabular text-base font-semibold text-[#A63A3A] mt-0.5">
                      {formatCOP(gmfSimulation.taxCOP)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* FOGAFIN Deposit Insurance Check */}
            <div className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#1B4D3E]">
                    Protección legal de depósitos
                  </p>
                  <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mt-1">
                    Cobertura FOGAFÍN por entidad
                  </h2>
                  <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                    El seguro de depósitos cubre hasta{' '}
                    <strong className="text-[#1C1917]">$50.000.000 COP</strong>{' '}
                    por titular en cada banco o compañía de financiamiento vigilada.
                  </p>
                </div>
                <ShieldCheck
                  className="w-5 h-5 text-[#1B4D3E] shrink-0 mt-1"
                  aria-hidden="true"
                />
              </div>

              {snapshot.fogafinExposure.length === 0 ? (
                <div className="py-6 text-center space-y-2 border-t border-[#F0ECE4]">
                  <p className="text-xs text-[#6B645C]">
                    Aún no tienes cuentas de ahorro o cajitas en COP registradas para evaluar cobertura FOGAFÍN.
                  </p>
                  <button
                    type="button"
                    onClick={onNavigateAccounts}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                  >
                    Ir a Cuentas
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#F0ECE4] border-t border-[#F0ECE4]">
                  {snapshot.fogafinExposure.map((row) => {
                    const pct = Math.min(
                      100,
                      Math.round(
                        (row.totalDepositedCOP / config.fogafinLimitCOP) * 100,
                      ),
                    );
                    const over = row.excessUninsuredCOP > 0;
                    return (
                      <div key={row.institution} className="py-3 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[#1C1917]">
                            {row.institution}
                          </span>
                          <span className="num-tabular text-[#1C1917] font-medium">
                            {formatUserCOP(row.totalDepositedCOP)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#F3EFE8] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              over ? 'bg-[#C48B3B]' : 'bg-[#1B4D3E]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#8C847A]">
                          <span>
                            {over
                              ? `Excede tope en ${formatUserCOP(row.excessUninsuredCOP)}`
                              : '100% dentro del tope FOGAFÍN'}
                          </span>
                          <span className="num-tabular">{pct}% de $50M</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Retención en la fuente en Cajitas y CDTs */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#1B4D3E]">
                  Rendimientos financieros · Decreto 1625 de 2016
                </p>
                <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mt-1">
                  Retención en la fuente en tus cajitas y CDTs
                </h2>
                <p className="text-xs text-[#6B645C] mt-1">
                  Las cuentas de ahorro y cajitas (Nu, Lulo, Pibank) retienen el 7% sobre intereses; los CDTs retienen el 4%. Esa retención se cruza como anticipo en tu declaración de renta.
                </p>
              </div>
              {snapshot.yieldWithholdings.length > 0 && (
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-[11px] text-[#8C847A]">
                    Retención anual estimada total
                  </p>
                  <p className="num-tabular text-lg font-semibold text-[#1C1917]">
                    {formatUserCOP(snapshot.totalEstimatedAnnualWithholdingCOP)}
                  </p>
                </div>
              )}
            </div>

            {snapshot.yieldWithholdings.length === 0 ? (
              <div className="py-8 text-center border-t border-[#F0ECE4] space-y-2">
                <p className="text-sm text-[#6B645C]">
                  No tienes cuentas con tasa E.A. configurada todavía. Agrega la tasa % E.A. en tus cajitas o CDTs para proyectar rendimientos y retención.
                </p>
                <button
                  type="button"
                  onClick={onNavigateAccounts}
                  className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                >
                  Configurar tasas en Cuentas
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border-t border-[#F0ECE4]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#F0ECE4] text-[11px] font-medium text-[#8C847A]">
                      <th className="py-3 pr-4">Producto</th>
                      <th className="py-3 px-3">Tarifa retención</th>
                      <th className="py-3 px-3 text-right">Saldo actual</th>
                      <th className="py-3 px-3 text-right">Tasa E.A.</th>
                      <th className="py-3 px-3 text-right">Bruto anual est.</th>
                      <th className="py-3 px-3 text-right">Retención est.</th>
                      <th className="py-3 pl-3 text-right">Neto anual est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0ECE4] text-xs">
                    {snapshot.yieldWithholdings.map((row) => (
                      <tr key={row.accountId} className="hover:bg-[#FAF8F5]/60">
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#1C1917]">
                            {row.accountName}
                          </p>
                          <p className="text-[11px] text-[#8C847A]">
                            {row.institution}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-[#6B645C] whitespace-nowrap">
                          {row.productTaxType}
                        </td>
                        <td className="py-3 px-3 text-right num-tabular text-[#1C1917]">
                          {formatUserCOP(row.balanceCOP)}
                        </td>
                        <td className="py-3 px-3 text-right num-tabular font-medium text-[#1B4D3E]">
                          {row.annualRatePct}%
                        </td>
                        <td className="py-3 px-3 text-right num-tabular text-[#1C1917]">
                          {formatUserCOP(row.estimatedAnnualGrossCOP)}
                        </td>
                        <td className="py-3 px-3 text-right num-tabular text-[#A63A3A]">
                          -{formatUserCOP(row.estimatedAnnualWithholdingCOP)}
                        </td>
                        <td className="py-3 pl-3 text-right num-tabular font-semibold text-[#1B4D3E]">
                          {formatUserCOP(row.estimatedAnnualNetCOP)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Crypto & Foreign Assets DIAN Section */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#1B4D3E]">
                  Conceptos DIAN 20436 y 100208192 · Art. 607 E.T.
                </p>
                <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mt-1">
                  Criptoactivos y activos en el exterior
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  onAskAnalyst(
                    'Explícame paso a paso cómo debo documentar y declarar ante la DIAN mis posiciones cripto y en dólares actuales para evitar problemas por costo fiscal o consignaciones P2P.',
                  )
                }
                className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Revisar mis cripto con el Analista</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-[#F0ECE4]">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#6B645C]">
                  Valoración cripto actual ({cryptoAccounts.length}{' '}
                  {cryptoAccounts.length === 1 ? 'posición' : 'posiciones'})
                </p>
                <p className="num-tabular text-xl font-semibold text-[#1C1917]">
                  {formatUserCOP(snapshot.cryptoTotalCOP)}
                </p>
                <p className="num-tabular text-[11px] text-[#8C847A]">
                  {privacyMode
                    ? 'Se declara como activo intangible'
                    : `${snapshot.cryptoTotalUvt.toLocaleString('es-CO')} UVT · Activo intangible DIAN`}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-[#6B645C]">
                  Formulario 160 (Activos en el exterior)
                </p>
                <p className="text-sm font-semibold text-[#1C1917] mt-1">
                  {snapshot.foreignExposureCOP > config.foreignAssetsForm160COP
                    ? 'Supera 2.000 UVT — Revisar obligación'
                    : 'Debajo de 2.000 UVT'}
                </p>
                <p className="text-[11px] text-[#6B645C] leading-relaxed">
                  Aplica si al 1 de enero posees activos en exchanges o cuentas fuera de Colombia mayores a{' '}
                  <span className="num-tabular">
                    {formatCOP(config.foreignAssetsForm160COP)}
                  </span>
                  .
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-[#6B645C]">
                  Regla clave de P2P y ganancia
                </p>
                <p className="text-xs text-[#1C1917] leading-relaxed mt-1">
                  Solo tributas sobre la utilidad real (precio venta menos costo fiscal de compra), pero el dinero que recibas por P2P a tu banco suma al tope de 1.400 UVT de consignaciones.
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: SIMULADORES FISCALES (RENTA ART. 241, PILA 40%, UVT)         */}
      {/* =================================================================== */}
      {activeTab === 'simulators' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-xl px-5 py-3.5">
            <p className="text-xs text-[#6B645C]">
              Cálculos orientativos con tabla oficial del{' '}
              <strong className="text-[#1C1917]">Art. 241 E.T.</strong>, límites{' '}
              <strong className="text-[#1C1917]">Ley 2277 de 2022</strong> y{' '}
              <strong className="text-[#1C1917]">UVT {taxYear}</strong> (
              <span className="num-tabular">{formatCOP(config.uvt)}</span>).
            </p>
            <button
              type="button"
              onClick={handleLoadUserDataIntoSimulators}
              className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Precargar con mis datos de Kaudal</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Simulator 1: Impuesto de Renta Personas Naturales */}
            <section className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-5">
              <div>
                <p className="text-xs font-medium text-[#1B4D3E]">
                  Art. 241 E.T. · Ley 2277 de 2022
                </p>
                <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mt-1">
                  Simulador de Impuesto de Renta {taxYear}
                </h2>
                <p className="text-xs text-[#6B645C] mt-1">
                  Estima tu base gravable en UVT aplicando el tope general (40% o 1.340 UVT) más los beneficios adicionales de dependientes y 1% de factura electrónica.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Ingresos brutos anuales (COP)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={simGrossIncome}
                    onChange={(e) =>
                      setSimGrossIncome(
                        formatInputDigits(parseNumericInput(e.target.value)),
                      )
                    }
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Salud + Pensión obligatoria anual (INCRNGO)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={simIncrngo}
                    onChange={(e) =>
                      setSimIncrngo(
                        formatInputDigits(parseNumericInput(e.target.value)),
                      )
                    }
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Deducciones y rentas exentas (25%, prepagada, AFC)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={simGeneralDeductions}
                    onChange={(e) =>
                      setSimGeneralDeductions(
                        formatInputDigits(parseNumericInput(e.target.value)),
                      )
                    }
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Dependientes económicos (72 UVT c/u, máx. 4)
                  </span>
                  <select
                    value={simDependents}
                    onChange={(e) => setSimDependents(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  >
                    <option value={0}>0 dependientes</option>
                    <option value={1}>1 dependiente ({formatCOP(72 * config.uvt)})</option>
                    <option value={2}>2 dependientes ({formatCOP(144 * config.uvt)})</option>
                    <option value={3}>3 dependientes ({formatCOP(216 * config.uvt)})</option>
                    <option value={4}>4 dependientes ({formatCOP(288 * config.uvt)})</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Compras anuales con factura electrónica (1%)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={simElectronicSpend}
                    onChange={(e) =>
                      setSimElectronicSpend(
                        formatInputDigits(parseNumericInput(e.target.value)),
                      )
                    }
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Retenciones ya practicadas en el año (COP)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={simWithholdings}
                    onChange={(e) =>
                      setSimWithholdings(
                        formatInputDigits(parseNumericInput(e.target.value)),
                      )
                    }
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </label>
              </div>

              {/* Renta Result Breakdown */}
              <div className="pt-4 border-t border-[#F0ECE4] space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-[11px] text-[#8C847A]">Base gravable</p>
                    <p className="num-tabular text-base font-semibold text-[#1C1917] mt-0.5">
                      {formatCOP(rentaSimResult.taxableBaseCOP)}
                    </p>
                    <p className="num-tabular text-[11px] text-[#6B645C]">
                      {rentaSimResult.taxableBaseUvt.toLocaleString('es-CO')} UVT · Tramo{' '}
                      {rentaSimResult.marginalRatePct}%
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] text-[#8C847A]">Impuesto estimado</p>
                    <p className="num-tabular text-base font-semibold text-[#1C1917] mt-0.5">
                      {formatCOP(rentaSimResult.estimatedTaxCOP)}
                    </p>
                    <p className="num-tabular text-[11px] text-[#6B645C]">
                      Tasa efectiva: {rentaSimResult.effectiveRatePct}%
                    </p>
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-[11px] text-[#8C847A]">
                      {rentaSimResult.estimatedBalanceToPayCOP >= 0
                        ? 'Saldo estimado a pagar'
                        : 'Saldo estimado a favor'}
                    </p>
                    <p
                      className={`num-tabular text-base font-semibold mt-0.5 ${
                        rentaSimResult.estimatedBalanceToPayCOP > 0
                          ? 'text-[#A63A3A]'
                          : 'text-[#1B4D3E]'
                      }`}
                    >
                      {formatCOP(Math.abs(rentaSimResult.estimatedBalanceToPayCOP))}
                    </p>
                    <p className="text-[11px] text-[#6B645C]">
                      Después de retenciones
                    </p>
                  </div>
                </div>

                <div className="text-[11px] text-[#6B645C] flex flex-wrap gap-x-4 gap-y-1 pt-2 border-t border-[#F0ECE4] num-tabular">
                  <span>
                    Deducción general aplicada:{' '}
                    {formatCOP(rentaSimResult.cappedGeneralDeductionsCOP)} (tope{' '}
                    {formatCOP(rentaSimResult.generalCapCOP)})
                  </span>
                  <span>
                    Beneficio 1% factura electrónica:{' '}
                    {formatCOP(rentaSimResult.electronicInvoiceDeductionCOP)}
                  </span>
                </div>
              </div>
            </section>

            {/* Right 5 cols: PILA Independientes + UVT Converter */}
            <div className="lg:col-span-5 space-y-6">
              {/* PILA Independientes Calculator */}
              <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#1B4D3E]">
                    Seguridad social independientes · Regla 40%
                  </p>
                  <h2 className="font-editorial text-xl font-medium text-[#1C1917] mt-1">
                    Calculadora PILA {taxYear}
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C1917]">
                      Ingreso mensual neto (COP)
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pilaMonthlyIncome}
                      onChange={(e) =>
                        setPilaMonthlyIncome(
                          formatInputDigits(parseNumericInput(e.target.value)),
                        )
                      }
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C1917]">
                      Nivel de riesgo ARL
                    </span>
                    <select
                      value={pilaArlLevel}
                      onChange={(e) =>
                        setPilaArlLevel(Number(e.target.value) as ArlRiskLevel)
                      }
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] outline-none"
                    >
                      {([1, 2, 3, 4, 5] as ArlRiskLevel[]).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {ARL_RISK_RATES[lvl].label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <dl className="divide-y divide-[#F0ECE4] border-t border-[#F0ECE4] text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-[#6B645C]">
                      IBC base (40%{pilaResult.isMinimumFloor ? ', mínimo 1 SMMLV' : ''})
                    </dt>
                    <dd className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(pilaResult.ibcCOP)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-[#6B645C]">Salud (12,5%)</dt>
                    <dd className="num-tabular text-[#1C1917]">
                      {formatCOP(pilaResult.healthCOP)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-[#6B645C]">Pensión (16%)</dt>
                    <dd className="num-tabular text-[#1C1917]">
                      {formatCOP(pilaResult.pensionCOP)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-[#6B645C]">
                      ARL ({ARL_RISK_RATES[pilaArlLevel].ratePct}%)
                    </dt>
                    <dd className="num-tabular text-[#1C1917]">
                      {formatCOP(pilaResult.arlCOP)}
                    </dd>
                  </div>
                  {pilaResult.solidarityFundCOP > 0 && (
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-[#6B645C]">
                        Fondo de Solidaridad Pensional ({pilaResult.solidarityRatePct}%)
                      </dt>
                      <dd className="num-tabular text-[#1C1917]">
                        {formatCOP(pilaResult.solidarityFundCOP)}
                      </dd>
                    </div>
                  )}
                  <div className="pt-3 flex items-baseline justify-between gap-2">
                    <dt className="font-semibold text-[#1C1917]">
                      Total mensual PILA
                    </dt>
                    <dd className="text-right">
                      <span className="num-tabular text-lg font-semibold text-[#1B4D3E]">
                        {formatCOP(pilaResult.totalMonthlyPilaCOP)}
                      </span>
                      <span className="block text-[11px] text-[#8C847A] num-tabular">
                        {pilaResult.pctOfGrossIncome}% de tu ingreso mensual
                      </span>
                    </dd>
                  </div>
                </dl>
              </section>

              {/* UVT <-> COP Quick Converter */}
              <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-editorial text-lg font-medium text-[#1C1917]">
                    Conversor UVT ↔ COP ({taxYear})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setUvtConvertMode((m) =>
                        m === 'uvt_to_cop' ? 'cop_to_uvt' : 'uvt_to_cop',
                      );
                      setUvtConvertInput(
                        uvtConvertMode === 'uvt_to_cop' ? '10.000.000' : '350',
                      );
                    }}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Invertir sentido
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={uvtConvertInput}
                    onChange={(e) => setUvtConvertInput(e.target.value)}
                    aria-label={
                      uvtConvertMode === 'uvt_to_cop'
                        ? 'Cantidad de UVT'
                        : 'Valor en pesos COP'
                    }
                    className="flex-1 h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-[#8C847A]">
                      {uvtConvertMode === 'uvt_to_cop' ? 'Equivale en COP' : 'Equivale en UVT'}
                    </p>
                    <p className="num-tabular text-base font-semibold text-[#1B4D3E]">
                      {uvtConversion.outputLabel}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: GUÍA LEGAL Y NORMATIVA COLOMBIA                              */}
      {/* =================================================================== */}
      {activeTab === 'guides' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-lg overflow-x-auto max-w-full">
              {GUIDE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setGuideCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    guideCategory === cat.id
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative flex items-center md:w-72">
              <Search
                className="w-3.5 h-3.5 text-[#8C847A] absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={guideSearch}
                onChange={(e) => setGuideSearch(e.target.value)}
                placeholder="Buscar 4x1000, Fogafín, Habeas Data..."
                aria-label="Buscar normativa legal y fiscal en Colombia"
                className="w-full h-9 pl-8 pr-8 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] placeholder:text-[#8C847A] outline-none"
              />
              {guideSearch && (
                <button
                  type="button"
                  onClick={() => setGuideSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 h-5 w-5 inline-flex items-center justify-center rounded text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredGuides.length === 0 ? (
            <div className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-10 text-center space-y-2">
              <p className="text-sm text-[#6B645C]">
                No encontramos guías con ese término.
              </p>
              <button
                type="button"
                onClick={() => {
                  setGuideCategory('all');
                  setGuideSearch('');
                }}
                className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
              >
                Ver toda la guía legal Colombia
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredGuides.map((guide) => (
                <article
                  key={guide.id}
                  className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#D5CCBF] transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6B645C]">
                      <span className="font-medium text-[#1B4D3E]">
                        {guide.categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{guide.legalReference}</span>
                    </div>

                    <h3 className="font-editorial text-xl font-medium text-[#1C1917] leading-snug">
                      {guide.title}
                    </h3>

                    <p className="text-sm text-[#6B645C] leading-relaxed">
                      {guide.summary}
                    </p>

                    <ul className="space-y-1.5 pt-1">
                      {guide.keyPoints.map((pt, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-[#1C1917] leading-relaxed flex items-start gap-2"
                        >
                          <Check
                            className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-[#F0ECE4]">
                    <p className="text-xs text-[#6B645C] leading-relaxed">
                      <span className="font-medium text-[#1C1917]">
                        En la práctica:{' '}
                      </span>
                      {guide.practicalTip}
                    </p>

                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8C847A]">
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Normativa Colombia</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onAskAnalyst(guide.analystPrompt)}
                        className="h-8 px-2.5 rounded-md text-xs font-medium text-[#1B4D3E] hover:bg-[#1B4D3E]/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Preguntar al Analista</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quiet Legal Disclaimer Footer */}
      <footer className="bg-white border border-[#E5DFD5] rounded-xl px-5 py-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#8C847A] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs text-[#6B645C] leading-relaxed">
          <strong className="font-medium text-[#1C1917]">
            Información legal y tributaria orientativa (Colombia):
          </strong>{' '}
          Los valores de UVT ({taxYear}:{' '}
          <span className="num-tabular">{formatCOP(config.uvt)}</span>), SMMLV (
          <span className="num-tabular">{formatCOP(config.smmlv)}</span>) y reglas de la DIAN/Superfinanciera se calculan con fines educativos y de planeación personal. Antes de presentar tu declaración oficial ante la DIAN o tomar decisiones jurídicas, valida tu información exógena y consulta con un contador público o abogado tributarista.
        </p>
      </footer>
    </div>
  );
}
