import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchBinanceTickersSnapshot,
  fetchBinanceUsdtCopRate,
  STABLECOIN_SYMBOLS,
  type BinancePriceMap,
  type BinanceUsdtCopQuote,
} from '../services/binanceService';

interface UseBinancePricesResult {
  prices: BinancePriceMap;
  usdtCopQuote: BinanceUsdtCopQuote | null;
  loading: boolean;
  connectedLive: boolean;
  lastUpdatedAt: number | null;
  refreshNow: () => Promise<void>;
}

const BINANCE_WS_BASE = 'wss://data-stream.binance.vision/stream?streams=';

export function useBinancePrices(symbols: string[]): UseBinancePricesResult {
  const [prices, setPrices] = useState<BinancePriceMap>({});
  const [usdtCopQuote, setUsdtCopQuote] = useState<BinanceUsdtCopQuote | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [connectedLive, setConnectedLive] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  const normalizedKey = useMemo(() => {
    const unique = Array.from(
      new Set(
        symbols
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z0-9]{2,12}$/.test(s)),
      ),
    ).sort();
    return unique.join(',');
  }, [symbols]);

  const activeSymbols = useMemo(
    () => (normalizedKey ? normalizedKey.split(',') : []),
    [normalizedKey],
  );

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadSnapshot = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const [tickerResult, copQuote] = await Promise.all([
          activeSymbols.length > 0
            ? fetchBinanceTickersSnapshot(activeSymbols, force)
            : Promise.resolve({ tickers: {}, missing: [] }),
          fetchBinanceUsdtCopRate(force),
        ]);

        if (!mountedRef.current) return;
        const now = Date.now();

        if (Object.keys(tickerResult.tickers).length > 0) {
          setPrices((prev) => ({
            ...prev,
            ...tickerResult.tickers,
          }));
          setLastUpdatedAt(now);
        }

        if (copQuote) {
          setUsdtCopQuote(copQuote);
          setLastUpdatedAt(now);
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [activeSymbols],
  );

  // Initial REST snapshot + periodic 45s safety sync (always active for USDTCOP too)
  useEffect(() => {
    void loadSnapshot(false);
    const intervalId = window.setInterval(() => {
      void loadSnapshot(false);
    }, 45_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadSnapshot]);

  // Real-time Binance WebSocket stream for USDTCOP + all non-USDT crypto pairs
  useEffect(() => {
    const streamNames = [
      'usdtcop@ticker',
      ...activeSymbols
        .filter((sym) => sym !== 'USDT')
        .map((sym) => `${sym.toLowerCase()}usdt@ticker`),
    ];

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;
    let lastFlush = 0;
    const pendingUpdates: BinancePriceMap = {};
    let pendingUsdtCop: BinanceUsdtCopQuote | null = null;

    const flushPending = () => {
      if (!mountedRef.current) return;
      const keys = Object.keys(pendingUpdates);
      let updated = false;

      if (keys.length > 0) {
        const batch: BinancePriceMap = {};
        for (const k of keys) {
          batch[k] = pendingUpdates[k];
          delete pendingUpdates[k];
        }
        setPrices((prev) => ({ ...prev, ...batch }));
        updated = true;
      }

      if (pendingUsdtCop) {
        setUsdtCopQuote(pendingUsdtCop);
        pendingUsdtCop = null;
        updated = true;
      }

      if (updated) {
        setLastUpdatedAt(Date.now());
        lastFlush = Date.now();
      }
    };

    const connect = () => {
      if (closedByCleanup) return;
      const streams = streamNames.join('/');

      try {
        ws = new WebSocket(`${BINANCE_WS_BASE}${streams}`);
      } catch {
        setConnectedLive(false);
        return;
      }

      ws.onopen = () => {
        if (mountedRef.current) setConnectedLive(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as {
            data?: { s?: string; c?: string; P?: string };
          };
          const payload = parsed.data;
          if (!payload?.s) return;

          const pair = payload.s.toUpperCase();
          const lastPrice = Number(payload.c);
          const change24hPct = Number(payload.P);
          if (!Number.isFinite(lastPrice) || lastPrice <= 0) return;

          if (pair === 'USDTCOP') {
            if (lastPrice >= 100 && lastPrice <= 100_000) {
              pendingUsdtCop = {
                rate: Math.round(lastPrice),
                exactPrice: lastPrice,
                change24hPct: Number.isFinite(change24hPct) ? change24hPct : 0,
                updatedAt: Date.now(),
                source: 'binance_spot',
              };
            }
          } else if (pair.endsWith('USDT')) {
            const base = pair.slice(0, -4);
            pendingUpdates[base] = {
              symbol: base,
              priceUSD: lastPrice,
              change24hPct: Number.isFinite(change24hPct)
                ? change24hPct
                : STABLECOIN_SYMBOLS.has(base)
                  ? 0
                  : 0,
              updatedAt: Date.now(),
            };
          }

          if (Date.now() - lastFlush >= 1200) {
            flushPending();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        if (mountedRef.current) setConnectedLive(false);
      };

      ws.onclose = () => {
        if (mountedRef.current) setConnectedLive(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();
    const flushInterval = window.setInterval(flushPending, 1500);

    return () => {
      closedByCleanup = true;
      window.clearInterval(flushInterval);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [activeSymbols]);

  const refreshNow = useCallback(async () => {
    await loadSnapshot(true);
  }, [loadSnapshot]);

  return {
    prices,
    usdtCopQuote,
    loading,
    connectedLive,
    lastUpdatedAt,
    refreshNow,
  };
}
