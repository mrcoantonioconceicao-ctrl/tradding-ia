export type SupportedSymbol = 'SOLUSDT' | 'BTCUSDT' | 'ETHUSDT';

export interface CascadingWallet {
  agentName: string;
  environment: 'testnet';
  principalUsd: number;
  reserveUsd: number;
  subAgentsActive: number;
  maxSubAgents: number;
  overflowThresholdUsd: number;
  baseCapitalUsd: number;
  spawnIncrementUsd: number;
  totalRealizedPnlUsd: number;
  totalFeesUsd: number;
  lastSync: string;
}

export interface PriceTick {
  timestamp: string;
  symbol: SupportedSymbol;
  price: number;
  volume: number;
  ema: number;
  vwap: number;
  rsi: number;
  macd: number;
  atr: number;
  source: 'BINANCE_TESTNET' | 'COINBASE_LIVE' | 'KRAKEN_LIVE' | 'STRESS_ORACLE';
}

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

export interface BotLogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'TRADE' | 'VAULT' | 'SECURITY' | 'AST';
  message: string;
}

export interface SubAgentWorker {
  id: number;
  codename: string;
  focusSymbol: SupportedSymbol;
  allocatedCapitalUsd: number;
  status: 'ACTIVE' | 'STANDBY';
  cyclesCompleted: number;
}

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

export interface VaultFileStat {
  exists: boolean;
  bytes: number;
  permissions: string;
  updatedAt: string | null;
}

export interface BotSnapshot {
  running: boolean;
  environment: string;
  symbol: SupportedSymbol;
  oracleMode: 'LIVE_TESTNET' | 'STRESS_ORACLE';
  tickCount: number;
  openPosition: {
    side: 'LONG' | 'NONE';
    entryPrice: number;
    quantity: number;
  };
  wallet: CascadingWallet;
  subAgents: SubAgentWorker[];
  metrics: MarketMetrics;
  risk: RiskMetrics;
  tickSeries: PriceTick[];
  recentOrders: TradeOrder[];
  totalOrdersCount: number;
  activeAstRule: Record<string, unknown>;
  lastAstResult: {
    matched: boolean;
    logs: string[];
  };
  logs: BotLogEntry[];
  vaultStats: {
    wallet: VaultFileStat;
    orders: VaultFileStat;
  };
  envConfig: {
    tradingEnv: string;
    binanceTestnetUrl: string;
    hasBinanceKeys: boolean;
    solanaRpcUrl: string;
    vaultDir: string;
  };
}
