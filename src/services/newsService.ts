import { auth } from '../lib/firebase';
import type { Debt, FinancialAccount } from '../types/finance';
import type {
  EconomicNewsBriefing,
  NewsPortfolioAccountInput,
  NewsPortfolioContext,
} from '../types/news';
import {
  computePortfolioConsolidation,
  getTodayDateKey,
  resolveAccountConsolidationGroup,
  resolveAccountLiveValuation,
} from '../utils/format';
import { apiUrl } from '../utils/apiBase';
import { extractApiResponseMessage } from '../utils/apiResponse';
import type { BinancePriceMap } from './binanceService';

const NEWS_CACHE_PREFIX = 'caudal_news_briefing_v1:';
const LOCAL_CACHE_FRESH_MS = 4 * 60 * 60 * 1000; // 4 hours
const NEWS_FETCH_TIMEOUT_MS = 55_000;

export function buildNewsPortfolioContext(params: {
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
}): NewsPortfolioContext {
  const { accounts, debts, usdToCopRate, binancePrices } = params;
  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );
  const totalAssets = consolidation.totalAssetsCOP;

  const accountInputs: NewsPortfolioAccountInput[] = accounts
    .slice(0, 20)
    .map((acc) => {
      const val = resolveAccountLiveValuation(acc, usdToCopRate, binancePrices);
      const isLiability = acc.kind === 'credit_card' || acc.kind === 'loan';
      const sharePct =
        !isLiability && totalAssets > 0
          ? Math.round((val.valueCOP / totalAssets) * 100)
          : 0;
      return {
        name: acc.name,
        institution: acc.institution,
        kind: acc.kind,
        consolidationGroup: resolveAccountConsolidationGroup(acc),
        currency: acc.currency,
        annualRate: acc.annualRate || 0,
        cryptoSymbol: acc.cryptoSymbol || '',
        sharePct,
      };
    });

  return {
    todayDate: getTodayDateKey(),
    usdToCopRate,
    ahorroPct:
      totalAssets > 0
        ? Math.round((consolidation.ahorroCOP / totalAssets) * 100)
        : 0,
    liquidityPct:
      totalAssets > 0
        ? Math.round((consolidation.liquidityCOP / totalAssets) * 100)
        : 0,
    cryptoPct:
      totalAssets > 0
        ? Math.round((consolidation.cryptoCOP / totalAssets) * 100)
        : 0,
    hasCreditCards: accounts.some((a) => a.kind === 'credit_card'),
    hasLoans: accounts.some((a) => a.kind === 'loan') || debts.some((d) => d.status === 'active'),
    accounts: accountInputs,
  };
}

export function loadCachedNewsBriefing(userId: string): {
  briefing: EconomicNewsBriefing;
  isFresh: boolean;
} | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${NEWS_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EconomicNewsBriefing;
    if (
      !parsed ||
      typeof parsed.headline !== 'string' ||
      !Array.isArray(parsed.articles) ||
      parsed.articles.length === 0
    ) {
      return null;
    }
    const today = getTodayDateKey();
    const ageMs = Date.now() - (parsed.generatedAt || 0);
    const isFresh = parsed.dateKey === today && ageMs >= 0 && ageMs < LOCAL_CACHE_FRESH_MS;
    return { briefing: parsed, isFresh };
  } catch {
    return null;
  }
}

export function saveCachedNewsBriefing(
  userId: string,
  briefing: EconomicNewsBriefing,
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${NEWS_CACHE_PREFIX}${userId}`,
      JSON.stringify(briefing),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchEconomicNewsBriefing(
  portfolio: NewsPortfolioContext,
  forceRefresh = false,
  excludeUrls: string[] = [],
): Promise<{ briefing: EconomicNewsBriefing; fromCache: boolean }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }

  const idToken = await currentUser.getIdToken();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), NEWS_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(apiUrl('/api/news/briefing'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        portfolio,
        forceRefresh,
        excludeUrls: excludeUrls.slice(0, 120),
      }),
      signal: controller.signal,
    });

    const payload = (await res.json().catch(() => ({}))) as {
      briefing?: EconomicNewsBriefing;
      fromCache?: boolean;
      error?: unknown;
    };

    if (!res.ok || !payload.briefing) {
      const fallback =
        res.status === 503
          ? 'El servicio de noticias económicas está con alta demanda temporal. Intenta de nuevo en unos segundos.'
          : 'No se pudieron cargar las noticias económicas en este momento.';
      throw new Error(extractApiResponseMessage(payload, res.status, fallback));
    }

    return {
      briefing: payload.briefing,
      fromCache: Boolean(payload.fromCache),
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La búsqueda de noticias tardó demasiado. Intenta actualizar nuevamente en unos segundos.',
      );
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('No pudimos conectar con el servidor de noticias.');
  } finally {
    window.clearTimeout(timer);
  }
}
