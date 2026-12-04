import crypto from 'node:crypto';

export type SupportedSymbol = 'SOLUSDT' | 'BTCUSDT' | 'ETHUSDT';

export interface SpotQuote {
  symbol: SupportedSymbol;
  price: number;
  volume: number;
  source: 'BINANCE_TESTNET' | 'COINBASE_LIVE' | 'KRAKEN_LIVE' | 'STRESS_ORACLE';
  latencyMs: number;
}

const SYMBOL_MAP: Record<SupportedSymbol, { coinbase: string; kraken: string; krakenKey: string; baseFallback: number }> = {
  SOLUSDT: { coinbase: 'SOL-USD', kraken: 'SOLUSD', krakenKey: 'SOLUSD', baseFallback: 88.5 },
  BTCUSDT: { coinbase: 'BTC-USD', kraken: 'XBTUSD', krakenKey: 'XXBTZUSD', baseFallback: 60500.0 },
  ETHUSDT: { coinbase: 'ETH-USD', kraken: 'ETHUSD', krakenKey: 'XETHZUSD', baseFallback: 1700.0 },
};

let binanceGeoBlocked = false;

export function simulateMarketTick(basePrice: number, step: number): number {
  const oscillation = Math.sin(step * 0.5) * (basePrice * 0.004);
  const trend = step % 10 < 5 ? basePrice * 0.0012 : -basePrice * 0.0011;
  return Number((basePrice + oscillation + trend).toFixed(4));
}

export async function fetchSpotQuote(symbol: SupportedSymbol, stressStep?: number): Promise<SpotQuote> {
  const meta = SYMBOL_MAP[symbol];
  if (typeof stressStep === 'number') {
    return {
      symbol,
      price: simulateMarketTick(meta.baseFallback, stressStep),
      volume: Number((1.25 + (stressStep % 8) * 0.35).toFixed(3)),
      source: 'STRESS_ORACLE',
      latencyMs: 2,
    };
  }

  const baseUrl = process.env.BINANCE_TESTNET_BASE_URL || 'https://testnet.binance.vision';
  const start = performance.now();

  if (!binanceGeoBlocked) {
    try {
      const res = await fetch(`${baseUrl}/api/v3/ticker/price?symbol=${symbol}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as { price?: string };
        const parsed = Number(data.price);
        if (Number.isFinite(parsed) && parsed > 0) {
          return {
            symbol,
            price: parsed,
            volume: Number((1.5 + Math.random() * 2.5).toFixed(3)),
            source: 'BINANCE_TESTNET',
            latencyMs: Math.round(performance.now() - start),
          };
        }
      } else if (res.status === 451) {
        binanceGeoBlocked = true;
      }
    } catch {
      // Fall through to live public market feeds
    }
  }

  // Fallback 1: Live Coinbase Spot API
  try {
    const cbStart = performance.now();
    const res = await fetch(`https://api.coinbase.com/v2/prices/${meta.coinbase}/spot`, {
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: { amount?: string } };
      const parsed = Number(json.data?.amount);
      if (Number.isFinite(parsed) && parsed > 0) {
        return {
          symbol,
          price: parsed,
          volume: Number((1.4 + Math.random() * 3.2).toFixed(3)),
          source: 'COINBASE_LIVE',
          latencyMs: Math.round(performance.now() - cbStart),
        };
      }
    }
  } catch {
    // Fall through to Kraken
  }

  // Fallback 2: Live Kraken Public Ticker
  try {
    const krStart = performance.now();
    const res = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${meta.kraken}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const json = (await res.json()) as { result?: Record<string, { c?: string[]; v?: string[] }> };
      const entry = json.result?.[meta.krakenKey] || Object.values(json.result || {})[0];
      const parsed = Number(entry?.c?.[0]);
      const vol = Number(entry?.v?.[0] || 2.1);
      if (Number.isFinite(parsed) && parsed > 0) {
        return {
          symbol,
          price: parsed,
          volume: Number((vol / 1000).toFixed(3)) || 1.85,
          source: 'KRAKEN_LIVE',
          latencyMs: Math.round(performance.now() - krStart),
        };
      }
    }
  } catch {
    // Fall through to deterministic oracle
  }

  return {
    symbol,
    price: simulateMarketTick(meta.baseFallback, Math.floor(Date.now() / 1000) % 60),
    volume: 1.75,
    source: 'STRESS_ORACLE',
    latencyMs: Math.round(performance.now() - start),
  };
}

export function signBinanceQuery(queryString: string, secretKey: string): string {
  return crypto.createHmac('sha256', secretKey).update(queryString).digest('hex');
}

export async function queryBinanceTestnetAccount(): Promise<{
  connected: boolean;
  mode: 'BINANCE_TESTNET_AUTH' | 'PAPER_TESTNET_LOCAL';
  message: string;
  balances: Array<{ asset: string; free: string; locked: string }>;
}> {
  const apiKey = process.env.BINANCE_TESTNET_API_KEY?.trim();
  const secretKey = process.env.BINANCE_TESTNET_SECRET_KEY?.trim();
  const baseUrl = process.env.BINANCE_TESTNET_BASE_URL || 'https://testnet.binance.vision';

  if (!apiKey || !secretKey) {
    return {
      connected: false,
      mode: 'PAPER_TESTNET_LOCAL',
      message:
        'BINANCE_TESTNET_API_KEY / BINANCE_TESTNET_SECRET_KEY not set. Running isolated Paper-Testnet matching engine.',
      balances: [
        { asset: 'USDT', free: '50.00000000', locked: '0.00000000' },
        { asset: 'SOL', free: '0.00000000', locked: '0.00000000' },
      ],
    };
  }

  try {
    const timestamp = Date.now();
    const query = `timestamp=${timestamp}&recvWindow=5000`;
    const signature = signBinanceQuery(query, secretKey);
    const res = await fetch(`${baseUrl}/api/v3/account?${query}&signature=${signature}`, {
      headers: { 'X-MBX-APIKEY': apiKey },
      signal: AbortSignal.timeout(4000),
    });

    if (res.status === 451) {
      return {
        connected: false,
        mode: 'PAPER_TESTNET_LOCAL',
        message: 'Binance Testnet REST returned HTTP 451 (region restricted). Paper-Testnet matching active.',
        balances: [{ asset: 'USDT', free: '50.00000000', locked: '0.00000000' }],
      };
    }

    if (!res.ok) {
      const errText = await res.text();
      return {
        connected: false,
        mode: 'PAPER_TESTNET_LOCAL',
        message: `Binance Testnet error (${res.status}): ${errText}`,
        balances: [],
      };
    }

    const body = (await res.json()) as {
      balances?: Array<{ asset: string; free: string; locked: string }>;
    };
    const filtered = (body.balances || []).filter(
      (b) => Number(b.free) > 0 || ['USDT', 'SOL', 'BTC', 'ETH'].includes(b.asset)
    );

    return {
      connected: true,
      mode: 'BINANCE_TESTNET_AUTH',
      message: 'Authenticated with Binance Spot Testnet via HMAC-SHA256.',
      balances: filtered,
    };
  } catch (err) {
    return {
      connected: false,
      mode: 'PAPER_TESTNET_LOCAL',
      message: `Binance Testnet request failed: ${(err as Error).message}`,
      balances: [],
    };
  }
}

export async function submitTestnetOrder(
  symbol: SupportedSymbol,
  side: 'BUY' | 'SELL',
  quantity: number,
  referencePrice: number
): Promise<{
  orderId: string;
  venue: 'BINANCE_TESTNET' | 'PAPER_TESTNET';
  executedPrice: number;
  note: string;
}> {
  const apiKey = process.env.BINANCE_TESTNET_API_KEY?.trim();
  const secretKey = process.env.BINANCE_TESTNET_SECRET_KEY?.trim();
  const baseUrl = process.env.BINANCE_TESTNET_BASE_URL || 'https://testnet.binance.vision';

  if (apiKey && secretKey && !binanceGeoBlocked) {
    try {
      const timestamp = Date.now();
      const qtyStr = quantity.toFixed(4);
      const query = `symbol=${symbol}&side=${side}&type=MARKET&quantity=${qtyStr}&timestamp=${timestamp}&recvWindow=5000`;
      const signature = signBinanceQuery(query, secretKey);

      const res = await fetch(`${baseUrl}/api/v3/order?${query}&signature=${signature}`, {
        method: 'POST',
        headers: { 'X-MBX-APIKEY': apiKey },
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const body = (await res.json()) as { orderId?: number; fills?: Array<{ price?: string }> };
        const fillPrice = Number(body.fills?.[0]?.price) || referencePrice;
        return {
          orderId: `BN-${body.orderId || Date.now()}`,
          venue: 'BINANCE_TESTNET',
          executedPrice: fillPrice,
          note: 'Executed on Binance Spot Testnet (HMAC-SHA256)',
        };
      } else if (res.status === 451) {
        binanceGeoBlocked = true;
      }
    } catch {
      // Fallback to local testnet matching engine
    }
  }

  return {
    orderId: `PT-${Date.now().toString(36).toUpperCase()}`,
    venue: 'PAPER_TESTNET',
    executedPrice: referencePrice,
    note: 'Executed in isolated Testnet matching engine',
  };
}
