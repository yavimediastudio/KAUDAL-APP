import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { handleAnalystChat, handleAnalystDiagnose } from './analyst.ts';
import { resolveGeminiApiKey } from './geminiConfig.ts';
import { handleEconomicNewsBriefing } from './newsBriefing.ts';
import { handleParseTransactionScreenshot } from './screenshotParser.ts';
import {
  applySecurityHeaders,
  createRateLimiter,
  getClientIp,
  jsonBodyErrorHandler,
  requireFirebaseAuth,
} from './security.ts';
import { handleParseTransactionVoice } from './voiceParser.ts';

const BINANCE_REST_BASE = 'https://data-api.binance.vision/api/v3';
const SYMBOL_REGEX = /^[A-Z0-9]{2,12}$/;
const STABLECOIN_SYMBOLS = new Set([
  'USDT',
  'USDC',
  'FDUSD',
  'BUSD',
  'DAI',
  'TUSD',
  'USDP',
  'USDE',
  'RLUSD',
  'USD1',
]);

interface CachedTicker {
  symbol: string;
  priceUSD: number;
  change24hPct: number;
  updatedAt: number;
}

interface CachedUsdtCopRate {
  rate: number;
  exactPrice: number;
  change24hPct: number;
  updatedAt: number;
  source: 'binance_spot' | 'binance_p2p';
}

const tickerCache = new Map<string, CachedTicker>();
let usdtCopCache: CachedUsdtCopRate | null = null;
const CACHE_TTL_MS = 15_000;

async function resolveUsdtCopRate(
  forceRefresh = false,
): Promise<CachedUsdtCopRate | null> {
  const now = Date.now();
  if (!forceRefresh && usdtCopCache && now - usdtCopCache.updatedAt < CACHE_TTL_MS) {
    return usdtCopCache;
  }

  // Primary: Binance official Spot market pair USDTCOP
  try {
    const res = await fetch(
      `${BINANCE_REST_BASE}/ticker/24hr?symbol=USDTCOP`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (res.ok) {
      const raw = (await res.json()) as Record<string, unknown>;
      const exactPrice = Number(raw.lastPrice);
      const change24hPct = Number(raw.priceChangePercent);
      if (Number.isFinite(exactPrice) && exactPrice >= 100 && exactPrice <= 100_000) {
        usdtCopCache = {
          rate: Math.round(exactPrice),
          exactPrice,
          change24hPct: Number.isFinite(change24hPct) ? change24hPct : 0,
          updatedAt: Date.now(),
          source: 'binance_spot',
        };
        return usdtCopCache;
      }
    }
  } catch {
    // Fall through to Binance P2P fallback
  }

  // Secondary fallback: Binance P2P verified merchant median USDT/COP
  try {
    const p2pRes = await fetch(
      'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          asset: 'USDT',
          fiat: 'COP',
          merchantCheck: true,
          page: 1,
          payTypes: [],
          publisherType: 'merchant',
          rows: 5,
          tradeType: 'SELL',
        }),
        signal: AbortSignal.timeout(6000),
      },
    );
    if (p2pRes.ok) {
      const json = (await p2pRes.json()) as {
        data?: Array<{ adv?: { price?: string } }>;
      };
      const prices = (json.data ?? [])
        .map((row) => Number(row.adv?.price))
        .filter((p) => Number.isFinite(p) && p >= 100 && p <= 100_000)
        .sort((a, b) => a - b);
      if (prices.length > 0) {
        const median = prices[Math.floor(prices.length / 2)];
        usdtCopCache = {
          rate: Math.round(median),
          exactPrice: median,
          change24hPct: 0,
          updatedAt: Date.now(),
          source: 'binance_p2p',
        };
        return usdtCopCache;
      }
    }
  } catch {
    // Fall back to stale cache if available
  }

  return usdtCopCache;
}

function parseBinance24hrPayload(
  baseSymbol: string,
  raw: Record<string, unknown>,
): CachedTicker | null {
  const lastPrice = Number(raw.lastPrice);
  const priceChangePercent = Number(raw.priceChangePercent);
  if (!Number.isFinite(lastPrice) || lastPrice <= 0) return null;
  return {
    symbol: baseSymbol,
    priceUSD: lastPrice,
    change24hPct: Number.isFinite(priceChangePercent) ? priceChangePercent : 0,
    updatedAt: Date.now(),
  };
}

async function fetchSingleFromOkx(
  baseSymbol: string,
): Promise<CachedTicker | null> {
  const instId = `${baseSymbol}-USDT`;
  const url = `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(instId)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ last?: string; open24h?: string }>;
    };
    const row = json.data?.[0];
    if (!row) return null;
    const lastPrice = Number(row.last);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) return null;
    const open24h = Number(row.open24h);
    const change24hPct =
      Number.isFinite(open24h) && open24h > 0
        ? ((lastPrice - open24h) / open24h) * 100
        : 0;
    return {
      symbol: baseSymbol,
      priceUSD: lastPrice,
      change24hPct,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

async function fetchSingleFromBinance(
  baseSymbol: string,
): Promise<CachedTicker | null> {
  const pair = `${baseSymbol}USDT`;
  const url = `${BINANCE_REST_BASE}/ticker/24hr?symbol=${encodeURIComponent(pair)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      const parsed = parseBinance24hrPayload(baseSymbol, json);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to secondary market / stablecoin fallback
  }

  const okxFallback = await fetchSingleFromOkx(baseSymbol);
  if (okxFallback) return okxFallback;

  if (STABLECOIN_SYMBOLS.has(baseSymbol)) {
    return {
      symbol: baseSymbol,
      priceUSD: 1,
      change24hPct: 0,
      updatedAt: Date.now(),
    };
  }
  return null;
}

async function fetchBatchFromBinance(
  symbols: string[],
): Promise<Map<string, CachedTicker>> {
  const result = new Map<string, CachedTicker>();
  if (symbols.length === 0) return result;

  const pairs = symbols.map((s) => `${s}USDT`);
  const encoded = encodeURIComponent(JSON.stringify(pairs));
  const url = `${BINANCE_REST_BASE}/ticker/24hr?symbols=${encoded}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
    });

    if (res.ok) {
      const rows = (await res.json()) as Array<Record<string, unknown>>;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const pairName = String(row.symbol ?? '');
          if (pairName.endsWith('USDT')) {
            const base = pairName.slice(0, -4);
            const parsed = parseBinance24hrPayload(base, row);
            if (parsed) {
              tickerCache.set(base, parsed);
              result.set(base, parsed);
            }
          }
        }
      }
      return result;
    }
  } catch {
    // Fall through to individual resilient requests below
  }

  // Fallback: fetch individually so one unsupported symbol never breaks valid tickers
  await Promise.all(
    symbols.map(async (sym) => {
      const parsed = await fetchSingleFromBinance(sym);
      if (parsed) {
        tickerCache.set(sym, parsed);
        result.set(sym, parsed);
      }
    }),
  );

  return result;
}

async function resolveTickers(
  rawSymbols: string[],
  forceRefresh = false,
): Promise<{ tickers: Record<string, CachedTicker>; missing: string[] }> {
  const unique = Array.from(
    new Set(
      rawSymbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => SYMBOL_REGEX.test(s)),
    ),
  ).slice(0, 40);

  const now = Date.now();
  const tickers: Record<string, CachedTicker> = {};
  const toFetch: string[] = [];

  for (const sym of unique) {
    if (sym === 'USDT') {
      tickers[sym] = {
        symbol: 'USDT',
        priceUSD: 1,
        change24hPct: 0,
        updatedAt: now,
      };
      continue;
    }

    const cached = tickerCache.get(sym);
    if (!forceRefresh && cached && now - cached.updatedAt < CACHE_TTL_MS) {
      tickers[sym] = cached;
    } else {
      toFetch.push(sym);
    }
  }

  if (toFetch.length > 0) {
    const fetched = await fetchBatchFromBinance(toFetch);
    for (const [sym, data] of fetched.entries()) {
      tickers[sym] = data;
    }
    // Fall back to stale cache if upstream momentarily failed
    for (const sym of toFetch) {
      if (!tickers[sym]) {
        const stale = tickerCache.get(sym);
        if (stale) {
          tickers[sym] = stale;
        }
      }
    }
  }

  const missing = unique.filter((sym) => !tickers[sym]);
  return { tickers, missing };
}

const DEFAULT_ALLOWED_API_ORIGINS = [
  'https://kaudalapp.vercel.app',
  'capacitor://localhost',
  'ionic://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function buildAllowedApiOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_API_ORIGINS);
  const candidates: string[] = [];

  if (process.env.APP_URL) {
    candidates.push(process.env.APP_URL);
  }
  if (process.env.VERCEL_URL) {
    candidates.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.ALLOWED_ORIGINS) {
    for (const part of process.env.ALLOWED_ORIGINS.split(',')) {
      if (part.trim()) candidates.push(part.trim());
    }
  }

  for (const raw of candidates) {
    try {
      const parsed = new URL(raw.trim());
      if (
        parsed.protocol === 'https:' ||
        parsed.protocol === 'http:' ||
        parsed.protocol === 'capacitor:' ||
        parsed.protocol === 'ionic:'
      ) {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }

  return allowed;
}

function createApiCorsMiddleware() {
  const allowedOrigins = buildAllowedApiOrigins();

  return (req: Request, res: Response, next: NextFunction): void => {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      res.setHeader('Vary', 'Origin');

      if (allowedOrigins.has(originHeader)) {
        res.setHeader('Access-Control-Allow-Origin', originHeader);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, Accept',
        );
        res.setHeader('Access-Control-Max-Age', '86400');

        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'Origen no permitido.' });
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(applySecurityHeaders);
  app.use('/api', createApiCorsMiddleware());

  const aiIpLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 45,
    keyPrefix: 'ai-ip',
    keyFn: (req) => getClientIp(req),
    message:
      'Demasiadas solicitudes de IA desde esta red. Espera unos minutos e intenta nuevamente.',
  });

  const aiUserLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 25,
    keyPrefix: 'ai-user',
    keyFn: (req) => req.verifiedUser?.uid || getClientIp(req),
    message:
      'Has realizado muchas consultas seguidas. Espera un momento antes de volver a intentarlo.',
  });

  const cryptoIpLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'crypto-ip',
    keyFn: (req) => getClientIp(req),
    message: 'Límite temporal de cotizaciones alcanzado. Reintenta en unos segundos.',
  });

  const largeJsonParser = express.json({ limit: '8mb' });
  const standardJsonParser = express.json({ limit: '500kb' });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      aiConfigured: Boolean(resolveGeminiApiKey()),
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    });
  });

  app.post(
    '/api/transactions/parse-screenshot',
    aiIpLimiter,
    requireFirebaseAuth,
    aiUserLimiter,
    largeJsonParser,
    (req: Request, res: Response) => {
      void handleParseTransactionScreenshot(req, res);
    },
  );

  app.post(
    '/api/transactions/parse-voice',
    aiIpLimiter,
    requireFirebaseAuth,
    aiUserLimiter,
    largeJsonParser,
    (req: Request, res: Response) => {
      void handleParseTransactionVoice(req, res);
    },
  );

  app.post(
    '/api/analyst/diagnose',
    aiIpLimiter,
    requireFirebaseAuth,
    aiUserLimiter,
    standardJsonParser,
    (req: Request, res: Response) => {
      void handleAnalystDiagnose(req, res);
    },
  );

  app.post(
    '/api/analyst/chat',
    aiIpLimiter,
    requireFirebaseAuth,
    aiUserLimiter,
    standardJsonParser,
    (req: Request, res: Response) => {
      void handleAnalystChat(req, res);
    },
  );

  app.post(
    '/api/news/briefing',
    aiIpLimiter,
    requireFirebaseAuth,
    aiUserLimiter,
    standardJsonParser,
    (req: Request, res: Response) => {
      void handleEconomicNewsBriefing(req, res);
    },
  );

  app.get('/api/crypto/tickers', cryptoIpLimiter, async (req: Request, res: Response) => {
    const symbolsParam = String(req.query.symbols ?? '');
    const force = req.query.force === '1';
    const requested = symbolsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (requested.length === 0) {
      res.json({ tickers: {}, missing: [], source: 'binance' });
      return;
    }

    const { tickers, missing } = await resolveTickers(requested, force);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ tickers, missing, source: 'binance' });
  });

  app.get('/api/crypto/ticker/:symbol', cryptoIpLimiter, async (req: Request, res: Response) => {
    const symbol = String(req.params.symbol ?? '')
      .trim()
      .toUpperCase();
    if (!SYMBOL_REGEX.test(symbol)) {
      res.status(400).json({ error: 'Símbolo cripto inválido.' });
      return;
    }

    const { tickers } = await resolveTickers([symbol], req.query.force === '1');
    const found = tickers[symbol];
    if (!found) {
      res.status(404).json({
        error: `No encontramos el par ${symbol}/USDT en Binance ni OKX.`,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ticker: found, source: 'binance' });
  });

  app.get('/api/crypto/usdt-cop', cryptoIpLimiter, async (req: Request, res: Response) => {
    const force = req.query.force === '1';
    const quote = await resolveUsdtCopRate(force);
    if (!quote) {
      res.status(503).json({
        error: 'No se pudo obtener la tasa USDT/COP desde Binance.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(quote);
  });

  app.use('/api', jsonBodyErrorHandler);

  return app;
}
