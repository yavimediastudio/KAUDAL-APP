import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleAnalystChat, handleAnalystDiagnose } from './server/analyst.ts';
import { handleEconomicNewsBriefing } from './server/newsBriefing.ts';
import { handleParseTransactionScreenshot } from './server/screenshotParser.ts';
import {
  applySecurityHeaders,
  createRateLimiter,
  getClientIp,
  jsonBodyErrorHandler,
  requireFirebaseAuth,
} from './server/security.ts';
import { handleParseTransactionVoice } from './server/voiceParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(applySecurityHeaders);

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
        error: `No encontramos el par ${symbol}/USDT en Binance.`,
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

  app.use((req: Request, res: Response, next) => {
    if (req.path === '/sw.js') {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/');
    } else if (req.path === '/manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    }
    next();
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback in case index.html needs transformation
    app.use('*', async (req: Request, res: Response, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kaudal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
