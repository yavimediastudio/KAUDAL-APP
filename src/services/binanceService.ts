import { CRYPTO_CATALOG } from '../data/assetCatalog';
import { apiUrl } from '../utils/apiBase';

export interface BinanceTicker {
  symbol: string;
  priceUSD: number;
  change24hPct: number;
  updatedAt: number;
}

export type BinancePriceMap = Record<string, BinanceTicker>;

export const STABLECOIN_SYMBOLS = new Set([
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
  'EURI',
]);

export interface CryptoPresetMeta {
  symbol: string;
  name: string;
  colorHex: string;
}

export const FEATURED_CRYPTO_SYMBOLS = ['PEPE', 'NEAR'] as const;

export const CRYPTO_PRESETS: CryptoPresetMeta[] = CRYPTO_CATALOG.filter(
  (item) => item.popular,
).map((item) => ({
  symbol: item.symbol,
  name: item.name,
  colorHex: item.colorHex,
}));

export const CRYPTO_PRESET_MAP: Record<string, CryptoPresetMeta> =
  CRYPTO_CATALOG.reduce(
    (acc, item) => {
      acc[item.symbol] = {
        symbol: item.symbol,
        name: item.name,
        colorHex: item.colorHex,
      };
      return acc;
    },
    {} as Record<string, CryptoPresetMeta>,
  );

export async function fetchBinanceTickersSnapshot(
  symbols: string[],
  forceRefresh = false,
): Promise<{ tickers: BinancePriceMap; missing: string[] }> {
  const unique = Array.from(
    new Set(
      symbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z0-9]{2,12}$/.test(s)),
    ),
  );
  if (unique.length === 0) return { tickers: {}, missing: [] };

  const query = new URLSearchParams({
    symbols: unique.join(','),
    ...(forceRefresh ? { force: '1' } : {}),
  });

  try {
    const res = await fetch(apiUrl(`/api/crypto/tickers?${query.toString()}`), {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        tickers?: BinancePriceMap;
        missing?: string[];
      };
      return {
        tickers: data.tickers ?? {},
        missing: data.missing ?? [],
      };
    }
  } catch {
    // Fall back to direct public Binance Vision endpoint if local proxy is unavailable
  }

  // Fallback directly to Binance public market data endpoint
  const tickers: BinancePriceMap = {};
  const missing: string[] = [];
  const now = Date.now();

  await Promise.all(
    unique.map(async (sym) => {
      if (sym === 'USDT') {
        tickers[sym] = {
          symbol: 'USDT',
          priceUSD: 1,
          change24hPct: 0,
          updatedAt: now,
        };
        return;
      }

      try {
        const res = await fetch(
          `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(`${sym}USDT`)}`,
        );
        if (res.ok) {
          const raw = (await res.json()) as Record<string, unknown>;
          const priceUSD = Number(raw.lastPrice);
          const change24hPct = Number(raw.priceChangePercent);
          if (Number.isFinite(priceUSD) && priceUSD > 0) {
            tickers[sym] = {
              symbol: sym,
              priceUSD,
              change24hPct: Number.isFinite(change24hPct) ? change24hPct : 0,
              updatedAt: now,
            };
            return;
          }
        }
      } catch {
        // Fall through to secondary market / stablecoin fallback
      }

      try {
        const okxRes = await fetch(
          `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(`${sym}-USDT`)}`,
        );
        if (okxRes.ok) {
          const okxJson = (await okxRes.json()) as {
            data?: Array<{ last?: string; open24h?: string }>;
          };
          const row = okxJson.data?.[0];
          const priceUSD = Number(row?.last);
          if (Number.isFinite(priceUSD) && priceUSD > 0) {
            const open24h = Number(row?.open24h);
            const change24hPct =
              Number.isFinite(open24h) && open24h > 0
                ? ((priceUSD - open24h) / open24h) * 100
                : 0;
            tickers[sym] = {
              symbol: sym,
              priceUSD,
              change24hPct,
              updatedAt: now,
            };
            return;
          }
        }
      } catch {
        // Ignore secondary market failure
      }

      if (STABLECOIN_SYMBOLS.has(sym)) {
        tickers[sym] = {
          symbol: sym,
          priceUSD: 1,
          change24hPct: 0,
          updatedAt: now,
        };
      } else {
        missing.push(sym);
      }
    }),
  );

  return { tickers, missing };
}

export async function fetchSingleBinanceTicker(
  symbol: string,
): Promise<BinanceTicker | null> {
  const clean = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(clean)) return null;
  if (clean === 'USDT') {
    return {
      symbol: 'USDT',
      priceUSD: 1,
      change24hPct: 0,
      updatedAt: Date.now(),
    };
  }

  const { tickers } = await fetchBinanceTickersSnapshot([clean], false);
  return tickers[clean] ?? null;
}

export interface BinanceUsdtCopQuote {
  rate: number;
  exactPrice: number;
  change24hPct: number;
  updatedAt: number;
  source: 'binance_spot' | 'binance_p2p';
}

export async function fetchBinanceUsdtCopRate(
  forceRefresh = false,
): Promise<BinanceUsdtCopQuote | null> {
  const qs = forceRefresh ? '?force=1' : '';
  try {
    const res = await fetch(apiUrl(`/api/crypto/usdt-cop${qs}`), {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<BinanceUsdtCopQuote>;
      const rate = Number(data.rate);
      if (Number.isFinite(rate) && rate >= 100 && rate <= 100_000) {
        return {
          rate: Math.round(rate),
          exactPrice: Number.isFinite(Number(data.exactPrice))
            ? Number(data.exactPrice)
            : rate,
          change24hPct: Number.isFinite(Number(data.change24hPct))
            ? Number(data.change24hPct)
            : 0,
          updatedAt: Number(data.updatedAt) || Date.now(),
          source: data.source === 'binance_p2p' ? 'binance_p2p' : 'binance_spot',
        };
      }
    }
  } catch {
    // Fall back directly to public Binance Vision endpoint
  }

  try {
    const res = await fetch(
      'https://data-api.binance.vision/api/v3/ticker/24hr?symbol=USDTCOP',
    );
    if (res.ok) {
      const raw = (await res.json()) as Record<string, unknown>;
      const exactPrice = Number(raw.lastPrice);
      const change24hPct = Number(raw.priceChangePercent);
      if (Number.isFinite(exactPrice) && exactPrice >= 100 && exactPrice <= 100_000) {
        return {
          rate: Math.round(exactPrice),
          exactPrice,
          change24hPct: Number.isFinite(change24hPct) ? change24hPct : 0,
          updatedAt: Date.now(),
          source: 'binance_spot',
        };
      }
    }
  } catch {
    // Unavailable
  }

  return null;
}
