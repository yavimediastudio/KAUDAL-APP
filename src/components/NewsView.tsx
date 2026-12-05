import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchBinanceTickersSnapshot,
  type BinancePriceMap,
  type BinanceUsdtCopQuote,
} from '../services/binanceService';
import {
  buildNewsPortfolioContext,
  fetchEconomicNewsBriefing,
  loadCachedNewsBriefing,
  saveCachedNewsBriefing,
} from '../services/newsService';
import type { Debt, FinancialAccount } from '../types/finance';
import {
  NEWS_TOPIC_META,
  type EconomicNewsArticle,
  type EconomicNewsBriefing,
  type NewsImpactStance,
  type NewsPortfolioImpact,
  type NewsTopic,
} from '../types/news';
import {
  formatCOP,
  formatCryptoUnitPriceUSD,
  formatPercentChange24h,
  isLiveCryptoAccount,
} from '../utils/format';

interface NewsViewProps {
  userId: string;
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  binancePrices: BinancePriceMap;
  accountsLoading: boolean;
  onNavigateAccounts: () => void;
  onOpenNewAccount: () => void;
  onAskAnalyst: (prompt: string) => void;
}

type NewsFilterTopic = 'all' | NewsTopic;

const TOPIC_TABS: Array<{ id: NewsFilterTopic; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'colombia', label: 'Colombia' },
  { id: 'crypto', label: 'Cripto' },
  { id: 'us_markets', label: 'Bolsa y ETFs' },
  { id: 'global_macro', label: 'Macro global' },
];

const BENCHMARK_CRYPTOS = ['BTC', 'ETH', 'SOL'];

function getStanceMeta(stance: NewsImpactStance): {
  label: string;
  textClass: string;
} {
  switch (stance) {
    case 'positive':
      return { label: 'Favorable', textClass: 'text-[#166534]' };
    case 'watch':
      return { label: 'Vigilar', textClass: 'text-[#8C5B1B]' };
    default:
      return { label: 'Informativo', textClass: 'text-[#6B645C]' };
  }
}

function formatUpdatedTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (isToday) {
    return `Actualizado hoy · ${timeStr}`;
  }
  const dayStr = date.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
  });
  return `Actualizado ${dayStr} · ${timeStr}`;
}

export function NewsView({
  userId,
  accounts,
  debts,
  usdToCopRate,
  usdtCopQuote,
  binancePrices,
  accountsLoading,
  onNavigateAccounts,
  onOpenNewAccount,
  onAskAnalyst,
}: NewsViewProps) {
  const [briefing, setBriefing] = useState<EconomicNewsBriefing | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [topicFilter, setTopicFilter] = useState<NewsFilterTopic>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyMyAccounts, setOnlyMyAccounts] = useState(false);

  const [benchmarkTickers, setBenchmarkTickers] = useState<BinancePriceMap>({});
  const fetchedInitialRef = useRef<string | null>(null);
  const seenArticleUrlsRef = useRef<Set<string>>(new Set());
  const articlesSectionRef = useRef<HTMLElement | null>(null);

  const registerSeenArticles = useCallback((nextBriefing: EconomicNewsBriefing) => {
    for (const art of nextBriefing.articles) {
      if (art.sourceUrl) {
        seenArticleUrlsRef.current.add(art.sourceUrl);
      }
    }
    // Keep the last ~96 seen URLs so the feed stays fresh across many rounds
    if (seenArticleUrlsRef.current.size > 96) {
      const recent = Array.from(seenArticleUrlsRef.current).slice(-96);
      seenArticleUrlsRef.current = new Set(recent);
    }
  }, []);

  // Build portfolio context for personalized impact analysis
  const portfolioContext = useMemo(
    () =>
      buildNewsPortfolioContext({
        accounts,
        debts,
        usdToCopRate,
        binancePrices,
      }),
    [accounts, debts, usdToCopRate, binancePrices],
  );

  // Keep latest portfolio context in a ref so manual refresh always uses fresh data
  const portfolioRef = useRef(portfolioContext);
  portfolioRef.current = portfolioContext;

  // Fetch live Binance benchmarks (BTC, ETH, SOL) if not already in binancePrices
  useEffect(() => {
    const missingBenchmarks = BENCHMARK_CRYPTOS.filter(
      (sym) => !binancePrices[sym],
    );
    if (missingBenchmarks.length === 0) return;

    let cancelled = false;
    void fetchBinanceTickersSnapshot(missingBenchmarks)
      .then((res) => {
        if (!cancelled && res.tickers) {
          setBenchmarkTickers((prev) => ({ ...prev, ...res.tickers }));
        }
      })
      .catch(() => {
        // Non-blocking reference strip
      });

    return () => {
      cancelled = true;
    };
  }, [binancePrices]);

  const loadBriefing = useCallback(
    async (
      forceRefresh: boolean,
      options?: { excludeSeen?: boolean; scrollToArticles?: boolean },
    ) => {
      if (!userId) return;
      const excludeSeen = options?.excludeSeen ?? false;
      const scrollToArticles = options?.scrollToArticles ?? false;

      setError(null);
      if (briefing) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const excludeUrls = excludeSeen
          ? Array.from(seenArticleUrlsRef.current)
          : [];
        const result = await fetchEconomicNewsBriefing(
          portfolioRef.current,
          forceRefresh,
          excludeUrls,
        );
        setBriefing(result.briefing);
        registerSeenArticles(result.briefing);
        saveCachedNewsBriefing(userId, result.briefing);

        if (scrollToArticles && articlesSectionRef.current) {
          articlesSectionRef.current.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar el resumen económico en este momento.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId, briefing, registerSeenArticles],
  );

  // Hydrate from today's local cache immediately, then fetch if missing or stale
  useEffect(() => {
    if (!userId || accountsLoading) return;
    if (fetchedInitialRef.current === userId) return;
    fetchedInitialRef.current = userId;

    const cached = loadCachedNewsBriefing(userId);
    if (cached) {
      setBriefing(cached.briefing);
      registerSeenArticles(cached.briefing);
      if (cached.isFresh) {
        return;
      }
    }

    setError(null);
    if (cached) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    let cancelled = false;
    let finished = false;
    void fetchEconomicNewsBriefing(portfolioRef.current, false)
      .then((res) => {
        if (cancelled) return;
        finished = true;
        setBriefing(res.briefing);
        registerSeenArticles(res.briefing);
        saveCachedNewsBriefing(userId, res.briefing);
      })
      .catch((err) => {
        if (cancelled) return;
        finished = true;
        setError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar el resumen económico en este momento.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      cancelled = true;
      if (!finished) {
        fetchedInitialRef.current = null;
      }
    };
  }, [userId, accountsLoading, registerSeenArticles]);

  // Live market strip items: USDT/COP + BTC + ETH + user's top crypto (or SOL)
  const liveMarketItems = useMemo(() => {
    const mergedTickers: BinancePriceMap = {
      ...benchmarkTickers,
      ...binancePrices,
    };

    const userCryptoSymbols = Array.from(
      new Set(
        accounts
          .filter((a) => isLiveCryptoAccount(a))
          .map((a) => a.cryptoSymbol.toUpperCase())
          .filter((s) => s !== 'USDT' && s !== 'USDC'),
      ),
    );

    const displaySymbols: string[] = [];
    for (const sym of [...userCryptoSymbols, ...BENCHMARK_CRYPTOS]) {
      if (!displaySymbols.includes(sym)) {
        displaySymbols.push(sym);
      }
      if (displaySymbols.length >= 3) break;
    }

    const items: Array<{
      id: string;
      label: string;
      sublabel: string;
      value: string;
      changePct: number | null;
    }> = [
      {
        id: 'usdt-cop',
        label: 'Dólar (USDT/COP)',
        sublabel:
          usdtCopQuote?.source === 'binance_spot'
            ? 'Binance Spot en vivo'
            : usdtCopQuote?.source === 'binance_p2p'
              ? 'Binance P2P en vivo'
              : 'Tasa configurada',
        value: formatCOP(usdToCopRate),
        changePct:
          usdtCopQuote && usdtCopQuote.source === 'binance_spot'
            ? usdtCopQuote.change24hPct
            : null,
      },
    ];

    for (const sym of displaySymbols) {
      const ticker = mergedTickers[sym];
      const isOwned = userCryptoSymbols.includes(sym);
      items.push({
        id: `crypto-${sym}`,
        label: `${sym} / USD`,
        sublabel: isOwned ? 'En tu portafolio · Binance' : 'Referencia Binance',
        value: ticker ? formatCryptoUnitPriceUSD(ticker.priceUSD) : '—',
        changePct: ticker ? ticker.change24hPct : null,
      });
    }

    return items;
  }, [accounts, binancePrices, benchmarkTickers, usdToCopRate, usdtCopQuote]);

  const topicCounts = useMemo(() => {
    const counts: Record<NewsFilterTopic, number> = {
      all: 0,
      colombia: 0,
      crypto: 0,
      us_markets: 0,
      global_macro: 0,
    };
    if (!briefing) return counts;
    counts.all = briefing.articles.length;
    for (const art of briefing.articles) {
      counts[art.topic] = (counts[art.topic] ?? 0) + 1;
    }
    return counts;
  }, [briefing]);

  const accountsImpactedArticleCount = useMemo(() => {
    if (!briefing) return 0;
    return briefing.articles.filter((a) => a.relatedAccountNames.length > 0)
      .length;
  }, [briefing]);

  const filteredArticles = useMemo(() => {
    if (!briefing) return [];
    const q = searchQuery.trim().toLowerCase();
    return briefing.articles.filter((art) => {
      if (topicFilter !== 'all' && art.topic !== topicFilter) return false;
      if (onlyMyAccounts && art.relatedAccountNames.length === 0) return false;
      if (q) {
        const haystack =
          `${art.title} ${art.summary} ${art.investmentTakeaway} ${art.sourceName} ${art.relatedAccountNames.join(' ')} ${NEWS_TOPIC_META[art.topic].label}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [briefing, topicFilter, onlyMyAccounts, searchQuery]);

  const hasActiveFilters =
    topicFilter !== 'all' || onlyMyAccounts || searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setTopicFilter('all');
    setOnlyMyAccounts(false);
    setSearchQuery('');
  };

  const handleAnalyzeArticle = (article: EconomicNewsArticle) => {
    const relatedNote =
      article.relatedAccountNames.length > 0
        ? ` (relacionada con: ${article.relatedAccountNames.join(', ')})`
        : '';
    onAskAnalyst(
      `Analiza cómo impacta en mis cuentas e inversiones esta noticia de hoy${relatedNote}: "${article.title}". Resumen: ${article.summary}. ¿Qué debería tener en cuenta o ajustar con mi portafolio actual?`,
    );
  };

  const handleAnalyzeImpact = (impact: NewsPortfolioImpact) => {
    onAskAnalyst(
      `Respecto al panorama económico de hoy sobre "${impact.accountName}" (${impact.categoryLabel}): ${impact.summary} ¿Qué estrategia práctica me recomiendas considerar según mis números actuales?`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-[34px] font-medium tracking-tight text-[#1C1917] leading-tight">
            Noticias y mercados
          </h1>
          <p className="text-sm text-[#6B645C] mt-1">
            Resumen económico diario de Colombia, cripto, bolsa y macro conectado con tus cuentas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {briefing && (
            <span className="num-tabular text-xs text-[#8C847A] whitespace-nowrap">
              {formatUpdatedTimestamp(briefing.generatedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              void loadBriefing(true);
            }}
            disabled={loading || refreshing}
            className="h-10 px-4 bg-[#1B4D3E] hover:bg-[#143D31] text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {loading || refreshing ? 'Actualizando...' : 'Actualizar noticias'}
            </span>
          </button>
        </div>
      </header>

      {/* Live Market Reference Strip (Real Binance Live Data) */}
      <section
        aria-label="Referencias en vivo del mercado"
        className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#F0ECE4]">
          {liveMarketItems.map((item) => {
            const positive = item.changePct !== null && item.changePct > 0.005;
            const negative = item.changePct !== null && item.changePct < -0.005;
            return (
              <div key={item.id} className="px-4 py-3.5 sm:px-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#6B645C] truncate">
                    {item.label}
                  </p>
                  {item.changePct !== null && (
                    <span
                      className={`num-tabular text-xs font-medium inline-flex items-center gap-0.5 whitespace-nowrap ${
                        positive
                          ? 'text-[#166534]'
                          : negative
                            ? 'text-[#B91C1C]'
                            : 'text-[#8C847A]'
                      }`}
                    >
                      {positive ? (
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      ) : negative ? (
                        <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Minus className="w-3 h-3" aria-hidden="true" />
                      )}
                      {formatPercentChange24h(item.changePct)}
                    </span>
                  )}
                </div>
                <p className="num-tabular text-lg font-semibold text-[#1C1917] mt-1">
                  {item.value}
                </p>
                <p className="text-[11px] text-[#8C847A] mt-0.5 truncate">
                  {item.sublabel}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Error Recovery Banner */}
      {error && (
        <div
          role="alert"
          className="bg-white border border-[#B91C1C]/35 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="w-4 h-4 text-[#B91C1C] mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-[#1C1917]">
                No se pudo actualizar el resumen económico
              </p>
              <p className="text-xs text-[#6B645C] mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadBriefing(true);
            }}
            disabled={loading || refreshing}
            className="h-9 px-3.5 border border-[#E5DFD5] hover:bg-[#FAF8F5] text-xs font-medium text-[#1C1917] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !briefing && (
        <div className="space-y-6" aria-busy="true" aria-label="Cargando noticias económicas">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-4 animate-pulse">
              <div className="h-3 w-40 bg-[#EFECE6] rounded" />
              <div className="h-7 w-11/12 bg-[#EFECE6] rounded" />
              <div className="space-y-2.5 pt-2">
                <div className="h-4 w-full bg-[#F5F2EC] rounded" />
                <div className="h-4 w-5/6 bg-[#F5F2EC] rounded" />
                <div className="h-4 w-4/6 bg-[#F5F2EC] rounded" />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#F0ECE4]">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="space-y-1.5">
                    <div className="h-3 w-24 bg-[#F5F2EC] rounded" />
                    <div className="h-5 w-20 bg-[#EFECE6] rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="lg:col-span-5 bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-4 animate-pulse">
              <div className="h-5 w-48 bg-[#EFECE6] rounded" />
              {[0, 1, 2].map((k) => (
                <div key={k} className="pt-3 border-t border-[#F0ECE4] space-y-2">
                  <div className="h-3.5 w-36 bg-[#EFECE6] rounded" />
                  <div className="h-4 w-full bg-[#F5F2EC] rounded" />
                  <div className="h-3 w-3/4 bg-[#F5F2EC] rounded" />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((k) => (
              <div
                key={k}
                className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-3 animate-pulse"
              >
                <div className="h-3 w-44 bg-[#F5F2EC] rounded" />
                <div className="h-5 w-11/12 bg-[#EFECE6] rounded" />
                <div className="h-4 w-full bg-[#F5F2EC] rounded" />
                <div className="h-4 w-4/5 bg-[#F5F2EC] rounded" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Populated Briefing Content */}
      {briefing && (
        <>
          {/* Focal Anchor: Daily Executive Summary + Direct Impact on User Accounts */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left: Daily Market Summary */}
            <article className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6B645C]">
                  <span className="font-medium text-[#1B4D3E]">
                    Resumen diario
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{briefing.marketMoodLabel}</span>
                </div>

                <h2 className="font-editorial text-2xl sm:text-[26px] font-medium text-[#1C1917] leading-snug">
                  {briefing.headline}
                </h2>

                {briefing.summaryBullets.length > 0 && (
                  <ol className="space-y-2.5 pt-1">
                    {briefing.summaryBullets.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 text-sm text-[#1C1917]/90 leading-relaxed"
                      >
                        <span className="num-tabular text-xs font-medium text-[#8C847A] mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Grounded Macro Highlights Grid */}
              {briefing.macroHighlights.length > 0 && (
                <div className="pt-4 border-t border-[#F0ECE4] grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {briefing.macroHighlights.map((item, idx) => (
                    <div key={idx} className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs text-[#6B645C] truncate">
                          {item.label}
                        </p>
                        <span
                          className={`num-tabular text-sm font-semibold whitespace-nowrap inline-flex items-center gap-0.5 ${
                            item.trend === 'up'
                              ? 'text-[#166534]'
                              : item.trend === 'down'
                                ? 'text-[#B91C1C]'
                                : 'text-[#1C1917]'
                          }`}
                        >
                          {item.trend === 'up' && (
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {item.trend === 'down' && (
                            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {item.value}
                        </span>
                      </div>
                      {item.note && (
                        <p className="text-xs text-[#8C847A] mt-0.5 leading-snug">
                          {item.note}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Right: Impact on User's Actual Accounts */}
            <aside className="lg:col-span-5 bg-white border border-[#E5DFD5] rounded-xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
                      Impacto en tus cuentas hoy
                    </h2>
                    <p className="text-xs text-[#6B645C] mt-0.5">
                      {accounts.length > 0
                        ? `Cruzado con ${accounts.length} ${accounts.length === 1 ? 'producto registrado' : 'productos registrados'}`
                        : 'Guía general para ahorro e inversión'}
                    </p>
                  </div>

                  {accounts.length > 0 ? (
                    <button
                      type="button"
                      onClick={onNavigateAccounts}
                      className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Ver cuentas</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenNewAccount}
                      className="h-8 px-2.5 border border-[#E5DFD5] hover:bg-[#FAF8F5] rounded-md text-xs font-medium text-[#1B4D3E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Crear cuenta</span>
                    </button>
                  )}
                </div>

                {briefing.portfolioImpacts.length > 0 ? (
                  <div className="divide-y divide-[#F0ECE4]">
                    {briefing.portfolioImpacts.map((impact) => {
                      const stanceMeta = getStanceMeta(impact.stance);
                      return (
                        <div
                          key={impact.id}
                          className="py-3.5 first:pt-1 last:pb-0 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-semibold text-[#1C1917]">
                              {impact.accountName}
                            </span>
                            <span className="text-[#8C847A]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#6B645C]">
                              {impact.categoryLabel}
                            </span>
                            <span className="text-[#8C847A]" aria-hidden="true">
                              ·
                            </span>
                            <span className={`font-medium ${stanceMeta.textClass}`}>
                              {stanceMeta.label}
                            </span>
                          </div>
                          <p className="text-xs text-[#1C1917]/90 leading-relaxed">
                            {impact.summary}
                          </p>
                          {impact.actionHint && (
                            <p className="text-xs text-[#6B645C] leading-snug">
                              {impact.actionHint}
                            </p>
                          )}
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => handleAnalyzeImpact(impact)}
                              className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                              <span>Profundizar con Analista</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-[#6B645C] pt-2">
                    Agrega tus cajitas, cuentas o criptomonedas para ver cómo las noticias del día afectan directamente cada producto.
                  </p>
                )}
              </div>
            </aside>
          </section>

          {/* Filter Bar: 4 Topics + Search + "Only My Accounts" */}
          <section
            ref={articlesSectionRef}
            aria-label="Filtros de noticias económicas"
            className="space-y-3 scroll-mt-6"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Segmented Topic Control */}
              <div className="inline-flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-lg overflow-x-auto max-w-full">
                {TOPIC_TABS.map((tab) => {
                  const active = topicFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTopicFilter(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-white text-[#1C1917] shadow-xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="num-tabular text-[11px] text-[#8C847A]">
                        {topicCounts[tab.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search + My Accounts Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {accountsImpactedArticleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setOnlyMyAccounts((prev) => !prev)}
                    aria-pressed={onlyMyAccounts}
                    className={`h-9 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      onlyMyAccounts
                        ? 'bg-[#1B4D3E] border-[#1B4D3E] text-white'
                        : 'bg-white border-[#E5DFD5] text-[#1C1917] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    Solo mis cuentas ({accountsImpactedArticleCount})
                  </button>
                )}

                <div className="relative flex items-center sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-[#8C847A] absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar dólar, Nu, BTC, FED..."
                    aria-label="Buscar en las noticias de hoy"
                    className="w-full h-9 pl-8 pr-8 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-xs text-[#1C1917] placeholder:text-[#8C847A] outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 h-5 w-5 inline-flex items-center justify-center rounded text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Filtered Articles Grid */}
            {filteredArticles.length === 0 ? (
              <div className="bg-white border border-[#E5DFD5] rounded-xl px-6 py-10 text-center space-y-2.5">
                <p className="text-sm text-[#6B645C]">
                  No hay noticias en este resumen que coincidan con los filtros seleccionados.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Mostrar todas las noticias de hoy
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredArticles.map((article) => {
                  const topicMeta = NEWS_TOPIC_META[article.topic];
                  const stanceMeta = getStanceMeta(article.stance);

                  return (
                    <article
                      key={article.id}
                      className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#D5CCBF] transition-colors"
                    >
                      <div className="space-y-2.5">
                        {/* Clean Unboxed Metadata Line */}
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6B645C]">
                          <span className="font-medium text-[#1C1917]">
                            {topicMeta.shortLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{article.sourceName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{article.publishedLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-medium ${stanceMeta.textClass}`}>
                            {stanceMeta.label}
                          </span>
                        </div>

                        <h3 className="font-editorial text-lg font-medium text-[#1C1917] leading-snug">
                          {article.title}
                        </h3>

                        <p className="text-sm text-[#6B645C] leading-relaxed">
                          {article.summary}
                        </p>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-[#F0ECE4]">
                        {article.investmentTakeaway && (
                          <div className="space-y-1">
                            <p className="text-[11px] font-medium text-[#8C847A]">
                              Impacto para invertir
                              {article.relatedAccountNames.length > 0 && (
                                <span className="text-[#1B4D3E]">
                                  {' · '}
                                  {article.relatedAccountNames.join(', ')}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#1C1917] leading-relaxed">
                              {article.investmentTakeaway}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          {article.sourceUrl ? (
                            <a
                              href={article.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-medium text-[#6B645C] hover:text-[#1C1917] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <span>Leer fuente</span>
                              <ExternalLink
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <span className="text-xs text-[#8C847A]">
                              Fuente: {article.sourceName}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => handleAnalyzeArticle(article)}
                            className="h-8 px-2.5 rounded-md text-xs font-medium text-[#1B4D3E] hover:bg-[#1B4D3E]/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Analizar con IA</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* End-of-Reading Refresh Bar */}
            {filteredArticles.length > 0 && (
              <div className="bg-[#FAF8F5] border border-[#E5DFD5] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[#1C1917]">
                    ¿Terminaste de leer estas noticias?
                  </p>
                  <p className="text-xs text-[#6B645C]">
                    Refresca para traer otra tanda de titulares económicos recientes sin repetir los que acabas de ver.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void loadBriefing(true, {
                      excludeSeen: true,
                      scrollToArticles: true,
                    });
                  }}
                  disabled={loading || refreshing}
                  className="h-10 px-4 bg-[#1B4D3E] hover:bg-[#143D31] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {refreshing
                      ? 'Cargando nuevas noticias...'
                      : 'Refrescar con otras noticias'}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Verified Web Sources Footer */}
          <footer className="bg-white border border-[#E5DFD5] rounded-xl px-5 py-4 space-y-2.5">
            {briefing.sources.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#1C1917]">
                  Fuentes consultadas hoy en la web
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#6B645C]">
                  {briefing.sources.map((src, idx) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#1B4D3E] hover:underline underline-offset-2 inline-flex items-center gap-1 transition-colors max-w-[260px] truncate"
                    >
                      <span className="truncate">
                        {idx + 1}. {src.title}
                      </span>
                      <ExternalLink
                        className="w-3 h-3 shrink-0 opacity-70"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11px] text-[#8C847A] leading-relaxed">
              Información económica de carácter educativo e informativo basada en fuentes públicas en vivo. No constituye recomendación ni asesoría financiera vinculante.
            </p>
          </footer>
        </>
      )}
    </div>
  );
}
