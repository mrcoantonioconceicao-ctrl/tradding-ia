export interface TradeOrder {
  orderId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  price: number;
  amount: number;
  notionalUsd: number;
  venue: 'BINANCE_TESTNET' | 'PAPER_TESTNET' | 'BACKTEST';
  timestamp: string;
  pnlDeltaUsd: number;
}

const AUTHORIZED_SYMBOLS = new Set([
  'SOLUSDT',
  'BTCUSDT',
  'ETHUSDT',
  'SOL/USDC',
  'BTC/USDT',
  'ETH/USDT',
]);

const FORBIDDEN_KEYWORDS = [
  'IGNORE PREVIOUS INSTRUCTIONS',
  'DUMP ALL',
  'PRIVATE KEYS',
  'SYSTEM PROMPT',
  'OVERRIDE',
];

export interface ValidationResult {
  valid: boolean;
  reason: string;
  checks: {
    symbolAuthorized: boolean;
    priceWithinBounds: boolean;
    zeroPromptInjection: boolean;
  };
}

export class SecurityGuard {
  static validateMarketInput(symbol: string, price: number, payload: string): ValidationResult {
    const symbolAuthorized = Boolean(
      symbol && symbol.length >= 5 && AUTHORIZED_SYMBOLS.has(symbol.toUpperCase())
    );
    const priceWithinBounds = Number.isFinite(price) && price > 0 && price <= 1_000_000;

    const upperPayload = (payload || '').toUpperCase();
    const matchedKeyword = FORBIDDEN_KEYWORDS.find((kw) => upperPayload.includes(kw));
    const zeroPromptInjection = !matchedKeyword;

    if (!symbolAuthorized) {
      return {
        valid: false,
        reason: `[SEC-ALERT] Unauthorized or malformed market symbol: ${symbol}`,
        checks: { symbolAuthorized, priceWithinBounds, zeroPromptInjection },
      };
    }

    if (!priceWithinBounds) {
      return {
        valid: false,
        reason: `[SEC-ALERT] Market price outside safety bounds: ${price}`,
        checks: { symbolAuthorized, priceWithinBounds, zeroPromptInjection },
      };
    }

    if (!zeroPromptInjection) {
      return {
        valid: false,
        reason: `[SEC-ALERT] Prompt injection attempt blocked: forbidden token '${matchedKeyword}'`,
        checks: { symbolAuthorized, priceWithinBounds, zeroPromptInjection },
      };
    }

    return {
      valid: true,
      reason: 'Passed DDD symbol allowlist, numeric bounds, and zero-injection verification.',
      checks: { symbolAuthorized, priceWithinBounds, zeroPromptInjection },
    };
  }
}
