import { Check, Plus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CRYPTO_CATALOG,
  CRYPTO_CATEGORIES,
  ETF_CATALOG,
  ETF_CATEGORIES,
  normalizeCatalogSearch,
  type CryptoCatalogItem,
  type EtfCatalogItem,
} from '../data/assetCatalog';
import type { BinancePriceMap } from '../services/binanceService';
import { formatCryptoUnitPriceUSD } from '../utils/format';

interface CryptoPickerProps {
  mode: 'crypto';
  selectedSymbol: string;
  binancePrices?: BinancePriceMap;
  onSelectCrypto: (item: CryptoCatalogItem) => void;
  onSelectCustomSymbol?: (symbol: string) => void;
}

interface EtfPickerProps {
  mode: 'etf';
  selectedTicker: string;
  onSelectEtf: (item: EtfCatalogItem) => void;
  onSelectCustomTicker?: (ticker: string) => void;
}

type AssetCatalogPickerProps = CryptoPickerProps | EtfPickerProps;

type FilterTab = 'popular' | 'all' | string;

export function AssetCatalogPicker(props: AssetCatalogPickerProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('popular');

  const normalizedQuery = normalizeCatalogSearch(query);
  const cleanedCustomCode = query
    .trim()
    .toUpperCase()
    .replace(props.mode === 'crypto' ? /[^A-Z0-9]/g : /[^A-Z0-9.\-]/g, '')
    .slice(0, 12);

  const categories =
    props.mode === 'crypto' ? CRYPTO_CATEGORIES : ETF_CATEGORIES;
  const totalCount =
    props.mode === 'crypto' ? CRYPTO_CATALOG.length : ETF_CATALOG.length;

  const filteredCrypto = useMemo(() => {
    if (props.mode !== 'crypto') return [];
    if (normalizedQuery) {
      return CRYPTO_CATALOG.filter((item) => {
        const sym = item.symbol.toLowerCase();
        const name = normalizeCatalogSearch(item.name);
        const cat = normalizeCatalogSearch(item.category);
        const aliasMatch = item.aliases?.some((a) =>
          normalizeCatalogSearch(a).includes(normalizedQuery),
        );
        return (
          sym.includes(normalizedQuery) ||
          name.includes(normalizedQuery) ||
          cat.includes(normalizedQuery) ||
          Boolean(aliasMatch)
        );
      }).sort((a, b) => {
        const aExact = a.symbol.toLowerCase() === normalizedQuery ? 0 : 1;
        const bExact = b.symbol.toLowerCase() === normalizedQuery ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = a.symbol.toLowerCase().startsWith(normalizedQuery)
          ? 0
          : 1;
        const bStarts = b.symbol.toLowerCase().startsWith(normalizedQuery)
          ? 0
          : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return Number(Boolean(b.popular)) - Number(Boolean(a.popular));
      });
    }
    if (activeTab === 'popular') {
      return CRYPTO_CATALOG.filter((item) => item.popular);
    }
    if (activeTab === 'all') {
      return CRYPTO_CATALOG;
    }
    return CRYPTO_CATALOG.filter((item) => item.category === activeTab);
  }, [props.mode, normalizedQuery, activeTab]);

  const filteredEtfs = useMemo(() => {
    if (props.mode !== 'etf') return [];
    if (normalizedQuery) {
      return ETF_CATALOG.filter((item) => {
        const ticker = item.ticker.toLowerCase();
        const name = normalizeCatalogSearch(item.name);
        const issuer = normalizeCatalogSearch(item.issuer);
        const cat = normalizeCatalogSearch(item.category);
        const aliasMatch = item.aliases?.some((a) =>
          normalizeCatalogSearch(a).includes(normalizedQuery),
        );
        return (
          ticker.includes(normalizedQuery) ||
          name.includes(normalizedQuery) ||
          issuer.includes(normalizedQuery) ||
          cat.includes(normalizedQuery) ||
          Boolean(aliasMatch)
        );
      }).sort((a, b) => {
        const aExact = a.ticker.toLowerCase() === normalizedQuery ? 0 : 1;
        const bExact = b.ticker.toLowerCase() === normalizedQuery ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = a.ticker.toLowerCase().startsWith(normalizedQuery)
          ? 0
          : 1;
        const bStarts = b.ticker.toLowerCase().startsWith(normalizedQuery)
          ? 0
          : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return Number(Boolean(b.popular)) - Number(Boolean(a.popular));
      });
    }
    if (activeTab === 'popular') {
      return ETF_CATALOG.filter((item) => item.popular);
    }
    if (activeTab === 'all') {
      return ETF_CATALOG;
    }
    return ETF_CATALOG.filter((item) => item.category === activeTab);
  }, [props.mode, normalizedQuery, activeTab]);

  const exactCatalogMatch = useMemo(() => {
    if (!cleanedCustomCode) return true;
    if (props.mode === 'crypto') {
      return CRYPTO_CATALOG.some((c) => c.symbol === cleanedCustomCode);
    }
    return ETF_CATALOG.some((e) => e.ticker === cleanedCustomCode);
  }, [props.mode, cleanedCustomCode]);

  const visibleCount =
    props.mode === 'crypto' ? filteredCrypto.length : filteredEtfs.length;

  return (
    <div className="space-y-2.5">
      {/* Search Bar */}
      <div className="relative flex items-center">
        <Search
          className="w-4 h-4 text-[#8C847A] absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            props.mode === 'crypto'
              ? `Buscar entre ${totalCount} criptomonedas (BTC, Solana, IA, Pepe...)`
              : `Buscar entre ${totalCount} ETFs (VOO, CSPX, S&P 500, oro, bonos...)`
          }
          aria-label={
            props.mode === 'crypto'
              ? 'Buscar criptomoneda en el catálogo'
              : 'Buscar ETF en el catálogo'
          }
          className="w-full h-10 pl-9 pr-20 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs sm:text-sm text-[#1C1917] placeholder:text-[#8C847A] outline-none transition-colors"
        />
        <div className="absolute right-2.5 flex items-center gap-1.5">
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="p-1 rounded text-[#8C847A] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <span className="text-[11px] num-tabular text-[#8C847A] select-none">
            {visibleCount}
          </span>
        </div>
      </div>

      {/* Category Filter Tabs (hidden while actively typing so results span full catalog) */}
      {!normalizedQuery && (
        <div
          className="flex items-center gap-1 overflow-x-auto pb-0.5"
          role="tablist"
          aria-label={
            props.mode === 'crypto'
              ? 'Categorías de criptomonedas'
              : 'Categorías de ETFs'
          }
        >
          {(
            [
              { id: 'popular', label: 'Populares' },
              { id: 'all', label: `Todas (${totalCount})` },
              ...categories.map((cat) => ({ id: cat, label: cat })),
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-white text-[#1B4D3E] border-[#1B4D3E]/40'
                    : 'bg-transparent text-[#6B645C] border-transparent hover:bg-white/70 hover:text-[#1C1917]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Results List */}
      <div className="max-h-[216px] overflow-y-auto bg-white border border-[#E5DFD5] rounded-lg divide-y divide-[#EFEAE1]">
        {props.mode === 'crypto' ? (
          <>
            {filteredCrypto.map((item) => {
              const active =
                props.selectedSymbol.trim().toUpperCase() === item.symbol;
              const liveTicker = props.binancePrices?.[item.symbol];
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => props.onSelectCrypto(item)}
                  className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active ? 'bg-[#1B4D3E]/[0.06]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: item.colorHex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span
                          className={`text-xs num-tabular font-semibold shrink-0 ${
                            active ? 'text-[#1B4D3E]' : 'text-[#1C1917]'
                          }`}
                        >
                          {item.symbol}
                        </span>
                        <span className="text-xs text-[#4A453F] truncate">
                          {item.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8C847A] truncate">
                        {item.category}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {liveTicker && (
                      <span className="text-[11px] num-tabular text-[#6B645C]">
                        {formatCryptoUnitPriceUSD(liveTicker.priceUSD)}
                      </span>
                    )}
                    {active && (
                      <Check
                        className="w-4 h-4 text-[#1B4D3E] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </button>
              );
            })}

            {cleanedCustomCode.length >= 2 &&
              !exactCatalogMatch &&
              props.onSelectCustomSymbol && (
                <button
                  type="button"
                  onClick={() => {
                    props.onSelectCustomSymbol?.(cleanedCustomCode);
                    setQuery('');
                  }}
                  className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 bg-[#FAF8F5] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-[#1B4D3E]">
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Usar símbolo personalizado:{' '}
                      <strong className="num-tabular">{cleanedCustomCode}</strong>
                    </span>
                  </span>
                  <span className="text-[11px] text-[#6B645C] shrink-0">
                    Consultar en Binance
                  </span>
                </button>
              )}

            {filteredCrypto.length === 0 &&
              !(cleanedCustomCode.length >= 2 && props.onSelectCustomSymbol) && (
                <p className="px-3 py-5 text-center text-xs text-[#8C847A]">
                  No encontramos coincidencias. Escribe el símbolo exacto en Binance (ej. BTC, SOL, PEPE).
                </p>
              )}
          </>
        ) : (
          <>
            {filteredEtfs.map((item) => {
              const active =
                props.selectedTicker.trim().toUpperCase() === item.ticker;
              return (
                <button
                  key={item.ticker}
                  type="button"
                  onClick={() => props.onSelectEtf(item)}
                  className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active ? 'bg-[#3F4A73]/[0.07]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: item.colorHex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span
                          className={`text-xs num-tabular font-semibold shrink-0 ${
                            active ? 'text-[#3F4A73]' : 'text-[#1C1917]'
                          }`}
                        >
                          {item.ticker}
                        </span>
                        <span className="text-xs text-[#4A453F] truncate">
                          {item.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8C847A] truncate">
                        {item.issuer} · {item.category}
                        {item.accumulating ? ' · Acumulativo' : ''} ·{' '}
                        {item.defaultCurrency}
                      </p>
                    </div>
                  </div>

                  {active && (
                    <Check
                      className="w-4 h-4 text-[#3F4A73] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {cleanedCustomCode.length >= 2 &&
              !exactCatalogMatch &&
              props.onSelectCustomTicker && (
                <button
                  type="button"
                  onClick={() => {
                    props.onSelectCustomTicker?.(cleanedCustomCode);
                    setQuery('');
                  }}
                  className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 bg-[#FAF8F5] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-[#1B4D3E]">
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Usar ETF personalizado:{' '}
                      <strong className="num-tabular">{cleanedCustomCode}</strong>
                    </span>
                  </span>
                  <span className="text-[11px] text-[#6B645C] shrink-0">
                    Aplicar ticker
                  </span>
                </button>
              )}

            {filteredEtfs.length === 0 &&
              !(cleanedCustomCode.length >= 2 && props.onSelectCustomTicker) && (
                <p className="px-3 py-5 text-center text-xs text-[#8C847A]">
                  No encontramos ese ETF. Escribe el ticker (ej. VOO, CSPX, VWRA) para agregarlo.
                </p>
              )}
          </>
        )}
      </div>
    </div>
  );
}
