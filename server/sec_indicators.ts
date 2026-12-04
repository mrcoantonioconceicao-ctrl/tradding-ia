export interface MarketMetrics {
  rsi: number;
  ema: number;
  emaSlow: number;
  macd: number;
  atr: number;
  vwap: number;
  signal: 'BUY' | 'SELL' | 'HOLD';
}

export interface RiskMetrics {
  maxDrawdownPct: number;
  exposureSolPct: number;
  exposureBtcPct: number;
  exposureEthPct: number;
  apiLatencyMs: number;
  riskStatus: 'CONTROLLED' | 'HIGH_LATENCY' | 'ELEVATED_DRAWDOWN';
}

function computeEma(series: number[], period: number): number {
  if (series.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = series[0];
  for (let i = 1; i < series.length; i++) {
    ema = series[i] * k + ema * (1 - k);
  }
  return ema;
}

function computeRsi(prices: number[], period = 14): number {
  if (prices.length < 2) return 50.0;
  const start = Math.max(1, prices.length - period);
  let gains = 0;
  let losses = 0;
  let count = 0;

  for (let i = start; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
    count++;
  }

  if (count === 0) return 50.0;
  const avgGain = gains / count;
  const avgLoss = losses / count;
  if (avgLoss === 0) return avgGain === 0 ? 50.0 : 82.5;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function calculateMarketMetrics(prices: number[], volumes: number[]): MarketMetrics {
  const currentPrice = prices.length > 0 ? prices[prices.length - 1] : 0;
  const ema = computeEma(prices, 9);
  const emaSlow = computeEma(prices, 21);
  const ema12 = computeEma(prices, 12);
  const ema26 = computeEma(prices, 26);
  const macd = ema12 - ema26;
  const rsi = computeRsi(prices, 14);

  // Average True Range approximation over consecutive ticks
  let atr = 0;
  if (prices.length >= 2) {
    const window = prices.slice(-14);
    let trSum = 0;
    for (let i = 1; i < window.length; i++) {
      trSum += Math.abs(window[i] - window[i - 1]);
    }
    atr = trSum / Math.max(1, window.length - 1);
  }

  let pvSum = 0;
  let vSum = 0;
  for (let i = 0; i < prices.length; i++) {
    const v = volumes[i] ?? 1;
    pvSum += prices[i] * v;
    vSum += v;
  }
  const vwap = vSum > 0 ? pvSum / vSum : currentPrice;

  let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  if (prices.length >= 3) {
    if ((currentPrice > ema && rsi < 68) || rsi <= 34) {
      signal = 'BUY';
    } else if ((currentPrice < ema && rsi > 38) || rsi >= 72) {
      signal = 'SELL';
    }
  }

  return {
    rsi: Number(rsi.toFixed(2)),
    ema: Number(ema.toFixed(4)),
    emaSlow: Number(emaSlow.toFixed(4)),
    macd: Number(macd.toFixed(4)),
    atr: Number(atr.toFixed(4)),
    vwap: Number(vwap.toFixed(4)),
    signal,
  };
}

export function evaluateRiskMetrics(
  equityCurve: number[],
  latencyMs: number,
  activeSymbol: string
): RiskMetrics {
  let peak = equityCurve[0] ?? 50;
  let maxDrawdown = 0;
  for (const val of equityCurve) {
    if (val > peak) peak = val;
    const dd = peak > 0 ? ((val - peak) / peak) * 100 : 0;
    if (dd < maxDrawdown) maxDrawdown = dd;
  }

  const exposureSolPct = activeSymbol === 'SOLUSDT' ? 55 : 20;
  const exposureBtcPct = activeSymbol === 'BTCUSDT' ? 55 : 25;
  const exposureEthPct = activeSymbol === 'ETHUSDT' ? 55 : 20;

  let riskStatus: RiskMetrics['riskStatus'] = 'CONTROLLED';
  if (latencyMs > 850) {
    riskStatus = 'HIGH_LATENCY';
  } else if (maxDrawdown < -5.0) {
    riskStatus = 'ELEVATED_DRAWDOWN';
  }

  return {
    maxDrawdownPct: Number(maxDrawdown.toFixed(2)),
    exposureSolPct,
    exposureBtcPct,
    exposureEthPct,
    apiLatencyMs: Math.round(latencyMs),
    riskStatus,
  };
}
