import {
  ArrowRight,
  ArrowUpDown,
  Check,
  GripVertical,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  CRYPTO_PRESET_MAP,
  FEATURED_CRYPTO_SYMBOLS,
  type BinancePriceMap,
  type BinanceUsdtCopQuote,
} from '../services/binanceService';
import {
  ACCOUNT_KIND_MAP,
  CONSOLIDATION_GROUP_LABELS,
  SCHEMA_LIMITS,
  getColorLabel,
  type AccountBrandKey,
  type AccountKind,
  type BalanceUpdateLog,
  type Debt,
  type FinancialAccount,
  type Transaction,
} from '../types/finance';
import {
  computePortfolioConsolidation,
  findUnsyncedLiveCryptoVariations,
  formatCOP,
  formatCOPDigits,
  formatCryptoQuantity,
  formatCryptoUnitPriceUSD,
  formatCurrencyAmount,
  formatPercentChange24h,
  formatUSD,
  isLiabilityKind,
  isLiveCryptoAccount,
  parseCOPInput,
  resolveAccountConsolidationGroup,
  resolveAccountLiveValuation,
  toCOP,
} from '../utils/format';
import {
  calculateEstimatedDailyInterest,
  calculateEstimatedMonthlyInterest,
  isAutoInterestAccount,
} from '../utils/interestAccrual';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import { AccountAppearanceModal } from './AccountAppearanceModal';
import { BalanceUpdateHistoryCard } from './BalanceUpdateHistoryCard';
import { EntityLogoBadge, isLightHexColor } from './EntityLogoBadge';
import { PeriodNavigator } from './PeriodNavigator';
import {
  InteractiveDonutChart,
  type CircularChartVariant,
} from './charts/InteractiveDonutChart';
import { ProportionalBarChart } from './charts/ProportionalBarChart';

type AccountFilterTab =
  | 'all'
  | 'savings'
  | 'liquidity'
  | 'investment'
  | 'crypto'
  | 'credit_card'
  | 'loan';
type AccountSortMode =
  | 'default'
  | 'balance_desc'
  | 'balance_asc'
  | 'yield_desc'
  | 'name_asc';

interface AccountsViewProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  accounts: FinancialAccount[];
  transactions: Transaction[];
  debts: Debt[];
  balanceUpdates: BalanceUpdateLog[];
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  binancePrices: BinancePriceMap;
  pricesLoading: boolean;
  pricesUpdatedAt: number | null;
  onRefreshPrices: () => Promise<void>;
  loading: boolean;
  onOpenNewAccount: (
    defaultKind?: AccountKind,
    defaultCryptoSymbol?: string,
  ) => void;
  onEditAccount: (account: FinancialAccount) => void;
  onAdjustBalance: (account: FinancialAccount) => void;
  onUpdateAppearance: (
    account: FinancialAccount,
    brandKey: AccountBrandKey,
    colorHex: string,
  ) => Promise<void>;
  onReorderAccounts: (orderedIds: string[]) => Promise<void>;
  onRequestDeleteAccount: (account: FinancialAccount) => void;
  onDeleteBalanceUpdate: (item: BalanceUpdateLog) => Promise<void>;
  onInspectBalanceMovements?: () => void;
  onUpdateUsdRate: (nextRate: number) => Promise<void>;
  onNavigateDebts: () => void;
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return 'Sin sincronizar';
  return new Date(ts).toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function mergeSubsetOrder(
  allIds: string[],
  subsetOriginalIds: string[],
  subsetReorderedIds: string[],
): string[] {
  const subsetSet = new Set(subsetOriginalIds);
  let cursor = 0;
  return allIds.map((id) => {
    if (subsetSet.has(id) && cursor < subsetReorderedIds.length) {
      const replacement = subsetReorderedIds[cursor];
      cursor += 1;
      return replacement;
    }
    return id;
  });
}

interface DraggableAccountRowProps {
  accountId: string;
  accountName: string;
  canDrag: boolean;
  onDragEnd: () => void;
  className: string;
  children: (dragHandle: ReactNode) => ReactNode;
}

function DraggableAccountRow({
  accountId,
  accountName,
  canDrag,
  onDragEnd,
  className,
  children,
}: DraggableAccountRowProps) {
  const dragControls = useDragControls();
  const [dragging, setDragging] = useState(false);

  if (!canDrag) {
    return <div className={className}>{children(null)}</div>;
  }

  const handleRowPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('button, a, input, select, textarea, [data-no-drag="true"]')
    ) {
      return;
    }
    e.preventDefault();
    dragControls.start(e);
  };

  const handleGripPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    dragControls.start(e);
  };

  const dragHandle = (
    <button
      type="button"
      onPointerDown={handleGripPointerDown}
      title="Mantén presionado y arrastra para mover"
      aria-label={`Arrastrar para reordenar ${accountName}`}
      className="mt-1 -ml-2 p-1 rounded-md text-[#B5AEA4] hover:text-[#6B645C] hover:bg-[#F3EFE8] cursor-grab active:cursor-grabbing touch-none shrink-0 transition-colors"
    >
      <GripVertical className="w-4 h-4" aria-hidden="true" />
    </button>
  );

  return (
    <Reorder.Item
      as="div"
      value={accountId}
      dragListener={false}
      dragControls={dragControls}
      onPointerDown={handleRowPointerDown}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => {
        setDragging(false);
        onDragEnd();
      }}
      whileDrag={{
        scale: 1.01,
        boxShadow: '0 14px 32px -10px rgba(28, 25, 23, 0.18)',
        zIndex: 30,
      }}
      transition={{ layout: { type: 'spring', stiffness: 520, damping: 40 } }}
      className={`${className} select-none cursor-grab active:cursor-grabbing ${
        dragging
          ? 'relative z-30 bg-white ring-1 ring-[#1B4D3E]/25 rounded-lg'
          : 'bg-white'
      }`}
    >
      {children(dragHandle)}
    </Reorder.Item>
  );
}

export function AccountsView({
  period,
  onChangePeriod,
  accounts,
  transactions,
  debts,
  balanceUpdates,
  usdToCopRate,
  usdtCopQuote,
  binancePrices,
  pricesLoading,
  pricesUpdatedAt,
  onRefreshPrices,
  loading,
  onOpenNewAccount,
  onEditAccount,
  onAdjustBalance,
  onUpdateAppearance,
  onReorderAccounts,
  onRequestDeleteAccount,
  onDeleteBalanceUpdate,
  onInspectBalanceMovements,
  onUpdateUsdRate,
  onNavigateDebts,
}: AccountsViewProps) {
  const [filterTab, setFilterTab] = useState<AccountFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<AccountSortMode>('default');
  const [colorFilter, setColorFilter] = useState<string>('all');
  const [institutionFilter, setInstitutionFilter] = useState<string>('all');
  const [cryptoSymbolFilter, setCryptoSymbolFilter] = useState<string>('all');
  const [customizingAccount, setCustomizingAccount] =
    useState<FinancialAccount | null>(null);
  const [optimisticOrderIds, setOptimisticOrderIds] = useState<string[] | null>(
    null,
  );
  const pendingCommitIdsRef = useRef<string[] | null>(null);

  const [editingRate, setEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState('');
  const [rateSaving, setRateSaving] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [hoveredAssetGroup, setHoveredAssetGroup] = useState<string | null>(
    null,
  );
  const [chartVariant, setChartVariant] =
    useState<CircularChartVariant>('donut');

  useEffect(() => {
    if (!optimisticOrderIds) return;
    const propIds = accounts.map((a) => a.id);
    const sameOrder =
      propIds.length === optimisticOrderIds.length &&
      propIds.every((id, idx) => id === optimisticOrderIds[idx]);
    if (sameOrder) {
      setOptimisticOrderIds(null);
    }
  }, [accounts, optimisticOrderIds]);

  const orderedAccounts = useMemo(() => {
    if (!optimisticOrderIds) return accounts;
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const result: FinancialAccount[] = [];
    const seen = new Set<string>();
    for (const id of optimisticOrderIds) {
      const acc = byId.get(id);
      if (acc && !seen.has(id)) {
        seen.add(id);
        result.push(acc);
      }
    }
    for (const acc of accounts) {
      if (!seen.has(acc.id)) {
        result.push(acc);
      }
    }
    return result;
  }, [accounts, optimisticOrderIds]);

  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const periodCashFlow = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfers = 0;
    let txCount = 0;
    for (const tx of transactions) {
      if (!isDateInPeriod(tx.date, periodBounds)) continue;
      txCount += 1;
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'transfer') transfers += tx.amount;
    }
    return {
      income,
      expense,
      transfers,
      net: income - expense,
      txCount,
    };
  }, [transactions, periodBounds]);

  const consolidation = useMemo(
    () =>
      computePortfolioConsolidation(
        accounts,
        debts,
        usdToCopRate,
        binancePrices,
      ),
    [accounts, debts, usdToCopRate, binancePrices],
  );

  // Live valuation map for fast lookup across filtering, sorting, and display
  const valuationMap = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof resolveAccountLiveValuation>
    >();
    for (const acc of accounts) {
      map.set(
        acc.id,
        resolveAccountLiveValuation(acc, usdToCopRate, binancePrices),
      );
    }
    return map;
  }, [accounts, usdToCopRate, binancePrices]);

  // Tab counts
  const tabCounts = useMemo(() => {
    let savings = 0;
    let liquidity = 0;
    let investment = 0;
    let crypto = 0;
    let creditCard = 0;
    let loan = 0;
    for (const acc of accounts) {
      if (acc.kind === 'credit_card') {
        creditCard += 1;
      } else if (acc.kind === 'loan') {
        loan += 1;
      } else {
        const group = resolveAccountConsolidationGroup(acc);
        if (group === 'crypto') crypto += 1;
        else if (group === 'investment') investment += 1;
        else if (group === 'liquidity') liquidity += 1;
        else savings += 1;
      }
    }
    return {
      all: accounts.length,
      savings,
      liquidity,
      investment,
      crypto,
      credit_card: creditCard,
      loan,
    };
  }, [accounts]);

  // Distinct crypto symbols across user's crypto holdings
  const availableCryptoSymbols = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of accounts) {
      if (isLiveCryptoAccount(acc)) {
        const sym = acc.cryptoSymbol.toUpperCase();
        map.set(sym, (map.get(sym) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([symbol, count]) => ({ symbol, count }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [accounts]);

  const missingFeaturedCryptos = useMemo(() => {
    const owned = new Set(availableCryptoSymbols.map((c) => c.symbol));
    return FEATURED_CRYPTO_SYMBOLS.filter((sym) => !owned.has(sym));
  }, [availableCryptoSymbols]);

  // Distinct colors present in user's products
  const availableColors = useMemo(() => {
    const map = new Map<string, { hex: string; label: string; count: number }>();
    for (const acc of accounts) {
      const hex = acc.colorHex.toUpperCase();
      const existing = map.get(hex);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(hex, { hex, label: getColorLabel(hex), count: 1 });
      }
    }
    return Array.from(map.values());
  }, [accounts]);

  // Distinct institutions
  const availableInstitutions = useMemo(() => {
    const set = new Set<string>();
    for (const acc of accounts) {
      const trimmed = acc.institution.trim();
      if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [accounts]);

  const effectiveColorFilter =
    colorFilter === 'all' ||
    availableColors.some((c) => c.hex === colorFilter)
      ? colorFilter
      : 'all';

  const effectiveInstitutionFilter =
    institutionFilter === 'all' ||
    availableInstitutions.includes(institutionFilter)
      ? institutionFilter
      : 'all';

  const effectiveCryptoSymbolFilter =
    cryptoSymbolFilter === 'all' ||
    availableCryptoSymbols.some((c) => c.symbol === cryptoSymbolFilter)
      ? cryptoSymbolFilter
      : 'all';

  const hasActiveFilters =
    filterTab !== 'all' ||
    searchQuery.trim().length > 0 ||
    sortMode !== 'default' ||
    effectiveColorFilter !== 'all' ||
    effectiveInstitutionFilter !== 'all' ||
    effectiveCryptoSymbolFilter !== 'all';

  const filteredAndSortedAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = orderedAccounts.filter((acc) => {
      if (
        effectiveColorFilter !== 'all' &&
        acc.colorHex.toUpperCase() !== effectiveColorFilter
      ) {
        return false;
      }
      if (
        effectiveInstitutionFilter !== 'all' &&
        acc.institution.trim() !== effectiveInstitutionFilter
      ) {
        return false;
      }
      if (effectiveCryptoSymbolFilter !== 'all') {
        if (
          !isLiveCryptoAccount(acc) ||
          acc.cryptoSymbol.toUpperCase() !== effectiveCryptoSymbolFilter
        ) {
          return false;
        }
      }
      if (q) {
        const group = resolveAccountConsolidationGroup(acc);
        const groupLabel = group ? CONSOLIDATION_GROUP_LABELS[group].label : '';
        const haystack =
          `${acc.name} ${acc.institution} ${acc.cryptoSymbol} ${acc.notes} ${ACCOUNT_KIND_MAP[acc.kind].label} ${groupLabel}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      switch (filterTab) {
        case 'savings':
          return resolveAccountConsolidationGroup(acc) === 'savings';
        case 'liquidity':
          return resolveAccountConsolidationGroup(acc) === 'liquidity';
        case 'investment':
          return resolveAccountConsolidationGroup(acc) === 'investment';
        case 'crypto':
          return resolveAccountConsolidationGroup(acc) === 'crypto';
        case 'credit_card':
          return acc.kind === 'credit_card';
        case 'loan':
          return acc.kind === 'loan';
        case 'all':
        default:
          return true;
      }
    });

    if (sortMode === 'default') return filtered;

    return [...filtered].sort((a, b) => {
      const valA = valuationMap.get(a.id)?.valueCOP ?? 0;
      const valB = valuationMap.get(b.id)?.valueCOP ?? 0;
      if (sortMode === 'balance_desc') {
        return valB - valA || a.name.localeCompare(b.name, 'es');
      }
      if (sortMode === 'balance_asc') {
        return valA - valB || a.name.localeCompare(b.name, 'es');
      }
      if (sortMode === 'yield_desc') {
        const yieldA = toCOP(a.yieldEarned, a.currency, usdToCopRate);
        const yieldB = toCOP(b.yieldEarned, b.currency, usdToCopRate);
        return yieldB - yieldA || valB - valA;
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }, [
    orderedAccounts,
    filterTab,
    searchQuery,
    sortMode,
    effectiveColorFilter,
    effectiveInstitutionFilter,
    effectiveCryptoSymbolFilter,
    valuationMap,
    usdToCopRate,
  ]);

  const assetAccounts = useMemo(
    () => filteredAndSortedAccounts.filter((a) => !isLiabilityKind(a.kind)),
    [filteredAndSortedAccounts],
  );

  const liabilityAccounts = useMemo(
    () => filteredAndSortedAccounts.filter((a) => isLiabilityKind(a.kind)),
    [filteredAndSortedAccounts],
  );

  const assetAccountIds = useMemo(
    () => assetAccounts.map((a) => a.id),
    [assetAccounts],
  );

  const liabilityAccountIds = useMemo(
    () => liabilityAccounts.map((a) => a.id),
    [liabilityAccounts],
  );

  const accountById = useMemo(
    () => new Map(orderedAccounts.map((a) => [a.id, a])),
    [orderedAccounts],
  );

  const canDragAssets = sortMode === 'default' && assetAccounts.length > 1;
  const canDragLiabilities =
    sortMode === 'default' && liabilityAccounts.length > 1;

  const handleReorderSubset = useCallback(
    (subsetOriginalIds: string[], subsetReorderedIds: string[]) => {
      const baseAllIds = orderedAccounts.map((a) => a.id);
      const merged = mergeSubsetOrder(
        baseAllIds,
        subsetOriginalIds,
        subsetReorderedIds,
      );
      pendingCommitIdsRef.current = merged;
      setOptimisticOrderIds(merged);
    },
    [orderedAccounts],
  );

  const handleDragEnd = useCallback(() => {
    const nextIds = pendingCommitIdsRef.current;
    pendingCommitIdsRef.current = null;
    if (!nextIds) return;

    const currentPropIds = accounts.map((a) => a.id);
    const unchanged =
      currentPropIds.length === nextIds.length &&
      currentPropIds.every((id, idx) => id === nextIds[idx]);
    if (unchanged) {
      setOptimisticOrderIds(null);
      return;
    }

    void onReorderAccounts(nextIds).catch(() => {
      setOptimisticOrderIds(null);
    });
  }, [accounts, onReorderAccounts]);

  const hasAnyLiveCrypto = availableCryptoSymbols.length > 0;
  const showCryptoContextBar =
    filterTab === 'crypto' || (hasAnyLiveCrypto && effectiveCryptoSymbolFilter !== 'all');

  const handleResetFilters = () => {
    setFilterTab('all');
    setSearchQuery('');
    setSortMode('default');
    setColorFilter('all');
    setInstitutionFilter('all');
    setCryptoSymbolFilter('all');
  };

  const startEditRate = () => {
    setRateInput(formatCOPDigits(String(usdToCopRate)));
    setRateError(null);
    setEditingRate(true);
  };

  const handleRateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRateError(null);
    const parsed = parseCOPInput(rateInput);
    if (
      parsed < SCHEMA_LIMITS.USD_RATE_MIN ||
      parsed > SCHEMA_LIMITS.USD_RATE_MAX
    ) {
      setRateError('Ingresa una tasa entre $ 100 y $ 100.000 COP.');
      return;
    }
    setRateSaving(true);
    try {
      await onUpdateUsdRate(parsed);
      setEditingRate(false);
    } catch {
      setRateError('No pudimos guardar la tasa.');
    } finally {
      setRateSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Portafolio consolidado · COP, USD y Binance en tiempo real
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Cuentas y productos
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {editingRate && !usdtCopQuote ? (
            <form
              onSubmit={handleRateSubmit}
              className="flex flex-col items-end gap-1"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#6B645C] whitespace-nowrap">
                  1 USD =
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Tasa USD a COP"
                  value={rateInput}
                  onChange={(e) =>
                    setRateInput(formatCOPDigits(e.target.value))
                  }
                  className="w-24 h-9 px-2.5 bg-white border border-[#1B4D3E] rounded-md text-xs num-tabular text-[#1C1917] outline-none"
                />
                <button
                  type="submit"
                  disabled={rateSaving}
                  aria-label="Guardar tasa"
                  className="h-9 w-9 inline-flex items-center justify-center bg-[#1B4D3E] text-white rounded-md hover:bg-[#143D31] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingRate(false)}
                  disabled={rateSaving}
                  aria-label="Cancelar"
                  className="h-9 w-9 inline-flex items-center justify-center text-[#6B645C] hover:bg-[#F3EFE8] rounded-md cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {rateError && (
                <p className="text-[11px] text-[#B91C1C]">{rateError}</p>
              )}
            </form>
          ) : (
            <div className="h-10 px-3.5 bg-white border border-[#E5DFD5] rounded-lg inline-flex items-center gap-2 text-xs text-[#6B645C]">
              <span className="whitespace-nowrap">
                USDT/COP Binance:{' '}
                <strong className="num-tabular font-semibold text-[#1C1917]">
                  {formatCOP(usdToCopRate)}
                </strong>
              </span>
              {usdtCopQuote && (
                <span
                  className={`num-tabular font-medium whitespace-nowrap ${
                    usdtCopQuote.change24hPct > 0.005
                      ? 'text-[#166534]'
                      : usdtCopQuote.change24hPct < -0.005
                        ? 'text-[#B91C1C]'
                        : 'text-[#8C847A]'
                  }`}
                >
                  {formatPercentChange24h(usdtCopQuote.change24hPct)}
                </span>
              )}
              <span aria-hidden="true">·</span>
              {usdtCopQuote ? (
                <button
                  type="button"
                  onClick={() => {
                    void onRefreshPrices();
                  }}
                  disabled={pricesLoading}
                  title="Actualizar tasa desde Binance"
                  aria-label="Actualizar tasa USDT/COP desde Binance"
                  className="inline-flex items-center gap-1 font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${pricesLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>En vivo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startEditRate}
                  className="font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                >
                  Cambiar
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              onOpenNewAccount(
                filterTab === 'crypto'
                  ? 'crypto'
                  : filterTab === 'investment'
                    ? 'etf'
                    : undefined,
              )
            }
            className="inline-flex items-center justify-center gap-2 px-4 h-10 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>
              {filterTab === 'crypto'
                ? 'Agregar cripto'
                : filterTab === 'investment'
                  ? 'Agregar ETF'
                  : 'Agregar cuenta'}
            </span>
          </button>
        </div>
      </div>

      {/* Consolidated Net Worth KPI Strip */}
      {loading ? (
        <div className="bg-white border border-[#E5DFD5] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E5DFD5]">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="p-6 space-y-3 animate-pulse">
              <div className="h-3.5 w-24 bg-[#EFECE6] rounded" />
              <div className="h-7 w-36 bg-[#EFECE6] rounded" />
              <div className="h-3 w-28 bg-[#F5F2EC] rounded" />
            </div>
          ))}
        </div>
      ) : (
        <section
          aria-label="Consolidado de patrimonio"
          className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EFEAE1]"
        >
          {/* Net Worth */}
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Patrimonio neto
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                consolidation.netWorthCOP > 0
                  ? 'text-[#166534]'
                  : consolidation.netWorthCOP < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(consolidation.netWorthCOP, {
                showSign: consolidation.netWorthCOP !== 0,
              })}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              Activos menos pasivos en COP
            </p>
          </div>

          {/* Total Assets */}
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">Total activos</p>
            <p className="num-tabular text-2xl font-semibold tracking-tight text-[#166534] mt-2">
              {formatCOP(consolidation.totalAssetsCOP)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {consolidation.assetCount}{' '}
              {consolidation.assetCount === 1 ? 'producto' : 'productos'}
              {consolidation.cryptoUSD > 0 &&
                ` · ${formatUSD(consolidation.cryptoUSD)}`}
            </p>
          </div>

          {/* Total Liabilities */}
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">Total pasivos</p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                consolidation.totalLiabilitiesCOP > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#1C1917]'
              }`}
            >
              {formatCOP(consolidation.totalLiabilitiesCOP)}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5">
              Tarjetas, préstamos y deudas
            </p>
          </div>

          {/* Total Accumulated Yields */}
          <div className="p-6">
            <p className="text-xs font-medium text-[#6B645C]">
              Rendimientos a la fecha
            </p>
            <p
              className={`num-tabular text-2xl font-semibold tracking-tight mt-2 ${
                consolidation.totalYieldEarnedCOP > 0
                  ? 'text-[#166534]'
                  : 'text-[#1C1917]'
              }`}
            >
              {consolidation.totalYieldEarnedCOP > 0
                ? formatCOP(consolidation.totalYieldEarnedCOP, {
                    type: 'income',
                  })
                : '$ 0'}
            </p>
            <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
              {consolidation.yieldingAccountCount > 0
                ? `${consolidation.yieldingAccountCount} ${consolidation.yieldingAccountCount === 1 ? 'producto generando' : 'productos generando'}${consolidation.totalYieldEarnedUSD > 0 ? ` · ${formatUSD(consolidation.totalYieldEarnedUSD)}` : ''}`
                : 'Suma de rendimientos de tus productos'}
            </p>
          </div>
        </section>
      )}

      {/* Interactive Visual Asset & Liability Distribution + Global Period Cash Flow */}
      {!loading && consolidation.assetBuckets.length > 0 && (
        <section className="surface-card rounded-xl p-5 sm:p-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-[#EFEAE1]">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                Distribución visual del patrimonio
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Haz clic en cualquier bloque del anillo o tarjeta para filtrar tus productos
              </p>
            </div>
            <PeriodNavigator
              period={period}
              onChangePeriod={onChangePeriod}
              compact
            />
          </div>

          {/* Active Period Flow Strip */}
          <div className="py-3.5 border-b border-[#F0ECE4] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5">
              <span className="font-medium text-[#1C1917]">
                Flujo en {periodBounds.label}:
              </span>
              <span className="text-[#6B645C]">
                Entradas{' '}
                <strong className="num-tabular font-semibold text-[#166534]">
                  {formatCOP(periodCashFlow.income)}
                </strong>
              </span>
              <span className="text-[#6B645C]">
                Salidas{' '}
                <strong className="num-tabular font-semibold text-[#B91C1C]">
                  {formatCOP(periodCashFlow.expense)}
                </strong>
              </span>
              <span className="text-[#6B645C]">
                Neto{' '}
                <strong
                  className={`num-tabular font-semibold ${
                    periodCashFlow.net > 0
                      ? 'text-[#166534]'
                      : periodCashFlow.net < 0
                        ? 'text-[#B91C1C]'
                        : 'text-[#1C1917]'
                  }`}
                >
                  {formatCOP(periodCashFlow.net, {
                    showSign: periodCashFlow.net !== 0,
                  })}
                </strong>
              </span>
              {periodCashFlow.transfers > 0 && (
                <span className="text-[#6B645C]">
                  Traslados{' '}
                  <strong className="num-tabular font-medium text-[#4B5E6D]">
                    {formatCOP(periodCashFlow.transfers)}
                  </strong>
                </span>
              )}
            </div>

            {consolidation.creditCardsLimitCOP > 0 && (
              <p className="text-xs text-[#6B645C]">
                Cupo disponible tarjetas:{' '}
                <span className="num-tabular font-medium text-[#166534]">
                  {formatCOP(consolidation.creditCardsAvailableCOP)}
                </span>
              </p>
            )}
          </div>

          <div className="pt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left: Interactive Asset Donut or Pie (Torta) */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center gap-3">
              <div
                role="tablist"
                aria-label="Estilo del gráfico de patrimonio"
                className="inline-flex items-center p-0.5 bg-[#F3EFE8] border border-[#E5DFD5]/80 rounded-lg"
              >
                {(
                  [
                    { id: 'donut', label: 'Dona' },
                    { id: 'pie', label: 'Torta' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={chartVariant === opt.id}
                    onClick={() => setChartVariant(opt.id)}
                    className={`px-3 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      chartVariant === opt.id
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <InteractiveDonutChart
                slices={consolidation.assetBuckets.map((b) => ({
                  id: b.key,
                  label: b.label,
                  value: b.amountCOP,
                  percentage: b.percentage,
                  color: b.colorHex,
                  secondaryLabel: `${b.count} ${b.count === 1 ? 'prod.' : 'prods.'}`,
                }))}
                totalValue={consolidation.totalAssetsCOP}
                totalLabel="Total activos"
                activeId={hoveredAssetGroup}
                onHoverChange={setHoveredAssetGroup}
                onSelectSlice={(slice) => {
                  const key = slice.id as AccountFilterTab;
                  setFilterTab((prev) => (prev === key ? 'all' : key));
                }}
                variant={chartVariant}
                size={200}
                thickness={24}
              />
            </div>

            {/* Right: Interactive Bucket Cards + Assets vs Liabilities Bar */}
            <div className="lg:col-span-8 space-y-5">
              <div
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
                onMouseLeave={() => setHoveredAssetGroup(null)}
              >
                {consolidation.assetBuckets.map((bucket) => {
                  const isActiveFilter = filterTab === bucket.key;
                  const isHovered = hoveredAssetGroup === bucket.key;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      onMouseEnter={() => setHoveredAssetGroup(bucket.key)}
                      onFocus={() => setHoveredAssetGroup(bucket.key)}
                      onClick={() =>
                        setFilterTab((prev) =>
                          prev === bucket.key ? 'all' : bucket.key,
                        )
                      }
                      className={`text-left p-4 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        isActiveFilter
                          ? 'bg-[#F7F4EE] border-[#1B4D3E]'
                          : isHovered
                            ? 'bg-[#FAF8F5] border-[#D5CCBF]'
                            : 'bg-[#FAF8F5]/55 border-[#EFEAE1] hover:border-[#D5CCBF]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                            style={{ backgroundColor: bucket.colorHex }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-[#1C1917] truncate">
                            {bucket.label}
                          </span>
                        </div>
                        <span className="num-tabular text-xs font-medium text-[#6B645C] shrink-0">
                          {bucket.percentage}%
                        </span>
                      </div>

                      <div>
                        <p className="num-tabular text-base font-semibold text-[#1C1917]">
                          {formatCOP(bucket.amountCOP)}
                        </p>
                        <p className="text-[11px] text-[#8C847A] mt-0.5 truncate">
                          {bucket.key === 'crypto' &&
                          bucket.amountUSD !== undefined &&
                          bucket.amountUSD > 0
                            ? `${formatUSD(bucket.amountUSD)} · ${bucket.count} ${bucket.count === 1 ? 'activo' : 'activos'}`
                            : `${bucket.count} ${bucket.count === 1 ? 'producto' : 'productos'}`}
                        </p>
                      </div>

                      <div className="h-1.5 w-full bg-[#EFEAE1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width:
                              bucket.amountCOP > 0
                                ? `${Math.max(bucket.percentage, 4)}%`
                                : '0%',
                            backgroundColor: bucket.colorHex,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Assets vs Liabilities Ratio Bar */}
              {(consolidation.totalAssetsCOP > 0 ||
                consolidation.totalLiabilitiesCOP > 0) && (
                <div className="pt-4 border-t border-[#EFEAE1]">
                  <p className="text-xs font-medium text-[#6B645C] mb-2.5">
                    Relación activos frente a pasivos
                  </p>
                  <ProportionalBarChart
                    segments={[
                      {
                        id: 'assets',
                        label: 'Activos',
                        value: consolidation.totalAssetsCOP,
                        color: '#1B4D3E',
                        meta: `${consolidation.assetCount} productos`,
                      },
                      {
                        id: 'liabilities',
                        label: 'Pasivos y deudas',
                        value: consolidation.totalLiabilitiesCOP,
                        color: '#C85A4B',
                      },
                    ]}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Empty State or Upgraded Filtered Portfolio Section */}
      {!loading && accounts.length === 0 ? (
        <section className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-14 text-center">
          <h2 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            Agrega tu primer producto financiero
          </h2>
          <p className="text-sm text-[#6B645C] max-w-lg mx-auto leading-relaxed mb-6">
            Registra tus cuentas de ahorro, Cajitas Nu, criptomonedas de Binance con precio en tiempo real, tarjetas de crédito o préstamos para ver tu patrimonio consolidado.
          </p>
          <button
            type="button"
            onClick={() => onOpenNewAccount()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Agregar cuenta</span>
          </button>
        </section>
      ) : (
        <div className="space-y-5">
          {/* Row 1: Type Tabs with Live Counts */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center p-1 bg-[#F3EFE8] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todos', count: tabCounts.all },
                  {
                    id: 'savings',
                    label: 'Ahorro',
                    count: tabCounts.savings,
                  },
                  {
                    id: 'liquidity',
                    label: 'Liquidez',
                    count: tabCounts.liquidity,
                  },
                  {
                    id: 'investment',
                    label: 'Inversión',
                    count: tabCounts.investment,
                  },
                  {
                    id: 'crypto',
                    label: 'Binance / Cripto',
                    count: tabCounts.crypto,
                  },
                  {
                    id: 'credit_card',
                    label: 'Tarjetas',
                    count: tabCounts.credit_card,
                  },
                  { id: 'loan', label: 'Préstamos', count: tabCounts.loan },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilterTab(tab.id);
                    if (tab.id !== 'crypto' && tab.id !== 'all') {
                      setCryptoSymbolFilter('all');
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                    filterTab === tab.id
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="num-tabular text-[11px] text-[#8C847A]">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {hasAnyLiveCrypto && (
              <button
                type="button"
                onClick={() => {
                  void onRefreshPrices();
                }}
                disabled={pricesLoading}
                className="h-9 px-3 bg-white border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-lg inline-flex items-center gap-2 text-xs font-medium text-[#1C1917] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#1B4D3E] ${
                    pricesLoading ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {pricesLoading
                    ? 'Actualizando Binance...'
                    : `Binance · ${formatSyncTime(pricesUpdatedAt)}`}
                </span>
              </button>
            )}
          </div>

          {/* Row 2: Unified Search, Sort, Entity & Color Filter Panel */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Search Input */}
              <div className="md:col-span-5 relative flex items-center">
                <Search
                  className="w-4 h-4 text-[#8C847A] absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre, entidad o cripto (PEPE, NEAR, Nu, Visa)..."
                  aria-label="Buscar productos financieros"
                  className="w-full h-10 pl-9 pr-9 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] placeholder:text-[#8C847A] outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 h-6 w-6 inline-flex items-center justify-center rounded text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Sort Mode Selector */}
              <div className="md:col-span-4 flex items-center gap-2">
                <ArrowUpDown
                  className="w-3.5 h-3.5 text-[#8C847A] shrink-0"
                  aria-hidden="true"
                />
                <select
                  aria-label="Ordenar productos"
                  value={sortMode}
                  onChange={(e) =>
                    setSortMode(e.target.value as AccountSortMode)
                  }
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-xs font-medium text-[#1C1917] outline-none cursor-pointer"
                >
                  <option value="default">
                    Orden: Personalizado (arrastrar)
                  </option>
                  <option value="balance_desc">
                    Orden: Mayor saldo (COP)
                  </option>
                  <option value="balance_asc">Orden: Menor saldo (COP)</option>
                  <option value="yield_desc">Orden: Mayor rendimiento</option>
                  <option value="name_asc">Orden: Nombre (A–Z)</option>
                </select>
              </div>

              {/* Entity Filter Dropdown */}
              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por entidad"
                  value={effectiveInstitutionFilter}
                  onChange={(e) => setInstitutionFilter(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-xs font-medium text-[#1C1917] outline-none cursor-pointer"
                >
                  <option value="all">Todas las entidades</option>
                  {availableInstitutions.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Contextual Crypto Symbol Filter (when Crypto tab is active or multiple symbols exist) */}
            {(filterTab === 'crypto' || availableCryptoSymbols.length > 1) &&
              availableCryptoSymbols.length > 0 && (
                <div className="pt-3 border-t border-[#F0ECE4] flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#6B645C] mr-1 whitespace-nowrap">
                    Criptomoneda:
                  </span>
                  <button
                    type="button"
                    onClick={() => setCryptoSymbolFilter('all')}
                    className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      effectiveCryptoSymbolFilter === 'all'
                        ? 'bg-[#1C1917] text-white'
                        : 'bg-[#F3EFE8] text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    Todas
                  </button>
                  {availableCryptoSymbols.map((item) => {
                    const active = effectiveCryptoSymbolFilter === item.symbol;
                    const ticker = binancePrices[item.symbol];
                    return (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() =>
                          setCryptoSymbolFilter(active ? 'all' : item.symbol)
                        }
                        aria-pressed={active}
                        className={`h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer border whitespace-nowrap ${
                          active
                            ? 'border-[#1C1917] bg-[#FAF8F5] text-[#1C1917]'
                            : 'border-[#E5DFD5] bg-white text-[#6B645C] hover:bg-[#FAF8F5] hover:text-[#1C1917]'
                        }`}
                      >
                        <span className="font-semibold text-[#1C1917]">
                          {item.symbol}
                        </span>
                        {ticker && (
                          <span
                            className={`num-tabular text-[11px] ${
                              ticker.change24hPct > 0.005
                                ? 'text-[#166534]'
                                : ticker.change24hPct < -0.005
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#8C847A]'
                            }`}
                          >
                            {formatPercentChange24h(ticker.change24hPct)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

            {/* Color Filter Strip + Active Results Summary */}
            {availableColors.length > 0 && (
              <div className="pt-3 border-t border-[#F0ECE4] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#6B645C] mr-1 whitespace-nowrap">
                    Color:
                  </span>
                  <button
                    type="button"
                    onClick={() => setColorFilter('all')}
                    className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      effectiveColorFilter === 'all'
                        ? 'bg-[#1C1917] text-white'
                        : 'bg-[#F3EFE8] text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    Todos
                  </button>

                  {availableColors.map((colorItem) => {
                    const active = effectiveColorFilter === colorItem.hex;
                    const light = isLightHexColor(colorItem.hex);
                    return (
                      <button
                        key={colorItem.hex}
                        type="button"
                        onClick={() =>
                          setColorFilter(active ? 'all' : colorItem.hex)
                        }
                        title={`${colorItem.label} (${colorItem.count})`}
                        aria-label={`Filtrar por color ${colorItem.label} (${colorItem.count})`}
                        aria-pressed={active}
                        className={`h-7 px-2 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ring-1 ring-inset ${
                          active
                            ? 'ring-2 ring-[#1C1917] bg-[#FAF8F5] text-[#1C1917]'
                            : 'ring-[#E5DFD5] bg-white text-[#6B645C] hover:bg-[#FAF8F5] hover:text-[#1C1917]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm inline-flex items-center justify-center ring-1 ring-inset ring-black/15 shrink-0"
                          style={{ backgroundColor: colorItem.hex }}
                          aria-hidden="true"
                        >
                          {active && (
                            <Check
                              className={`w-2.5 h-2.5 ${
                                light ? 'text-[#1C1917]' : 'text-white'
                              }`}
                            />
                          )}
                        </span>
                        <span className="whitespace-nowrap">
                          {colorItem.label}
                        </span>
                        <span className="num-tabular text-[11px] text-[#8C847A]">
                          {colorItem.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-3 text-xs text-[#6B645C]">
                  <span className="num-tabular whitespace-nowrap">
                    {filteredAndSortedAccounts.length} de {accounts.length}{' '}
                    {accounts.length === 1 ? 'producto' : 'productos'}
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Contextual Live Binance Portfolio Summary when viewing Crypto */}
          {showCryptoContextBar && tabCounts.crypto > 0 && (
            <section
              aria-label="Resumen cripto en vivo de Binance"
              className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <div>
                  <p className="text-xs text-[#6B645C]">
                    Portafolio cripto en vivo (Binance)
                  </p>
                  <p className="num-tabular text-xl font-semibold text-[#1C1917] mt-0.5">
                    {formatUSD(consolidation.cryptoUSD)}{' '}
                    <span className="text-sm font-normal text-[#6B645C]">
                      ≈ {formatCOP(consolidation.cryptoCOP)}
                    </span>
                  </p>
                </div>

                {consolidation.cryptoWeightedChange24hPct !== null && (
                  <div>
                    <p className="text-xs text-[#6B645C]">Cambio 24h</p>
                    <p
                      className={`num-tabular text-base font-semibold mt-0.5 ${
                        consolidation.cryptoWeightedChange24hPct > 0.005
                          ? 'text-[#166534]'
                          : consolidation.cryptoWeightedChange24hPct < -0.005
                            ? 'text-[#B91C1C]'
                            : 'text-[#6B645C]'
                      }`}
                    >
                      {formatPercentChange24h(
                        consolidation.cryptoWeightedChange24hPct,
                      )}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {missingFeaturedCryptos.map((sym) => {
                  const preset = CRYPTO_PRESET_MAP[sym];
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => onOpenNewAccount('crypto', sym)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] hover:border-[#1B4D3E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: preset?.colorHex ?? '#1B4D3E',
                        }}
                        aria-hidden="true"
                      />
                      <span>+ Agregar {sym}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onOpenNewAccount('crypto')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Agregar otra cripto</span>
                </button>
              </div>
            </section>
          )}

          {filteredAndSortedAccounts.length === 0 ? (
            <div className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-10 text-center space-y-3">
              <p className="text-sm text-[#6B645C]">
                {filterTab === 'crypto' && tabCounts.crypto === 0
                  ? 'Aún no tienes criptomonedas registradas con seguimiento en vivo de Binance.'
                  : 'No tienes productos que coincidan con los filtros seleccionados.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {filterTab === 'crypto' && tabCounts.crypto === 0 && (
                  <>
                    {FEATURED_CRYPTO_SYMBOLS.map((sym) => {
                      const preset = CRYPTO_PRESET_MAP[sym];
                      return (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => onOpenNewAccount('crypto', sym)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{
                              backgroundColor: preset?.colorHex ?? '#FFFFFF',
                            }}
                            aria-hidden="true"
                          />
                          <span>Agregar {sym}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onOpenNewAccount('crypto')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1B4D3E] border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Otra cripto</span>
                    </button>
                  </>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Mostrar todos los productos
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* ASSETS LIST */}
              {assetAccounts.length > 0 && (
                <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-x-clip">
                  <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                        {filterTab === 'crypto'
                          ? 'Binance / Cripto (en vivo)'
                          : filterTab === 'investment'
                            ? 'Inversión'
                            : filterTab === 'liquidity'
                              ? 'Liquidez'
                              : filterTab === 'savings'
                                ? 'Ahorro'
                                : 'Activos (Ahorro, Liquidez, Inversión y Cripto)'}
                      </h2>
                      <p className="text-xs text-[#6B645C] mt-0.5">
                        {filterTab === 'crypto'
                          ? 'Cantidad poseída, precio actual de mercado, cambio 24h y valor en USD y COP'
                          : filterTab === 'investment'
                            ? 'ETFs, acciones, fondos y portafolio de inversión'
                            : filterTab === 'liquidity'
                              ? 'Dinero disponible para gastos personales y uso diario'
                              : filterTab === 'savings'
                                ? 'Ahorro reservado, cajitas y fondos'
                                : 'Cuentas clasificadas en Ahorro, Liquidez, Inversión y Binance / Cripto'}
                        {canDragAssets && ' · Mantén presionado y arrastra para ordenar'}
                      </p>
                    </div>
                    <span className="num-tabular text-sm font-semibold text-[#166534]">
                      {formatCOP(
                        assetAccounts.reduce(
                          (sum, a) =>
                            sum + (valuationMap.get(a.id)?.valueCOP ?? 0),
                          0,
                        ),
                      )}
                    </span>
                  </div>

                  <Reorder.Group
                    as="div"
                    axis="y"
                    values={assetAccountIds}
                    onReorder={(nextIds) =>
                      handleReorderSubset(assetAccountIds, nextIds)
                    }
                    className="divide-y divide-[#F0ECE4]"
                  >
                    {assetAccountIds.map((accId) => {
                      const acc = accountById.get(accId);
                      if (!acc) return null;
                      const meta = ACCOUNT_KIND_MAP[acc.kind];
                      const valuation = valuationMap.get(acc.id)!;
                      const isLiveCrypto = valuation.isLiveCrypto;
                      const group = resolveAccountConsolidationGroup(acc);

                      return (
                        <DraggableAccountRow
                          key={acc.id}
                          accountId={acc.id}
                          accountName={acc.name}
                          canDrag={canDragAssets}
                          onDragEnd={handleDragEnd}
                          className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF8F5]/70 transition-colors"
                        >
                          {(dragHandle) => (
                            <>
                              <div className="flex items-start gap-3.5 min-w-0">
                                {dragHandle}
                                <button
                                  type="button"
                                  onClick={() => setCustomizingAccount(acc)}
                                  title="Cambiar logo o color"
                                  aria-label={`Personalizar color y logo de ${acc.name}`}
                                  className="mt-0.5 rounded-lg hover:scale-105 transition-transform cursor-pointer shrink-0"
                                >
                                  <EntityLogoBadge
                                    brandKey={acc.brandKey}
                                    colorHex={acc.colorHex}
                                    institution={acc.institution}
                                    size="md"
                                  />
                                </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <p className="text-sm font-semibold text-[#1C1917] truncate">
                                  {acc.name}
                                </p>
                                {isLiveCrypto && (
                                  <span className="num-tabular text-xs font-semibold text-[#1B4D3E] whitespace-nowrap">
                                    {formatCryptoQuantity(acc.cryptoQuantity)}{' '}
                                    {acc.cryptoSymbol}
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-[#6B645C] mt-0.5 flex flex-wrap items-center gap-x-2">
                                <span>{acc.institution}</span>
                                <span aria-hidden="true">·</span>
                                <span>{meta.label}</span>
                                {group && group !== 'crypto' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-medium text-[#1C1917]">
                                      {CONSOLIDATION_GROUP_LABELS[group].label}
                                    </span>
                                  </>
                                )}

                                {isLiveCrypto &&
                                  valuation.unitPriceUSD !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="num-tabular text-[#1C1917]">
                                        Precio:{' '}
                                        {formatCryptoUnitPriceUSD(
                                          valuation.unitPriceUSD,
                                        )}
                                      </span>
                                    </>
                                  )}

                                {isLiveCrypto &&
                                  valuation.change24hPct !== null && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={`num-tabular font-medium ${
                                          valuation.change24hPct > 0.005
                                            ? 'text-[#166534]'
                                            : valuation.change24hPct < -0.005
                                              ? 'text-[#B91C1C]'
                                              : 'text-[#6B645C]'
                                        }`}
                                      >
                                        {formatPercentChange24h(
                                          valuation.change24hPct,
                                        )}{' '}
                                        (24h)
                                      </span>
                                    </>
                                  )}

                                {acc.annualRate > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="num-tabular text-[#166534]">
                                      {acc.annualRate}% E.A.
                                    </span>
                                  </>
                                )}
                                {isAutoInterestAccount(acc) && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="num-tabular text-[#166534]/90">
                                      Auto ≈ +
                                      {formatCurrencyAmount(
                                        acc.currency === 'USD'
                                          ? Math.round(
                                              calculateEstimatedDailyInterest(
                                                acc.balance,
                                                acc.annualRate,
                                              ) * 100,
                                            ) / 100
                                          : Math.round(
                                              calculateEstimatedDailyInterest(
                                                acc.balance,
                                                acc.annualRate,
                                              ),
                                            ),
                                        acc.currency,
                                      )}
                                      /día · +
                                      {formatCurrencyAmount(
                                        acc.currency === 'USD'
                                          ? Math.round(
                                              calculateEstimatedMonthlyInterest(
                                                acc.balance,
                                                acc.annualRate,
                                              ) * 100,
                                            ) / 100
                                          : Math.round(
                                              calculateEstimatedMonthlyInterest(
                                                acc.balance,
                                                acc.annualRate,
                                              ),
                                            ),
                                        acc.currency,
                                      )}
                                      /mes
                                    </span>
                                  </>
                                )}
                                {acc.yieldEarned > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="num-tabular font-medium text-[#166534]">
                                      Rendimiento a la fecha: +{' '}
                                      {formatCurrencyAmount(
                                        acc.yieldEarned,
                                        acc.currency,
                                      )}
                                    </span>
                                  </>
                                )}
                              </p>
                              {acc.notes && (
                                <p className="text-xs text-[#8C847A] mt-1 line-clamp-1">
                                  {acc.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                            <div className="sm:text-right">
                              <p className="num-tabular text-base font-semibold text-[#1C1917] whitespace-nowrap">
                                {isLiveCrypto
                                  ? formatUSD(valuation.valueUSD)
                                  : formatCurrencyAmount(
                                      acc.balance,
                                      acc.currency,
                                    )}
                              </p>
                              {(isLiveCrypto || acc.currency === 'USD') && (
                                <p className="num-tabular text-xs text-[#6B645C] whitespace-nowrap">
                                  ≈ {formatCOP(valuation.valueCOP)}
                                </p>
                              )}
                            </div>

                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setCustomizingAccount(acc)}
                                title="Personalizar color y logo"
                                aria-label={`Personalizar ${acc.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                              >
                                <Palette className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onAdjustBalance(acc)}
                                title={
                                  isLiveCrypto
                                    ? 'Ajustar cantidad'
                                    : 'Ajustar saldo'
                                }
                                aria-label={
                                  isLiveCrypto
                                    ? `Ajustar cantidad de ${acc.name}`
                                    : `Ajustar saldo de ${acc.name}`
                                }
                                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#1B4D3E] hover:bg-[#1B4D3E]/8 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <RefreshCw
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span className="hidden md:inline">
                                  Ajustar
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditAccount(acc)}
                                aria-label={`Editar ${acc.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteAccount(acc)}
                                aria-label={`Eliminar ${acc.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                              </div>
                            </>
                          )}
                        </DraggableAccountRow>
                      );
                    })}
                  </Reorder.Group>
                </section>
              )}

              {/* LIABILITIES LIST (CREDIT CARDS & LOANS) */}
              {liabilityAccounts.length > 0 && (
                <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-x-clip">
                  <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                        Tarjetas de crédito y préstamos
                      </h2>
                      <p className="text-xs text-[#6B645C] mt-0.5">
                        Control de cupo utilizado, cupo disponible, tasas y cuota de manejo
                        {consolidation.creditCardsManagementFeeCOP > 0 && (
                          <>
                            {' · '}
                            <span className="num-tabular font-medium text-[#1C1917]">
                              Cuotas de manejo: {formatCOP(consolidation.creditCardsManagementFeeCOP)}/mes
                            </span>
                          </>
                        )}
                        {canDragLiabilities && ' · Mantén presionado y arrastra para ordenar'}
                      </p>
                    </div>
                    <span className="num-tabular text-sm font-semibold text-[#B91C1C]">
                      {formatCOP(
                        liabilityAccounts.reduce(
                          (sum, a) =>
                            sum + (valuationMap.get(a.id)?.valueCOP ?? 0),
                          0,
                        ),
                      )}
                    </span>
                  </div>

                  <Reorder.Group
                    as="div"
                    axis="y"
                    values={liabilityAccountIds}
                    onReorder={(nextIds) =>
                      handleReorderSubset(liabilityAccountIds, nextIds)
                    }
                    className="divide-y divide-[#F0ECE4]"
                  >
                    {liabilityAccountIds.map((accId) => {
                      const acc = accountById.get(accId);
                      if (!acc) return null;
                      const meta = ACCOUNT_KIND_MAP[acc.kind];
                      const isCard = acc.kind === 'credit_card';
                      const available = Math.max(0, acc.creditLimit - acc.balance);
                      const utilizationPct =
                        acc.creditLimit > 0
                          ? Math.min(
                              100,
                              Math.round((acc.balance / acc.creditLimit) * 100),
                            )
                          : 0;
                      const loanPaidPct =
                        !isCard && acc.creditLimit > 0
                          ? Math.min(
                              100,
                              Math.max(
                                0,
                                Math.round(
                                  ((acc.creditLimit - acc.balance) /
                                    acc.creditLimit) *
                                    100,
                                ),
                              ),
                            )
                          : 0;

                      return (
                        <DraggableAccountRow
                          key={acc.id}
                          accountId={acc.id}
                          accountName={acc.name}
                          canDrag={canDragLiabilities}
                          onDragEnd={handleDragEnd}
                          className="p-6 space-y-4"
                        >
                          {(dragHandle) => (
                            <>
                              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                                <div className="flex items-start gap-3.5 min-w-0">
                                  {dragHandle}
                                  <button
                                    type="button"
                                    onClick={() => setCustomizingAccount(acc)}
                                    title="Cambiar logo o color"
                                    aria-label={`Personalizar color y logo de ${acc.name}`}
                                    className="mt-0.5 rounded-lg hover:scale-105 transition-transform cursor-pointer shrink-0"
                                  >
                                    <EntityLogoBadge
                                      brandKey={acc.brandKey}
                                      colorHex={acc.colorHex}
                                      institution={acc.institution}
                                      size="md"
                                    />
                                  </button>
                              <div className="min-w-0">
                                <p className="text-base font-semibold text-[#1C1917] truncate">
                                  {acc.name}
                                </p>
                                <p className="text-xs text-[#6B645C] mt-0.5 flex flex-wrap items-center gap-x-2">
                                  <span>{acc.institution}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{meta.label}</span>
                                  {!isCard && acc.annualRate > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="num-tabular">
                                        {acc.annualRate}% E.A.
                                      </span>
                                    </>
                                  )}
                                </p>
                                {acc.notes && (
                                  <p className="text-xs text-[#8C847A] mt-1.5">
                                    {acc.notes}
                                  </p>
                                )}
                              </div>
                            </div>

                            {isCard ? (
                              <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 lg:text-right">
                                <div>
                                  <p className="text-[11px] text-[#8C847A]">
                                    Saldo usado
                                  </p>
                                  <p
                                    className={`num-tabular text-sm sm:text-base font-semibold mt-0.5 whitespace-nowrap ${
                                      acc.balance > 0
                                        ? 'text-[#B91C1C]'
                                        : 'text-[#166534]'
                                    }`}
                                  >
                                    {formatCOP(acc.balance)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] text-[#8C847A]">
                                    Disponible
                                  </p>
                                  <p className="num-tabular text-sm sm:text-base font-medium text-[#166534] mt-0.5 whitespace-nowrap">
                                    {formatCOP(available)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] text-[#8C847A]">
                                    Cupo total
                                  </p>
                                  <p className="num-tabular text-sm sm:text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                                    {formatCOP(acc.creditLimit)}
                                  </p>
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 gap-6 shrink-0 lg:text-right">
                                <div>
                                  <p className="text-[11px] text-[#8C847A]">
                                    Saldo pendiente
                                  </p>
                                  <p
                                    className={`num-tabular text-base font-semibold mt-0.5 whitespace-nowrap ${
                                      acc.balance > 0
                                        ? 'text-[#B91C1C]'
                                        : 'text-[#166534]'
                                    }`}
                                  >
                                    {formatCOP(acc.balance)}
                                  </p>
                                </div>
                                {acc.creditLimit > 0 && (
                                  <div>
                                    <p className="text-[11px] text-[#8C847A]">
                                      Monto original
                                    </p>
                                    <p className="num-tabular text-base font-medium text-[#1C1917] mt-0.5 whitespace-nowrap">
                                      {formatCOP(acc.creditLimit)}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Utilization or Loan Progress Bar */}
                          {acc.creditLimit > 0 && (
                            <div>
                              <div className="flex items-center justify-between text-xs text-[#6B645C] mb-1.5">
                                <span>
                                  {isCard
                                    ? 'Utilización del cupo'
                                    : 'Avance pagado del préstamo'}
                                </span>
                                <span className="num-tabular font-medium text-[#1C1917]">
                                  {isCard
                                    ? `${utilizationPct}% usado`
                                    : `${loanPaidPct}% pagado`}
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-[#F3EFE8] rounded-sm overflow-hidden">
                                <div
                                  className="h-full rounded-sm"
                                  style={{
                                    width: `${isCard ? utilizationPct : loanPaidPct}%`,
                                    backgroundColor: isCard
                                      ? utilizationPct >= 80
                                        ? '#B91C1C'
                                        : acc.colorHex
                                      : acc.colorHex,
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          {/* Credit Card Differentiated Rates & Management Fee */}
                          {isCard && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#F0ECE4]">
                              <div>
                                <p className="text-[11px] text-[#8C847A]">
                                  Interés compras
                                </p>
                                <p className="num-tabular text-xs font-medium text-[#1C1917] mt-0.5">
                                  {acc.purchaseRate > 0
                                    ? `${acc.purchaseRate}% E.A.`
                                    : '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-[#8C847A]">
                                  Interés avances
                                </p>
                                <p className="num-tabular text-xs font-medium text-[#1C1917] mt-0.5">
                                  {acc.cashAdvanceRate > 0
                                    ? `${acc.cashAdvanceRate}% E.A.`
                                    : '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-[#8C847A]">
                                  Interés mora
                                </p>
                                <p
                                  className={`num-tabular text-xs font-medium mt-0.5 ${
                                    acc.latePaymentRate > 0
                                      ? 'text-[#B91C1C]'
                                      : 'text-[#1C1917]'
                                  }`}
                                >
                                  {acc.latePaymentRate > 0
                                    ? `${acc.latePaymentRate}% E.A.`
                                    : '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-[#8C847A]">
                                  Cuota de manejo
                                </p>
                                <p
                                  className={`num-tabular text-xs font-medium mt-0.5 ${
                                    acc.managementFee === 0
                                      ? 'text-[#166534]'
                                      : 'text-[#1C1917]'
                                  }`}
                                >
                                  {acc.managementFee > 0
                                    ? `${formatCOP(acc.managementFee)} / mes`
                                    : 'Sin cuota ($ 0)'}
                                </p>
                              </div>
                            </div>
                          )}

                          {acc.kind === 'credit_card' &&
                            (acc.statementDay > 0 || acc.paymentDueDay > 0) && (
                              <div className="mt-2 pt-2 border-t border-[#EFEAE1] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B645C]">
                                {acc.statementDay > 0 && (
                                  <span>
                                    Corte:{' '}
                                    <span className="num-tabular font-medium text-[#1C1917]">
                                      día {acc.statementDay}
                                    </span>
                                  </span>
                                )}
                                {acc.paymentDueDay > 0 && (
                                  <span>
                                    Límite de pago:{' '}
                                    <span className="num-tabular font-medium text-[#1C1917]">
                                      día {acc.paymentDueDay}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}

                          {/* Actions */}
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setCustomizingAccount(acc)}
                              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Palette
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              <span>Color y logo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onAdjustBalance(acc)}
                              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#1B4D3E] hover:bg-[#1B4D3E]/8 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <RefreshCw
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              <span>Ajustar saldo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditAccount(acc)}
                              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Editar</span>
                            </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteAccount(acc)}
                                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          </>
                        )}
                      </DraggableAccountRow>
                      );
                    })}
                  </Reorder.Group>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Transparent reference if standalone Debts are also included in Total Liabilities */}
      {!loading && consolidation.standaloneDebtsCOP > 0 && (
        <div className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="text-[#6B645C]">
            Tu consolidado de pasivos también incluye{' '}
            <span className="num-tabular font-semibold text-[#B91C1C]">
              {formatCOP(consolidation.standaloneDebtsCOP)}
            </span>{' '}
            en obligaciones activas de la sección Deudas.
          </div>
          <button
            type="button"
            onClick={onNavigateDebts}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            <span>Ver Deudas</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Balance Update History Timeline */}
      {!loading && (
        <BalanceUpdateHistoryCard
          logs={balanceUpdates}
          accounts={accounts}
          liveCryptoVariations={findUnsyncedLiveCryptoVariations(
            accounts,
            usdToCopRate,
            binancePrices,
          )}
          onDeleteLog={onDeleteBalanceUpdate}
          onInspectBalanceMovements={onInspectBalanceMovements}
        />
      )}

      <AccountAppearanceModal
        account={customizingAccount}
        onClose={() => setCustomizingAccount(null)}
        onSaveAppearance={onUpdateAppearance}
      />
    </div>
  );
}
