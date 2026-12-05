import {
  Download,
  Hash,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  Category,
  FinancialAccount,
  Transaction,
  TransactionType,
} from '../types/finance';
import { formatCOP, formatShortDate } from '../utils/format';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';
import { ProportionalBarChart } from './charts/ProportionalBarChart';
import { PeriodNavigator } from './PeriodNavigator';

type TypeFilter = 'all' | TransactionType;
type SortOption = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

interface TransactionsViewProps {
  period: PeriodSelection;
  onChangePeriod: (next: PeriodSelection) => void;
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  loading: boolean;
  typeFilter: TypeFilter;
  onChangeTypeFilter: (next: TypeFilter) => void;
  categoryFilter: string;
  onChangeCategoryFilter: (next: string) => void;
  externalTagFilter?: string | null;
  onOpenNewTransaction: () => void;
  onOpenDataTransfer: (tab?: 'export' | 'import') => void;
  onEditTransaction: (tx: Transaction) => void;
  onRequestDeleteTransaction: (tx: Transaction) => void;
}

export function TransactionsView({
  period,
  onChangePeriod,
  transactions,
  categories,
  accounts,
  loading,
  typeFilter,
  onChangeTypeFilter,
  categoryFilter,
  onChangeCategoryFilter,
  externalTagFilter,
  onOpenNewTransaction,
  onOpenDataTransfer,
  onEditTransaction,
  onRequestDeleteTransaction,
}: TransactionsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string>(externalTagFilter || 'all');
  const [allTime, setAllTime] = useState(Boolean(externalTagFilter));
  const [sortBy, setSortBy] = useState<SortOption>('date-desc');

  useEffect(() => {
    if (externalTagFilter) {
      setTagFilter(externalTagFilter);
      setAllTime(true);
    }
  }, [externalTagFilter]);

  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const tagDirectory = useMemo(() => {
    const map = new Map<
      string,
      { tag: string; count: number; expense: number; income: number }
    >();
    for (const tx of transactions) {
      if (!tx.tags || tx.tags.length === 0) continue;
      for (const rawTag of tx.tags) {
        const key = rawTag.toLowerCase();
        const existing = map.get(key) ?? {
          tag: rawTag,
          count: 0,
          expense: 0,
          income: 0,
        };
        existing.count += 1;
        if (tx.type === 'expense') existing.expense += tx.amount;
        else if (tx.type === 'income') existing.income += tx.amount;
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'es-CO'),
    );
  }, [transactions]);

  const activeTagKey =
    tagFilter !== 'all' &&
    tagDirectory.some((t) => t.tag.toLowerCase() === tagFilter.toLowerCase())
      ? tagFilter
      : 'all';

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  const accountNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) {
      map.set(a.id, a.name);
    }
    return map;
  }, [accounts]);

  const filterableCategories = useMemo(() => {
    if (typeFilter === 'transfer') return [];
    if (typeFilter === 'all') return categories;
    return categories.filter((c) => c.type === typeFilter);
  }, [categories, typeFilter]);

  const filteredTransactions = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const activeTagLower =
      activeTagKey !== 'all' ? activeTagKey.toLowerCase() : '';

    const list = transactions.filter((tx) => {
      if (!allTime && !isDateInPeriod(tx.date, periodBounds)) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) {
        return false;
      }
      if (activeTagLower) {
        const hasTag = (tx.tags ?? []).some(
          (t) => t.toLowerCase() === activeTagLower,
        );
        if (!hasTag) return false;
      }
      if (queryLower) {
        const catName = (
          tx.type === 'transfer'
            ? 'entre cuentas'
            : (categoryNameMap.get(tx.categoryId) ?? tx.categoryName)
        ).toLowerCase();
        const fromAccName = (
          accountNameMap.get(tx.accountId) ?? tx.accountName
        ).toLowerCase();
        const toAccName = (
          accountNameMap.get(tx.toAccountId) ?? tx.toAccountName
        ).toLowerCase();
        const tagsJoined = (tx.tags ?? [])
          .map((t) => `#${t.toLowerCase()}`)
          .join(' ');
        const matches =
          tx.description.toLowerCase().includes(queryLower) ||
          tx.notes.toLowerCase().includes(queryLower) ||
          catName.includes(queryLower) ||
          fromAccName.includes(queryLower) ||
          toAccName.includes(queryLower) ||
          tagsJoined.includes(queryLower);
        if (!matches) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':
          return a.date.localeCompare(b.date);
        case 'amount-desc':
          return b.amount - a.amount;
        case 'amount-asc':
          return a.amount - b.amount;
        case 'date-desc':
        default: {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
        }
      }
    });
    return sorted;
  }, [
    transactions,
    allTime,
    periodBounds,
    typeFilter,
    categoryFilter,
    activeTagKey,
    searchQuery,
    sortBy,
    categoryNameMap,
    accountNameMap,
  ]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfer = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'transfer') transfer += tx.amount;
    }
    return { income, expense, transfer, net: income - expense };
  }, [filteredTransactions]);

  const activeProjectDateSpan = useMemo(() => {
    if (activeTagKey === 'all' || filteredTransactions.length === 0) return null;
    let minDate = filteredTransactions[0].date;
    let maxDate = filteredTransactions[0].date;
    for (const tx of filteredTransactions) {
      if (tx.date < minDate) minDate = tx.date;
      if (tx.date > maxDate) maxDate = tx.date;
    }
    return minDate === maxDate
      ? formatShortDate(minDate)
      : `${formatShortDate(minDate)} – ${formatShortDate(maxDate)}`;
  }, [activeTagKey, filteredTransactions]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    activeTagKey !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setTagFilter('all');
    onChangeTypeFilter('all');
    onChangeCategoryFilter('all');
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B645C] mb-1">
            Libro mayor · {allTime ? 'Todo el historial' : periodBounds.label}
          </p>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[#1C1917]">
            Movimientos
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodNavigator
            period={period}
            onChangePeriod={onChangePeriod}
            allowAllTime
            allTimeActive={allTime}
            onChangeAllTime={setAllTime}
          />
          <button
            type="button"
            onClick={() => onOpenDataTransfer('import')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#1B4D3E]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Importar CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenDataTransfer('export')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
            <span>Exportar</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="surface-card rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Live Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 text-[#8C847A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por descripción, categoría, cuenta, #etiqueta o nota..."
              aria-label="Buscar movimientos"
              className="w-full h-10 pl-10 pr-9 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type Segmented Control */}
          <div className="inline-flex items-center p-1 bg-[#F3EFE8] rounded-lg shrink-0 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'expense', label: 'Gastos' },
                { id: 'income', label: 'Ingresos' },
                { id: 'transfer', label: 'Entre cuentas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChangeTypeFilter(opt.id);
                  if (opt.id === 'transfer') {
                    onChangeCategoryFilter('all');
                  } else if (
                    opt.id !== 'all' &&
                    categoryFilter !== 'all' &&
                    categories.find((c) => c.id === categoryFilter)?.type !==
                      opt.id
                  ) {
                    onChangeCategoryFilter('all');
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === opt.id
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Category Dropdown */}
          <select
            aria-label="Filtrar por categoría"
            value={typeFilter === 'transfer' ? 'all' : categoryFilter}
            onChange={(e) => onChangeCategoryFilter(e.target.value)}
            disabled={typeFilter === 'transfer'}
            className="h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white disabled:opacity-60 rounded-lg text-sm text-[#1C1917] outline-none transition-colors min-w-[170px]"
          >
            <option value="all">
              {typeFilter === 'transfer'
                ? 'Sin categoría (entre cuentas)'
                : 'Todas las categorías'}
            </option>
            {filterableCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          {/* Project / Tag Dropdown */}
          {tagDirectory.length > 0 && (
            <select
              aria-label="Filtrar por etiqueta o proyecto"
              value={activeTagKey}
              onChange={(e) => {
                const next = e.target.value;
                setTagFilter(next);
                if (next !== 'all') {
                  setAllTime(true);
                }
              }}
              className="h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors min-w-[165px]"
            >
              <option value="all">Todas las etiquetas</option>
              {tagDirectory.map((entry) => (
                <option key={entry.tag} value={entry.tag}>
                  #{entry.tag} ({entry.count})
                </option>
              ))}
            </select>
          )}

          {/* Sort Dropdown */}
          <select
            aria-label="Ordenar movimientos"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors min-w-[150px]"
          >
            <option value="date-desc">Más recientes</option>
            <option value="date-asc">Más antiguos</option>
            <option value="amount-desc">Mayor monto</option>
            <option value="amount-asc">Menor monto</option>
          </select>
        </div>

        {/* Clean Unboxed Filter Totals Strip */}
        <div className="pt-3 border-t border-[#F0ECE4] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B645C]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="num-tabular font-medium text-[#1C1917]">
              {filteredTransactions.length}{' '}
              {filteredTransactions.length === 1 ? 'movimiento' : 'movimientos'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ingresos:{' '}
              <span className="num-tabular text-[#166534] font-medium">
                {formatCOP(totals.income)}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Gastos:{' '}
              <span className="num-tabular text-[#B91C1C] font-medium">
                {formatCOP(totals.expense)}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Neto:{' '}
              <span className="num-tabular text-[#1C1917] font-medium">
                {formatCOP(totals.net, { showSign: totals.net !== 0 })}
              </span>
            </span>
            {totals.transfer > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Entre cuentas:{' '}
                  <span className="num-tabular text-[#4B5E6D] font-medium">
                    {formatCOP(totals.transfer)}
                  </span>
                </span>
              </>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {/* Interactive Income vs Expense Balance Bar */}
        {!loading && (totals.income > 0 || totals.expense > 0) && (
          <div className="pt-3 border-t border-[#F0ECE4]">
            <ProportionalBarChart
              activeId={
                typeFilter === 'income' || typeFilter === 'expense'
                  ? typeFilter
                  : null
              }
              segments={[
                {
                  id: 'income',
                  label: 'Ingresos',
                  value: totals.income,
                  color: '#1B4D3E',
                },
                {
                  id: 'expense',
                  label: 'Gastos',
                  value: totals.expense,
                  color: '#C85A4B',
                },
              ]}
              onSelectSegment={(seg) => {
                const next = seg.id as TransactionType;
                onChangeTypeFilter(typeFilter === next ? 'all' : next);
              }}
            />
          </div>
        )}
      </div>

      {/* Project / Tag Summary Banner when a specific #tag is active */}
      {activeTagKey !== 'all' && (
        <div className="surface-card rounded-xl p-4 sm:p-5 border-l-4 border-l-[#1B4D3E]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] mb-1">
                <Hash className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Resumen del proyecto / etiqueta</span>
                {activeProjectDateSpan && (
                  <span className="text-[#8C847A] font-normal">
                    · {activeProjectDateSpan}
                  </span>
                )}
              </div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                #{activeTagKey}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <p className="text-[11px] text-[#6B645C]">Total gastado</p>
                <p className="text-base font-semibold num-tabular text-[#B91C1C]">
                  {formatCOP(totals.expense)}
                </p>
              </div>
              {totals.income > 0 && (
                <div>
                  <p className="text-[11px] text-[#6B645C]">Total ingresado</p>
                  <p className="text-base font-semibold num-tabular text-[#166534]">
                    {formatCOP(totals.income)}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[11px] text-[#6B645C]">Balance neto</p>
                <p className="text-base font-semibold num-tabular text-[#1C1917]">
                  {formatCOP(totals.net, { showSign: totals.net !== 0 })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTagFilter('all')}
                className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Quitar filtro
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-[#F0ECE4]">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="px-6 h-12 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="flex items-center gap-6 flex-1">
                  <div className="h-3.5 w-14 bg-[#EFECE6] rounded" />
                  <div className="h-3.5 w-48 bg-[#EFECE6] rounded" />
                  <div className="h-3.5 w-28 bg-[#F5F2EC] rounded hidden md:block" />
                </div>
                <div className="h-3.5 w-24 bg-[#EFECE6] rounded" />
              </div>
            ))}
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="px-6 py-14 text-center">
            {hasActiveFilters ? (
              <>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917] mb-2">
                  Sin coincidencias para estos filtros
                </h2>
                <p className="text-sm text-[#6B645C] mb-5">
                  Prueba ajustando el texto de búsqueda, la categoría o el período seleccionado.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 text-sm font-medium text-[#1B4D3E] border border-[#1B4D3E]/30 hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Restablecer filtros
                </button>
              </>
            ) : (
              <>
                <h2 className="font-editorial text-xl font-medium text-[#1C1917] mb-2">
                  No hay movimientos registrados
                </h2>
                <p className="text-sm text-[#6B645C] mb-5">
                  {!allTime
                    ? `Aún no registras ingresos ni gastos en ${periodBounds.label}.`
                    : 'Comienza registrando tu primer ingreso o gasto en pesos colombianos.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenNewTransaction}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Registrar movimiento</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6B645C]">
                  <th className="py-3 pl-6 pr-3 whitespace-nowrap">Fecha</th>
                  <th className="py-3 px-3">Descripción</th>
                  <th className="py-3 px-3 whitespace-nowrap hidden md:table-cell">
                    Categoría
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap hidden sm:table-cell">
                    Tipo
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Monto (COP)
                  </th>
                  <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4] text-sm">
                {filteredTransactions.map((tx) => {
                  const isTransfer = tx.type === 'transfer';
                  const categoryLabel = isTransfer
                    ? 'Entre cuentas'
                    : (categoryNameMap.get(tx.categoryId) ?? tx.categoryName);
                  const accountLabel = tx.accountId
                    ? (accountNameMap.get(tx.accountId) ?? tx.accountName)
                    : '';
                  const toAccountLabel = tx.toAccountId
                    ? (accountNameMap.get(tx.toAccountId) ?? tx.toAccountName)
                    : '';
                  const transferRouteLabel =
                    isTransfer && accountLabel && toAccountLabel
                      ? `${accountLabel} → ${toAccountLabel}`
                      : accountLabel;
                  const typeLabel =
                    tx.type === 'income'
                      ? 'Ingreso'
                      : tx.type === 'transfer'
                        ? 'Entre cuentas'
                        : 'Gasto';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#FAF8F5]/80 transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3 num-tabular text-xs text-[#6B645C] whitespace-nowrap align-top">
                        {formatShortDate(tx.date)}
                      </td>

                      <td className="py-3 px-3 align-top max-w-[320px]">
                        <p className="font-medium text-[#1C1917] leading-snug">
                          {tx.description}
                        </p>
                        {tx.notes && (
                          <p className="text-xs text-[#8C847A] mt-0.5 line-clamp-1">
                            {tx.notes}
                          </p>
                        )}
                        {tx.tags && tx.tags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                            {tx.tags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => {
                                  setTagFilter(tag);
                                  setAllTime(true);
                                }}
                                className={`text-xs font-medium transition-colors cursor-pointer ${
                                  activeTagKey.toLowerCase() ===
                                  tag.toLowerCase()
                                    ? 'text-[#1B4D3E] underline underline-offset-2'
                                    : 'text-[#1B4D3E]/85 hover:text-[#1B4D3E] hover:underline underline-offset-2'
                                }`}
                              >
                                #{tag}
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="text-xs text-[#6B645C] mt-0.5 md:hidden">
                          {isTransfer ? (
                            <>
                              <span>{transferRouteLabel || 'Entre cuentas'}</span>
                              <span aria-hidden="true"> · </span>
                              <span>Entre cuentas</span>
                            </>
                          ) : (
                            <>
                              <span>{categoryLabel}</span>
                              {accountLabel && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>{accountLabel}</span>
                                </>
                              )}
                              <span aria-hidden="true"> · </span>
                              <span>{typeLabel}</span>
                            </>
                          )}
                        </p>
                      </td>

                      <td className="py-3 px-3 text-sm text-[#6B645C] whitespace-nowrap hidden md:table-cell align-top">
                        <span>{categoryLabel}</span>
                        {(isTransfer ? transferRouteLabel : accountLabel) && (
                          <span className="block text-xs text-[#8C847A] mt-0.5">
                            {isTransfer ? transferRouteLabel : accountLabel}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-xs text-[#6B645C] whitespace-nowrap hidden sm:table-cell align-top">
                        {typeLabel}
                      </td>

                      <td
                        className={`py-3 px-3 text-right num-tabular font-medium whitespace-nowrap align-top ${
                          tx.type === 'income'
                            ? 'text-[#166534]'
                            : tx.type === 'transfer'
                              ? 'text-[#4B5E6D]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatCOP(tx.amount, { type: tx.type })}
                      </td>

                      <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            aria-label={`Editar ${tx.description}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteTransaction(tx)}
                            aria-label={`Eliminar ${tx.description}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
