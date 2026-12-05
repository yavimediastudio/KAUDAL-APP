import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentResponse,
} from '@google/genai';
import crypto from 'crypto';
import type { Request, Response } from 'express';
import type {
  EconomicNewsArticle,
  EconomicNewsBriefing,
  NewsGroundedSource,
  NewsImpactStance,
  NewsMacroHighlight,
  NewsMacroTrend,
  NewsPortfolioAccountInput,
  NewsPortfolioContext,
  NewsPortfolioImpact,
  NewsTopic,
} from '../src/types/news.ts';
import { verifyFirebaseRequestUser } from './analyst.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENRICH_TIMEOUT_MS = 5_500;
const GEMINI_ENRICH_MAX_WAIT_MS = 7_000;
const FEED_FETCH_TIMEOUT_MS = 7_500;
const BRIEFING_CACHE_TTL_MS = 12 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;

const VALID_STANCES = new Set<NewsImpactStance>(['positive', 'watch', 'neutral']);

interface CachedBriefingEntry {
  briefing: EconomicNewsBriefing;
  expiresAt: number;
}

interface ParsedRssItem {
  topic: NewsTopic;
  title: string;
  description: string;
  link: string;
  sourceName: string;
  pubTimeMs: number;
  publishedLabel: string;
  relevanceBoost: number;
}

interface FeedSourceConfig {
  name: string;
  url: string;
  topic: NewsTopic;
  filterPattern?: RegExp;
  boostPattern?: RegExp;
}

interface TrmSnapshot {
  current: number;
  previous: number | null;
  changePct: number | null;
  validDate: string;
}

interface LiveCryptoBenchmarks {
  btcPrice: number | null;
  btcChange24h: number | null;
  ethPrice: number | null;
  ethChange24h: number | null;
}

const briefingCache = new Map<string, CachedBriefingEntry>();

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: GEMINI_ENRICH_TIMEOUT_MS,
    },
  });
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&lsquo;|&rsquo;/g, "'")
    .replace(/&mdash;|&ndash;/g, '—')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeSafeHttpUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      // Unwrap Bing News redirect links to the direct publisher URL when present
      if (
        parsed.hostname.endsWith('bing.com') &&
        parsed.pathname.includes('/news/apiclick')
      ) {
        const directTarget = parsed.searchParams.get('url');
        if (directTarget) {
          const unwrapped = new URL(directTarget);
          if (unwrapped.protocol === 'https:' || unwrapped.protocol === 'http:') {
            return unwrapped.toString();
          }
        }
      }
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function parseRssTimestamp(raw: string): number {
  const cleaned = decodeHtmlEntities(raw).trim();
  if (!cleaned) return 0;
  // Handle "YYYY-MM-DD HH:mm:ss" used by Investing.com / Valora Analitik
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(cleaned)) {
    const iso = `${cleaned.replace(' ', 'T')}Z`;
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  const direct = Date.parse(cleaned);
  return Number.isFinite(direct) ? direct : 0;
}

function formatRelativePublishedLabel(pubTimeMs: number, nowMs: number): string {
  if (!Number.isFinite(pubTimeMs) || pubTimeMs <= 0) return 'Reciente';
  const diffMs = Math.max(0, nowMs - pubTimeMs);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) {
    return diffMin <= 5 ? 'Hace instantes' : `Hace ${diffMin} min`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? 'Hace 1 h' : `Hace ${diffHours} h`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays <= 7) return `Hace ${diffDays} días`;
  return new Date(pubTimeMs).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
  });
}

function formatCopNumber(value: number, decimals = 0): string {
  return `$ ${new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)}`;
}

function formatUsdCompact(value: number): string {
  return `US$ ${new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: value < 10 ? 2 : 0,
    maximumFractionDigits: value < 10 ? 2 : 0,
  }).format(value)}`;
}

function formatSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2).replace('.', ',')}%`;
}

function sanitizePortfolioContext(raw: unknown): NewsPortfolioContext {
  const obj =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {};

  const now = new Date();
  const fallbackDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayDate =
    typeof obj.todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.todayDate)
      ? obj.todayDate
      : fallbackDate;

  const usdToCopRate =
    typeof obj.usdToCopRate === 'number' &&
    Number.isFinite(obj.usdToCopRate) &&
    obj.usdToCopRate >= 100 &&
    obj.usdToCopRate <= 100_000
      ? Math.round(obj.usdToCopRate)
      : 4000;

  const clampPct = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0, Math.min(100, Math.round(v)))
      : 0;

  const rawAccounts = Array.isArray(obj.accounts) ? obj.accounts : [];
  const accounts: NewsPortfolioAccountInput[] = [];
  for (const item of rawAccounts.slice(0, 20)) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    const name = sanitizeText(rec.name, 60);
    if (!name) continue;
    accounts.push({
      name,
      institution: sanitizeText(rec.institution, 60) || 'Entidad',
      kind: (typeof rec.kind === 'string'
        ? rec.kind
        : 'savings') as NewsPortfolioAccountInput['kind'],
      consolidationGroup: (typeof rec.consolidationGroup === 'string'
        ? rec.consolidationGroup
        : '') as NewsPortfolioAccountInput['consolidationGroup'],
      currency: rec.currency === 'USD' ? 'USD' : 'COP',
      annualRate:
        typeof rec.annualRate === 'number' &&
        Number.isFinite(rec.annualRate) &&
        rec.annualRate >= 0 &&
        rec.annualRate <= 100
          ? Math.round(rec.annualRate * 100) / 100
          : 0,
      cryptoSymbol: sanitizeText(rec.cryptoSymbol, 12).toUpperCase(),
      sharePct: clampPct(rec.sharePct),
    });
  }

  return {
    todayDate,
    usdToCopRate,
    ahorroPct: clampPct(obj.ahorroPct),
    liquidityPct: clampPct(obj.liquidityPct),
    cryptoPct: clampPct(obj.cryptoPct),
    hasCreditCards: Boolean(obj.hasCreditCards),
    hasLoans: Boolean(obj.hasLoans),
    accounts,
  };
}

function buildCacheKey(ctx: NewsPortfolioContext): string {
  const sig = JSON.stringify({
    d: ctx.todayDate,
    a: ctx.accounts.map((acc) => ({
      n: acc.name,
      k: acc.kind,
      c: acc.currency,
      r: acc.annualRate,
      s: acc.cryptoSymbol,
    })),
  });
  return crypto.createHash('sha256').update(sig).digest('hex').slice(0, 24);
}

// ---------------------------------------------------------------------------
// Live Data Fetchers: Direct Financial RSS + Official TRM + Binance Live
// ---------------------------------------------------------------------------

function parsePublisherRss(
  xml: string,
  feed: FeedSourceConfig,
  nowMs: number,
): ParsedRssItem[] {
  const itemBlocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const items: ParsedRssItem[] = [];

  for (const block of itemBlocks) {
    const rawTitleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawLinkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const rawDescMatch = block.match(
      /<description[^>]*>([\s\S]*?)<\/description>/i,
    );
    const rawPubDateMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
    const rawSourceMatch =
      block.match(/<news:Source[^>]*>([\s\S]*?)<\/news:Source>/i) ??
      block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

    if (!rawTitleMatch || !rawLinkMatch) continue;

    const sourceName =
      (rawSourceMatch ? decodeHtmlEntities(rawSourceMatch[1]) : '') ||
      feed.name;

    let title = decodeHtmlEntities(rawTitleMatch[1]);
    if (sourceName) {
      const suffix = ` - ${sourceName}`;
      if (title.endsWith(suffix)) {
        title = title.slice(0, -suffix.length).trim();
      }
    }
    title = title.slice(0, 150);

    const link = sanitizeSafeHttpUrl(decodeHtmlEntities(rawLinkMatch[1]));
    if (!title || title.length < 18 || !link) continue;

    const rawDesc = rawDescMatch ? decodeHtmlEntities(rawDescMatch[1]) : '';
    const description =
      rawDesc.length >= 25 && rawDesc.toLowerCase() !== title.toLowerCase()
        ? rawDesc.slice(0, 280)
        : '';

    const combinedText = `${title} ${description}`;
    if (feed.filterPattern && !feed.filterPattern.test(combinedText)) {
      continue;
    }

    const relevanceBoost =
      feed.boostPattern && feed.boostPattern.test(combinedText) ? 1 : 0;

    const pubTimeMs = rawPubDateMatch
      ? parseRssTimestamp(rawPubDateMatch[1])
      : 0;

    items.push({
      topic: feed.topic,
      title,
      description,
      link,
      sourceName: sourceName.slice(0, 48),
      pubTimeMs,
      publishedLabel: formatRelativePublishedLabel(pubTimeMs, nowMs),
      relevanceBoost,
    });
  }

  return items;
}

async function fetchPublisherFeed(
  feed: FeedSourceConfig,
  nowMs: number,
): Promise<ParsedRssItem[]> {
  try {
    const res = await fetch(feed.url, {
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parsePublisherRss(xml, feed, nowMs);
  } catch {
    return [];
  }
}

async function fetchOfficialTrmColombia(): Promise<TrmSnapshot | null> {
  try {
    const res = await fetch(
      'https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=2',
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      valor?: string;
      vigenciadesde?: string;
    }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const current = Number(rows[0]?.valor);
    if (!Number.isFinite(current) || current < 100) return null;

    const previousRaw = Number(rows[1]?.valor);
    const previous =
      Number.isFinite(previousRaw) && previousRaw >= 100 ? previousRaw : null;
    const changePct =
      previous !== null ? ((current - previous) / previous) * 100 : null;
    const validDate = String(rows[0]?.vigenciadesde ?? '').slice(0, 10);

    return { current, previous, changePct, validDate };
  } catch {
    return null;
  }
}

async function fetchLiveCryptoBenchmarks(): Promise<LiveCryptoBenchmarks> {
  try {
    const encoded = encodeURIComponent(JSON.stringify(['BTCUSDT', 'ETHUSDT']));
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      },
    );
    if (!res.ok) {
      return {
        btcPrice: null,
        btcChange24h: null,
        ethPrice: null,
        ethChange24h: null,
      };
    }
    const rows = (await res.json()) as Array<{
      symbol?: string;
      lastPrice?: string;
      priceChangePercent?: string;
    }>;
    let btcPrice: number | null = null;
    let btcChange24h: number | null = null;
    let ethPrice: number | null = null;
    let ethChange24h: number | null = null;

    for (const row of rows) {
      const price = Number(row.lastPrice);
      const pct = Number(row.priceChangePercent);
      if (row.symbol === 'BTCUSDT' && Number.isFinite(price)) {
        btcPrice = price;
        btcChange24h = Number.isFinite(pct) ? pct : null;
      } else if (row.symbol === 'ETHUSDT' && Number.isFinite(price)) {
        ethPrice = price;
        ethChange24h = Number.isFinite(pct) ? pct : null;
      }
    }

    return { btcPrice, btcChange24h, ethPrice, ethChange24h };
  } catch {
    return {
      btcPrice: null,
      btcChange24h: null,
      ethPrice: null,
      ethChange24h: null,
    };
  }
}

function deduplicateAndSelectItems(
  items: ParsedRssItem[],
  limit: number,
  globalSeenKeys: Set<string>,
  excludedUrls?: Set<string>,
): ParsedRssItem[] {
  const sorted = [...items].sort((a, b) => {
    if (b.relevanceBoost !== a.relevanceBoost) {
      return b.relevanceBoost - a.relevanceBoost;
    }
    return b.pubTimeMs - a.pubTimeMs;
  });

  const selected: ParsedRssItem[] = [];
  const usedSources = new Map<string, number>();

  const trySelect = (skipExcluded: boolean) => {
    for (const item of sorted) {
      if (selected.length >= limit) break;
      if (skipExcluded && excludedUrls && excludedUrls.has(item.link)) {
        continue;
      }

      const normTitle = item.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const key = normTitle.split(' ').slice(0, 6).join(' ');
      if (!key || globalSeenKeys.has(key)) continue;

      const sourceKey = item.sourceName.toLowerCase();
      const sourceCount = usedSources.get(sourceKey) ?? 0;
      if (skipExcluded && sourceCount >= 2 && sorted.length > limit * 2) {
        continue;
      }

      globalSeenKeys.add(key);
      usedSources.set(sourceKey, sourceCount + 1);
      selected.push(item);
    }
  };

  // Pass 1: prioritize brand-new unread articles
  trySelect(true);
  // Pass 2: if a topic ran out of unseen items, gracefully backfill so it never returns empty
  if (selected.length < limit && excludedUrls && excludedUrls.size > 0) {
    trySelect(false);
  }

  return selected;
}

// ---------------------------------------------------------------------------
// Deterministic Portfolio Cross-Referencing & Fallback Synthesis
// ---------------------------------------------------------------------------

function inferStanceFromHeadline(title: string): NewsImpactStance {
  const lower = title.toLowerCase();
  if (
    /(sube|repunta|alza|record|récord|gana|mejora|rentabilidad|oportunidad|recupera|crece|impulso|maximo|máximo)/.test(
      lower,
    )
  ) {
    return 'positive';
  }
  if (
    /(cae|caida|caída|baja|desplome|alerta|riesgo|presion|presión|inflacion|inflación|recesion|recesión|volatilidad|caen|pierde|temor|tension|tensión|bajan tasas)/.test(
      lower,
    )
  ) {
    return 'watch';
  }
  return 'neutral';
}

function matchAccountsToArticle(
  item: ParsedRssItem,
  ctx: NewsPortfolioContext,
): string[] {
  const lower = item.title.toLowerCase();
  const matched: string[] = [];

  for (const acc of ctx.accounts) {
    const accNameLower = acc.name.toLowerCase();
    const instLower = acc.institution.toLowerCase();

    const directMention =
      (instLower.length >= 2 && lower.includes(instLower)) ||
      (accNameLower.length >= 3 && lower.includes(accNameLower)) ||
      (acc.cryptoSymbol &&
        acc.cryptoSymbol.length >= 2 &&
        new RegExp(`\\b${acc.cryptoSymbol.toLowerCase()}\\b`, 'i').test(lower));

    const topicMatch =
      (item.topic === 'colombia' &&
        (acc.kind === 'savings_box' ||
          acc.annualRate > 0 ||
          acc.currency === 'USD') &&
        /(cdt|tasa|banrep|cajita|ahorro|rentabilidad|dolar|dólar|trm|inflacion|inflación|nu|lulo|pibank)/.test(
          lower,
        )) ||
      (item.topic === 'crypto' && acc.kind === 'crypto') ||
      (item.topic === 'global_macro' &&
        (acc.currency === 'USD' ||
          acc.kind === 'crypto' ||
          acc.kind === 'etf' ||
          acc.consolidationGroup === 'investment' ||
          acc.annualRate > 0) &&
        /(fed|reserva federal|tasa|dolar|dólar|inflacion|inflación)/.test(lower)) ||
      (item.topic === 'us_markets' &&
        (acc.currency === 'USD' ||
          acc.kind === 'etf' ||
          acc.consolidationGroup === 'investment' ||
          acc.consolidationGroup === 'liquidity') &&
        /(dolar|dólar|etf|s&p|nasdaq|wall street|acciones)/.test(lower));

    if (directMention || topicMatch) {
      if (!matched.includes(acc.name)) {
        matched.push(acc.name);
      }
    }
    if (matched.length >= 3) break;
  }

  return matched;
}

function buildDeterministicSummaryAndTakeaway(
  item: ParsedRssItem,
  relatedAccounts: string[],
  ctx: NewsPortfolioContext,
): { summary: string; investmentTakeaway: string } {
  const lower = `${item.title} ${item.description}`.toLowerCase();
  const realSnippet = item.description.length >= 35 ? item.description : '';

  if (item.topic === 'colombia') {
    if (/(dolar|dólar|trm|peso colombiano|divisa)/.test(lower)) {
      return {
        summary:
          realSnippet ||
          `Reporte reciente de ${item.sourceName} sobre el comportamiento del dólar y la TRM en Colombia, clave para compras internacionales y ahorro en divisas.`,
        investmentTakeaway:
          relatedAccounts.length > 0
            ? `Revisa el efecto cambiario sobre ${relatedAccounts.join(', ')} antes de convertir pesos a dólares o viceversa.`
            : 'Los movimientos del dólar impactan directamente el valor en pesos de ahorros en USD, ETFs en el exterior y cripto.',
      };
    }
    if (/(cdt|tasa|banrep|cajita|rentabilidad|banco|ahorro|crédito|credito)/.test(lower)) {
      return {
        summary:
          realSnippet ||
          `Actualización de ${item.sourceName} sobre rentabilidades, CDTs y tasas de interés en el sistema financiero colombiano.`,
        investmentTakeaway:
          relatedAccounts.length > 0
            ? `Compara las tasas actuales del mercado frente al rendimiento E.A. de ${relatedAccounts.join(', ')} para optimizar dónde dejas tu ahorro.`
            : 'Cuando el Banco de la República mueve tasas, las rentabilidades de cajitas y CDTs suelen ajustarse en las semanas siguientes.',
      };
    }
    return {
      summary:
        realSnippet ||
        `Cobertura de ${item.sourceName} sobre coyuntura económica e indicadores clave que marcan el pulso del consumo y el ahorro en Colombia.`,
      investmentTakeaway:
        relatedAccounts.length > 0
          ? `Ten en cuenta esta señal local al planear aportes a ${relatedAccounts.join(', ')} durante el mes.`
          : 'Mantener tu fondo de liquidez rindiendo por encima de la inflación protege el poder adquisitivo en pesos.',
    };
  }

  if (item.topic === 'crypto') {
    return {
      summary:
        realSnippet ||
        `Seguimiento de ${item.sourceName} sobre la tendencia reciente del mercado cripto, flujos en exchanges y sentimiento de inversionistas.`,
      investmentTakeaway:
        relatedAccounts.length > 0
          ? `Monitorea la volatilidad sobre ${relatedAccounts.join(', ')} sin sobreexponer más del porcentaje que definiste para cripto (${ctx.cryptoPct}%).`
          : 'El mercado cripto opera 24/7 con alta volatilidad; conviene entrar de forma escalonada y con horizonte de mediano plazo.',
    };
  }

  if (item.topic === 'us_markets') {
    return {
      summary:
        realSnippet ||
        `Nota de ${item.sourceName} sobre el desempeño de Wall Street, ETFs y principales acciones tecnológicas e industriales en EE. UU.`,
      investmentTakeaway:
        'Para invertir desde Colombia en S&P 500 o ETFs globales, evalúa tanto la valoración de la bolsa como el precio actual del dólar.',
    };
  }

  return {
    summary:
      realSnippet ||
      `Análisis publicado por ${item.sourceName} sobre inflación, política monetaria internacional y factores macro que mueven los mercados globales.`,
    investmentTakeaway:
      relatedAccounts.length > 0
        ? `Las expectativas de tasas globales influyen en el dólar y en el apetito por riesgo, con efecto indirecto en ${relatedAccounts.join(', ')}.`
        : 'Las decisiones de la FED suelen marcar la dirección del dólar en Latinoamérica, los bonos y los activos de mayor riesgo.',
  };
}

function buildDeterministicBriefing(
  ctx: NewsPortfolioContext,
  rssItems: ParsedRssItem[],
  trm: TrmSnapshot | null,
  cryptoBench: LiveCryptoBenchmarks,
): EconomicNewsBriefing {
  const articles: EconomicNewsArticle[] = rssItems.map((item, idx) => {
    const relatedAccountNames = matchAccountsToArticle(item, ctx);
    const { summary, investmentTakeaway } = buildDeterministicSummaryAndTakeaway(
      item,
      relatedAccountNames,
      ctx,
    );
    return {
      id: `news-${idx + 1}`,
      topic: item.topic,
      title: item.title,
      summary,
      investmentTakeaway,
      relatedAccountNames,
      stance: inferStanceFromHeadline(item.title),
      sourceName: item.sourceName,
      sourceUrl: item.link,
      publishedLabel: item.publishedLabel,
    };
  });

  // Build real macro highlights from live TRM + live Binance + top user rate
  const macroHighlights: NewsMacroHighlight[] = [];
  if (trm) {
    const trend: NewsMacroTrend =
      trm.changePct !== null && trm.changePct > 0.05
        ? 'up'
        : trm.changePct !== null && trm.changePct < -0.05
          ? 'down'
          : 'neutral';
    macroHighlights.push({
      label: 'TRM oficial Colombia',
      value: formatCopNumber(trm.current, 2),
      trend,
      note:
        trm.changePct !== null
          ? `Variación diaria ${formatSignedPct(trm.changePct)} · Superfinanciera`
          : `Vigente ${trm.validDate || ctx.todayDate} · Superfinanciera`,
    });
  } else {
    macroHighlights.push({
      label: 'Dólar referencia app',
      value: formatCopNumber(ctx.usdToCopRate, 0),
      trend: 'neutral',
      note: 'Tasa USDT/COP activa en tu consolidado',
    });
  }

  if (cryptoBench.btcPrice !== null) {
    const pct = cryptoBench.btcChange24h ?? 0;
    macroHighlights.push({
      label: 'Bitcoin (BTC)',
      value: formatUsdCompact(cryptoBench.btcPrice),
      trend: pct > 0.1 ? 'up' : pct < -0.1 ? 'down' : 'neutral',
      note: `Cambio 24h ${formatSignedPct(pct)} en Binance`,
    });
  }

  if (cryptoBench.ethPrice !== null) {
    const pct = cryptoBench.ethChange24h ?? 0;
    macroHighlights.push({
      label: 'Ethereum (ETH)',
      value: formatUsdCompact(cryptoBench.ethPrice),
      trend: pct > 0.1 ? 'up' : pct < -0.1 ? 'down' : 'neutral',
      note: `Cambio 24h ${formatSignedPct(pct)} en Binance`,
    });
  }

  const bestYieldAcc = [...ctx.accounts]
    .filter((a) => a.annualRate > 0 && a.kind !== 'credit_card' && a.kind !== 'loan')
    .sort((a, b) => b.annualRate - a.annualRate)[0];

  if (bestYieldAcc) {
    macroHighlights.push({
      label: `Tu mejor tasa (${bestYieldAcc.name})`,
      value: `${bestYieldAcc.annualRate}% E.A.`,
      trend: 'up',
      note: `${bestYieldAcc.institution} · Referencia frente a CDTs e inflación`,
    });
  } else {
    macroHighlights.push({
      label: 'Cobertura activa',
      value: `${articles.length} noticias`,
      trend: 'neutral',
      note: 'Colombia, cripto, Wall Street y macro global',
    });
  }

  // Build personalized portfolio impacts
  const portfolioImpacts: NewsPortfolioImpact[] = [];
  const yieldingAccounts = ctx.accounts
    .filter((a) => a.annualRate > 0 && a.kind !== 'credit_card' && a.kind !== 'loan')
    .sort((a, b) => b.annualRate - a.annualRate);

  if (yieldingAccounts.length > 0) {
    const top = yieldingAccounts[0];
    portfolioImpacts.push({
      id: 'impact-yield',
      accountName: top.name,
      categoryLabel: `Renta fija · ${top.annualRate}% E.A.`,
      stance: 'positive',
      summary: `Tus productos con rendimiento en pesos${yieldingAccounts.length > 1 ? ` (${yieldingAccounts.length} cuentas)` : ''} siguen generando interés compuesto diario; vigila las noticias de tasas BanRep y CDTs para confirmar que mantienes una tasa competitiva.`,
      actionHint:
        'Compara la tasa de tu cajita con los CDTs vigentes si planeas inmovilizar dinero por más de 90 días.',
    });
  }

  const cryptoAccounts = ctx.accounts.filter((a) => a.kind === 'crypto');
  if (cryptoAccounts.length > 0) {
    const syms = Array.from(
      new Set(cryptoAccounts.map((a) => a.cryptoSymbol).filter(Boolean)),
    );
    const btcTrendDown = (cryptoBench.btcChange24h ?? 0) < -1.5;
    const btcTrendUp = (cryptoBench.btcChange24h ?? 0) > 1.5;
    portfolioImpacts.push({
      id: 'impact-crypto',
      accountName:
        cryptoAccounts.length === 1
          ? cryptoAccounts[0].name
          : `Portafolio Cripto (${syms.slice(0, 3).join(', ') || cryptoAccounts.length})`,
      categoryLabel: `Cripto Binance · ${ctx.cryptoPct}% del portafolio`,
      stance: btcTrendDown ? 'watch' : btcTrendUp ? 'positive' : 'neutral',
      summary:
        cryptoBench.btcPrice !== null
          ? `Bitcoin cotiza en ${formatUsdCompact(cryptoBench.btcPrice)} (${formatSignedPct(cryptoBench.btcChange24h ?? 0)} en 24h), marcando el tono de tus posiciones cripto hoy.`
          : 'Revisa los titulares del mercado cripto de hoy para seguir el sentimiento de liquidez y regulación.',
      actionHint:
        ctx.cryptoPct >= 25
          ? 'Tu peso en cripto es relevante; evalúa rebalancear ganancias hacia ahorro o liquidez en momentos de fuerte subida.'
          : 'Mantén tus compras escalonadas y revisa el peso total de cripto frente a tu fondo de ahorro.',
    });
  }

  const usdAccounts = ctx.accounts.filter(
    (a) => a.currency === 'USD' && a.kind !== 'crypto',
  );
  if (usdAccounts.length > 0 || trm) {
    const targetName =
      usdAccounts.length > 0 ? usdAccounts[0].name : 'Exposición al Dólar / USD';
    portfolioImpacts.push({
      id: 'impact-fx',
      accountName: targetName,
      categoryLabel: 'Tasa de cambio COP/USD',
      stance:
        trm && trm.changePct !== null && Math.abs(trm.changePct) >= 1
          ? 'watch'
          : 'neutral',
      summary: trm
        ? `La TRM oficial hoy es ${formatCopNumber(trm.current, 2)}${trm.changePct !== null ? ` (${formatSignedPct(trm.changePct)} frente a ayer)` : ''}, lo que mueve el valor en pesos de cualquier activo en dólares o ETFs internacionales.`
        : `Tu tasa de referencia actual es ${formatCopNumber(ctx.usdToCopRate, 0)} por USD; vigila las noticias de la FED y del dólar en Colombia.`,
      actionHint:
        'Si compras dólares o ETFs en EE. UU., fraccionar compras en días de retroceso reduce el riesgo cambiario.',
    });
  }

  if (ctx.hasCreditCards && portfolioImpacts.length < 4) {
    portfolioImpacts.push({
      id: 'impact-cards',
      accountName: 'Tarjetas de crédito',
      categoryLabel: 'Costo financiero',
      stance: 'watch',
      summary:
        'Las tasas de interés en Colombia siguen haciendo costoso diferir compras a varias cuotas frente a lo que rinde una cajita de ahorro.',
      actionHint:
        'Prioriza pagar a 1 cuota o cubrir primero la tarjeta con mayor tasa E.A. de compras.',
    });
  }

  // Build crisp executive bullets from real top headlines + live numbers
  const summaryBullets: string[] = [];
  if (trm) {
    summaryBullets.push(
      `Dólar en Colombia: la TRM oficial rige en ${formatCopNumber(trm.current, 2)}${trm.changePct !== null ? ` (${formatSignedPct(trm.changePct)} vs. jornada anterior)` : ''}.`,
    );
  }
  const topByTopic: Partial<Record<NewsTopic, EconomicNewsArticle>> = {};
  for (const art of articles) {
    if (!topByTopic[art.topic]) {
      topByTopic[art.topic] = art;
    }
  }
  if (topByTopic.colombia) {
    summaryBullets.push(
      `Colombia: ${topByTopic.colombia.title} (${topByTopic.colombia.sourceName}).`,
    );
  }
  if (topByTopic.crypto) {
    summaryBullets.push(
      `Cripto: ${topByTopic.crypto.title} (${topByTopic.crypto.sourceName}).`,
    );
  }
  if (topByTopic.us_markets) {
    summaryBullets.push(
      `Bolsa y ETFs: ${topByTopic.us_markets.title} (${topByTopic.us_markets.sourceName}).`,
    );
  } else if (topByTopic.global_macro) {
    summaryBullets.push(
      `Macro global: ${topByTopic.global_macro.title} (${topByTopic.global_macro.sourceName}).`,
    );
  }

  const headline =
    topByTopic.colombia?.title ||
    articles[0]?.title ||
    'Pulso económico de Colombia, cripto y mercados globales hoy';

  const marketMoodLabel =
    trm && trm.changePct !== null && trm.changePct >= 0.8
      ? 'Dólar al alza y foco en tasas'
      : cryptoBench.btcChange24h !== null && cryptoBench.btcChange24h >= 2
        ? 'Impulso en cripto y mercados'
        : cryptoBench.btcChange24h !== null && cryptoBench.btcChange24h <= -2
          ? 'Volatilidad en cripto y cautela'
          : 'Seguimiento en vivo de mercados';

  const seenSourceUrls = new Set<string>();
  const sources: NewsGroundedSource[] = [];
  if (trm) {
    sources.push({
      title: 'TRM oficial — Datos Abiertos Colombia (Superfinanciera)',
      url: 'https://www.datos.gov.co/Econom-a-y-Finanzas/Tasa-de-Cambio-Representativa-del-Mercado-TRM/32sa-8pi3',
    });
    seenSourceUrls.add(sources[0].url);
  }
  for (const art of articles) {
    if (!art.sourceUrl || seenSourceUrls.has(art.sourceUrl)) continue;
    seenSourceUrls.add(art.sourceUrl);
    sources.push({
      title: `${art.sourceName} — ${art.title}`,
      url: art.sourceUrl,
    });
    if (sources.length >= 12) break;
  }

  return {
    dateKey: ctx.todayDate,
    generatedAt: Date.now(),
    headline: headline.slice(0, 140),
    marketMoodLabel,
    summaryBullets: summaryBullets.slice(0, 4),
    macroHighlights: macroHighlights.slice(0, 4),
    portfolioImpacts: portfolioImpacts.slice(0, 4),
    articles,
    sources,
  };
}

// ---------------------------------------------------------------------------
// Optional Fast Gemini Enrichment (Synthesizes Real RSS Headlines + Portfolio)
// ---------------------------------------------------------------------------

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function tryEnrichWithGemini(
  base: EconomicNewsBriefing,
  ctx: NewsPortfolioContext,
): Promise<EconomicNewsBriefing> {
  const ai = createGeminiClient();
  if (!ai) return base;

  const articlesCompact = base.articles.map((a) => ({
    id: a.id,
    topic: a.topic,
    title: a.title,
    source: a.sourceName,
    published: a.publishedLabel,
  }));

  const accountsCompact = ctx.accounts.slice(0, 12).map((a) => ({
    name: a.name,
    institution: a.institution,
    kind: a.kind,
    currency: a.currency,
    annualRate: a.annualRate,
    cryptoSymbol: a.cryptoSymbol,
    sharePct: a.sharePct,
  }));

  const prompt = `Eres un editor financiero en Colombia. Con base ÚNICAMENTE en estas noticias reales recién obtenidas y el perfil del usuario, redacta una síntesis ejecutiva breve en español colombiano.

Indicadores en vivo:
${base.macroHighlights.map((m) => `- ${m.label}: ${m.value} (${m.note})`).join('\n')}

Cuentas del usuario:
${accountsCompact.length > 0 ? JSON.stringify(accountsCompact) : 'Sin cuentas registradas'}

Noticias reales obtenidas hoy:
${JSON.stringify(articlesCompact)}

Devuelve EXCLUSIVAMENTE un JSON válido con esta estructura:
{
  "headline": "Titular editorial claro que resuma lo más relevante de hoy (máx. 110 caracteres)",
  "marketMoodLabel": "Etiqueta corta del tono del mercado hoy (máx. 40 caracteres)",
  "summaryBullets": ["3 o 4 puntos ejecutivos concisos conectando los hechos reales de hoy"],
  "portfolioImpacts": [
    {
      "accountName": "Nombre exacto de la cuenta o bloque",
      "categoryLabel": "Categoría corta",
      "stance": "positive | watch | neutral",
      "summary": "Impacto concreto basado en las noticias de hoy (máx. 170 caracteres)",
      "actionHint": "Consejo práctico prudente (máx. 120 caracteres)"
    }
  ],
  "articleNotes": [
    {
      "id": "news-1",
      "summary": "Resumen en 1-2 frases claras sin copiar literal el titular",
      "investmentTakeaway": "Lectura práctica de 1 frase para ahorrar o invertir desde Colombia",
      "stance": "positive | watch | neutral",
      "relatedAccountNames": ["Nombres exactos de cuentas relacionadas o []"]
    }
  ]
}`;

  const modelsToTry = [GEMINI_MODEL, GEMINI_FALLBACK_MODEL];
  for (const model of modelsToTry) {
    try {
      const config: Record<string, unknown> = {
        responseMimeType: 'application/json',
        systemInstruction:
          'Responde únicamente con JSON válido basado en los titulares reales proporcionados. No inventes cifras ni noticias.',
      };
      if (model === GEMINI_MODEL) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response: GenerateContentResponse = await ai.models.generateContent({
        model,
        contents: prompt,
        config,
      });

      const parsed = extractJsonObject(response.text ?? '');
      if (!parsed) continue;

      const allowedAccountNames = new Set(ctx.accounts.map((a) => a.name));

      const nextHeadline = sanitizeText(parsed.headline, 140) || base.headline;
      const nextMood =
        sanitizeText(parsed.marketMoodLabel, 50) || base.marketMoodLabel;
      const nextBullets = (
        Array.isArray(parsed.summaryBullets) ? parsed.summaryBullets : []
      )
        .map((b) => sanitizeText(b, 240))
        .filter(Boolean)
        .slice(0, 4);

      const nextImpacts: NewsPortfolioImpact[] = (
        Array.isArray(parsed.portfolioImpacts) ? parsed.portfolioImpacts : []
      )
        .slice(0, 4)
        .map((raw, idx) => {
          const rec =
            typeof raw === 'object' && raw !== null
              ? (raw as Record<string, unknown>)
              : {};
          const stanceRaw = String(rec.stance ?? 'neutral') as NewsImpactStance;
          return {
            id: `impact-ai-${idx + 1}`,
            accountName: sanitizeText(rec.accountName, 60),
            categoryLabel: sanitizeText(rec.categoryLabel, 40) || 'Portafolio',
            stance: VALID_STANCES.has(stanceRaw) ? stanceRaw : 'neutral',
            summary: sanitizeText(rec.summary, 220),
            actionHint: sanitizeText(rec.actionHint, 160),
          };
        })
        .filter((i) => i.accountName && i.summary);

      const noteById = new Map<
        string,
        {
          summary: string;
          investmentTakeaway: string;
          stance: NewsImpactStance;
          relatedAccountNames: string[];
        }
      >();
      if (Array.isArray(parsed.articleNotes)) {
        for (const raw of parsed.articleNotes) {
          if (typeof raw !== 'object' || raw === null) continue;
          const rec = raw as Record<string, unknown>;
          const id = sanitizeText(rec.id, 30);
          if (!id) continue;
          const stanceRaw = String(rec.stance ?? 'neutral') as NewsImpactStance;
          const rel = (
            Array.isArray(rec.relatedAccountNames)
              ? rec.relatedAccountNames
              : []
          )
            .map((n) => sanitizeText(n, 60))
            .filter(
              (n) =>
                n &&
                (allowedAccountNames.size === 0 || allowedAccountNames.has(n)),
            )
            .slice(0, 3);

          noteById.set(id, {
            summary: sanitizeText(rec.summary, 320),
            investmentTakeaway: sanitizeText(rec.investmentTakeaway, 220),
            stance: VALID_STANCES.has(stanceRaw) ? stanceRaw : 'neutral',
            relatedAccountNames: rel,
          });
        }
      }

      const mergedArticles = base.articles.map((art) => {
        const note = noteById.get(art.id);
        if (!note) return art;
        return {
          ...art,
          summary: note.summary || art.summary,
          investmentTakeaway: note.investmentTakeaway || art.investmentTakeaway,
          stance: note.stance,
          relatedAccountNames:
            note.relatedAccountNames.length > 0
              ? note.relatedAccountNames
              : art.relatedAccountNames,
        };
      });

      return {
        ...base,
        headline: nextHeadline,
        marketMoodLabel: nextMood,
        summaryBullets:
          nextBullets.length >= 2 ? nextBullets : base.summaryBullets,
        portfolioImpacts:
          nextImpacts.length >= 1 ? nextImpacts : base.portfolioImpacts,
        articles: mergedArticles,
        generatedAt: Date.now(),
      };
    } catch {
      // Try fallback model or keep real RSS briefing seamlessly
    }
  }

  return base;
}

// ---------------------------------------------------------------------------
// Express Route Handler
// ---------------------------------------------------------------------------

export async function handleEconomicNewsBriefing(
  req: Request,
  res: Response,
): Promise<void> {
  const authed = await verifyFirebaseRequestUser(req);
  if (!authed) {
    res.status(401).json({
      error: 'Tu sesión no es válida o expiró. Inicia sesión nuevamente.',
    });
    return;
  }

  const body =
    typeof req.body === 'object' && req.body !== null
      ? (req.body as Record<string, unknown>)
      : {};
  const forceRefresh = body.forceRefresh === true;
  const rawExcludeUrls = Array.isArray(body.excludeUrls)
    ? body.excludeUrls
    : [];
  const excludedUrls = new Set<string>();
  for (const rawUrl of rawExcludeUrls.slice(0, 120)) {
    const clean = sanitizeSafeHttpUrl(rawUrl);
    if (clean) excludedUrls.add(clean);
  }

  const ctx = sanitizePortfolioContext(body.portfolio);
  const cacheKey = `${authed.uid}:${buildCacheKey(ctx)}`;
  const now = Date.now();

  if (!forceRefresh && excludedUrls.size === 0) {
    const cached = briefingCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ briefing: cached.briefing, fromCache: true });
      return;
    }
  }

  const userCryptoSymbols = Array.from(
    new Set(
      ctx.accounts
        .map((a) => a.cryptoSymbol)
        .filter((s) => s && s !== 'USDT' && s !== 'USDC'),
    ),
  ).slice(0, 3);

  const feedSources: FeedSourceConfig[] = [
    // Colombia: TRM, dólar, BanRep, CDTs, bancos, economía local
    {
      name: 'Valora Analitik',
      url: 'https://www.valoraanalitik.com/feed/',
      topic: 'colombia',
      boostPattern:
        /(d[oó]lar|trm|banrep|banco de la rep[uú]blica|cdt|tasa|inflaci[oó]n|ahorro|inversi[oó]n|bvc|acciones|ecopetrol|nu|lulo|banco|cr[eé]dito|econom[ií]a|impuesto)/i,
    },
    {
      name: 'La República',
      url: 'https://www.larepublica.co/rss',
      topic: 'colombia',
      filterPattern:
        /(colombia|d[oó]lar|trm|banrep|cdt|tasa|inflaci[oó]n|banco|ahorro|cr[eé]dito|inversi[oó]n|salario|impuesto|bvc|ecopetrol|econom[ií]a|finanzas|pensiones)/i,
      boostPattern:
        /(d[oó]lar|trm|banrep|cdt|tasa|inflaci[oó]n|cajita|nu|banco|ahorro)/i,
    },
    {
      name: 'Portafolio',
      url: 'https://www.portafolio.co/rss/economia',
      topic: 'colombia',
      boostPattern:
        /(d[oó]lar|trm|banrep|cdt|tasa|inflaci[oó]n|banco|ahorro|econom[ií]a)/i,
    },
    {
      name: 'Bing Noticias CO',
      url: 'https://www.bing.com/news/search?q=dolar+TRM+CDT+BanRep+economia+Colombia&format=rss&mkt=es-CO',
      topic: 'colombia',
    },

    // Cripto y mercado Binance
    {
      name: 'Investing.com',
      url: 'https://es.investing.com/rss/news_301.rss',
      topic: 'crypto',
      boostPattern: /(bitcoin|btc|ethereum|eth|binance|solana|xrp|usdt|etf|cripto)/i,
    },
    {
      name: 'CriptoNoticias',
      url: 'https://www.criptonoticias.com/feed/',
      topic: 'crypto',
      boostPattern: /(bitcoin|btc|ethereum|eth|binance|solana|usdt|precio|mercado|etf)/i,
    },
    {
      name: 'Bing Noticias Cripto',
      url: `https://www.bing.com/news/search?q=${encodeURIComponent(`Bitcoin Ethereum Binance criptomonedas${userCryptoSymbols.length > 0 ? ' ' + userCryptoSymbols.join(' ') : ''}`)}&format=rss&mkt=es-ES`,
      topic: 'crypto',
    },

    // Bolsa EE. UU., ETFs y acciones globales
    {
      name: 'Investing.com',
      url: 'https://es.investing.com/rss/news_25.rss',
      topic: 'us_markets',
      boostPattern:
        /(wall street|s&p|nasdaq|dow|nvidia|apple|microsoft|amazon|tesla|etf|acciones|bolsa)/i,
    },
    {
      name: 'Bloomberg Línea',
      url: 'https://www.bloomberglinea.com/arc/outboundfeeds/rss/?outputType=xml',
      topic: 'us_markets',
      filterPattern:
        /(wall street|s&p|nasdaq|dow|bolsa|acciones|etf|nvidia|apple|microsoft|google|amazon|meta|tesla|mercado|inversionistas)/i,
    },
    {
      name: 'Bing Noticias Bolsa',
      url: 'https://www.bing.com/news/search?q=Wall+Street+SP500+Nasdaq+bolsa+ETF+acciones&format=rss&mkt=es-ES',
      topic: 'us_markets',
    },

    // Macro global, inflación y tasas FED
    {
      name: 'Investing.com',
      url: 'https://es.investing.com/rss/news_14.rss',
      topic: 'global_macro',
      boostPattern:
        /(fed|reserva federal|bce|tasa|inflaci[oó]n|empleo|pib|petr[oó]leo|oro|bonos|aranceles|recesi[oó]n)/i,
    },
    {
      name: 'Bing Noticias Macro',
      url: 'https://www.bing.com/news/search?q=Reserva+Federal+FED+inflacion+tasas+interes+economia&format=rss&mkt=es-ES',
      topic: 'global_macro',
    },
  ];

  const [feedResults, trm, cryptoBench] = await Promise.all([
    Promise.all(feedSources.map((feed) => fetchPublisherFeed(feed, now))),
    fetchOfficialTrmColombia(),
    fetchLiveCryptoBenchmarks(),
  ]);

  const byTopic: Record<NewsTopic, ParsedRssItem[]> = {
    colombia: [],
    crypto: [],
    us_markets: [],
    global_macro: [],
  };
  for (const items of feedResults) {
    for (const item of items) {
      byTopic[item.topic].push(item);
    }
  }

  const seenKeys = new Set<string>();
  const combinedItems: ParsedRssItem[] = [
    ...deduplicateAndSelectItems(byTopic.colombia, 3, seenKeys, excludedUrls),
    ...deduplicateAndSelectItems(byTopic.crypto, 3, seenKeys, excludedUrls),
    ...deduplicateAndSelectItems(byTopic.us_markets, 3, seenKeys, excludedUrls),
    ...deduplicateAndSelectItems(
      byTopic.global_macro,
      3,
      seenKeys,
      excludedUrls,
    ),
  ];

  if (combinedItems.length === 0) {
    res.status(503).json({
      error:
        'No fue posible obtener noticias económicas en este momento. Verifica la conexión e intenta de nuevo.',
    });
    return;
  }

  const baseBriefing = buildDeterministicBriefing(
    ctx,
    combinedItems,
    trm,
    cryptoBench,
  );

  // Best-effort editorial synthesis with Gemini (hard capped so live feed never hangs)
  const finalBriefing = await Promise.race([
    tryEnrichWithGemini(baseBriefing, ctx),
    new Promise<EconomicNewsBriefing>((resolve) =>
      setTimeout(() => resolve(baseBriefing), GEMINI_ENRICH_MAX_WAIT_MS),
    ),
  ]);

  if (briefingCache.size >= MAX_CACHE_ENTRIES) {
    briefingCache.clear();
  }
  briefingCache.set(cacheKey, {
    briefing: finalBriefing,
    expiresAt: Date.now() + BRIEFING_CACHE_TTL_MS,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.json({ briefing: finalBriefing, fromCache: false });
}
