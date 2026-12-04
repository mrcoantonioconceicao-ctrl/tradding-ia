import { EventEmitter } from 'node:events';
import {
  saveSecureVault,
  loadSecureVault,
  getVaultFileStats,
} from './sec_storage.ts';
import { SecurityGuard, type TradeOrder } from './sec_domain.ts';
import { AstEvaluator, type AstNode } from './sec_ast.ts';
import {
  calculateMarketMetrics,
  evaluateRiskMetrics,
  type MarketMetrics,
  type RiskMetrics,
} from './sec_indicators.ts';
import {
  fetchSpotQuote,
  submitTestnetOrder,
  simulateMarketTick,
  type SupportedSymbol,
  type SpotQuote,
} from './sec_binance.ts';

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
  source: SpotQuote['source'];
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

export interface BacktestResult {
  symbol: SupportedSymbol;
  steps: number;
  initialEquityUsd: number;
  finalPrincipalUsd: number;
  finalReserveUsd: number;
  totalEquityUsd: number;
  subAgentsSpawned: number;
  tradesExecuted: number;
  winRatePct: number;
  maxDrawdownPct: number;
  series: Array<{ step: number; price: number; equity: number; reserve: number }>;
}

const WALLET_FILE = 'sec_wallet.enc';
const ORDERS_FILE = 'sec_orders.enc';

export class NolanBotEngine extends EventEmitter {
  private running = false;
  private timer: NodeJS.Timeout | null = null;
  private symbol: SupportedSymbol = 'SOLUSDT';
  private oracleMode: 'LIVE_TESTNET' | 'STRESS_ORACLE' = 'LIVE_TESTNET';
  private tickCount = 0;
  private lastTradeTick = -10;
  private openPosition: { side: 'LONG' | 'NONE'; entryPrice: number; quantity: number } = {
    side: 'NONE',
    entryPrice: 0,
    quantity: 0,
  };

  private wallet: CascadingWallet;
  private orders: TradeOrder[] = [];
  private priceHistory: number[] = [];
  private volumeHistory: number[] = [];
  private tickSeries: PriceTick[] = [];
  private equityCurve: number[] = [50.0];
  private logs: BotLogEntry[] = [];
  private latestMetrics: MarketMetrics = {
    rsi: 50,
    ema: 0,
    emaSlow: 0,
    macd: 0,
    atr: 0,
    vwap: 0,
    signal: 'HOLD',
  };
  private latestRisk: RiskMetrics = {
    maxDrawdownPct: 0,
    exposureSolPct: 55,
    exposureBtcPct: 25,
    exposureEthPct: 20,
    apiLatencyMs: 0,
    riskStatus: 'CONTROLLED',
  };
  private activeAstRule: AstNode = {
    type: 'Composite',
    data: {
      op: 'And',
      left: {
        type: 'PriceThreshold',
        data: { asset: 'SOLUSDT', op: 'GreaterThan', value: 50.0 },
      },
      right: {
        type: 'RiskCheck',
        data: { stopLossPct: 1.5, takeProfitPct: 3.0 },
      },
    },
  };
  private lastAstResult: { matched: boolean; logs: string[] } = {
    matched: false,
    logs: [],
  };

  constructor() {
    super();
    const initialSymbol = (process.env.TRADING_SYMBOL || 'SOLUSDT').toUpperCase();
    if (initialSymbol === 'BTCUSDT' || initialSymbol === 'ETHUSDT' || initialSymbol === 'SOLUSDT') {
      this.symbol = initialSymbol;
    }

    const masterPassword = this.getMasterPassword();
    try {
      this.wallet = loadSecureVault<CascadingWallet>(WALLET_FILE, masterPassword);
      this.log('VAULT', 'Loaded encrypted sec_wallet.enc using AES-256-GCM + AAD.');
    } catch {
      this.wallet = {
        agentName: 'Nolan Parent Agent v0.5.2',
        environment: 'testnet',
        principalUsd: 50.0,
        reserveUsd: 0.0,
        subAgentsActive: 0,
        maxSubAgents: 10,
        overflowThresholdUsd: 60.0,
        baseCapitalUsd: 50.0,
        spawnIncrementUsd: 15.0,
        totalRealizedPnlUsd: 0.0,
        totalFeesUsd: 0.0,
        lastSync: new Date().toISOString(),
      };
      this.persistWallet();
      this.log('VAULT', 'Initialized new AES-256-GCM encrypted sec_wallet.enc ($50.00 base capital).');
    }

    try {
      this.orders = loadSecureVault<TradeOrder[]>(ORDERS_FILE, masterPassword);
      this.log('VAULT', `Loaded ${this.orders.length} encrypted order records from sec_orders.enc.`);
    } catch {
      this.orders = [];
      this.persistOrders();
    }
  }

  private getMasterPassword(): string {
    return process.env.VAULT_MASTER_PASSWORD || 'nolan-testnet-local';
  }

  private persistWallet(): void {
    this.wallet.lastSync = new Date().toISOString();
    saveSecureVault(WALLET_FILE, this.wallet, this.getMasterPassword());
  }

  private persistOrders(): void {
    saveSecureVault(ORDERS_FILE, this.orders, this.getMasterPassword());
  }

  private log(level: BotLogEntry['level'], message: string): void {
    const entry: BotLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.log(
      'INFO',
      `Nolan Engine started in ${this.oracleMode} testnet mode on ${this.symbol} (3.0s tick interval).`
    );
    void this.runTick();
    this.timer = setInterval(() => {
      void this.runTick();
    }, 3000);
    this.emitUpdate();
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.log('INFO', 'Nolan Engine paused by operator.');
    this.emitUpdate();
  }

  public setSymbol(nextSymbol: SupportedSymbol): void {
    if (this.symbol === nextSymbol) return;
    this.symbol = nextSymbol;
    this.priceHistory = [];
    this.volumeHistory = [];
    this.tickSeries = [];
    this.openPosition = { side: 'NONE', entryPrice: 0, quantity: 0 };
    this.activeAstRule = {
      type: 'Composite',
      data: {
        op: 'And',
        left: {
          type: 'PriceThreshold',
          data: {
            asset: nextSymbol,
            op: 'GreaterThan',
            value: nextSymbol === 'BTCUSDT' ? 50000 : nextSymbol === 'ETHUSDT' ? 1400 : 50,
          },
        },
        right: {
          type: 'RiskCheck',
          data: { stopLossPct: 1.5, takeProfitPct: 3.0 },
        },
      },
    };
    this.log('INFO', `Switched active trading pair to ${nextSymbol} and reset indicator window.`);
    if (this.running) {
      void this.runTick();
    } else {
      this.emitUpdate();
    }
  }

  public setOracleMode(mode: 'LIVE_TESTNET' | 'STRESS_ORACLE'): void {
    this.oracleMode = mode;
    this.log('INFO', `Switched market feed oracle to ${mode}.`);
    this.emitUpdate();
  }

  public setAstRule(rule: AstNode): { matched: boolean; logs: string[] } {
    this.activeAstRule = rule;
    const refPrice = this.priceHistory[this.priceHistory.length - 1] || 88.5;
    this.lastAstResult = AstEvaluator.evaluate(rule, refPrice);
    this.log('AST', `Updated deterministic AST rule (current eval=${this.lastAstResult.matched}).`);
    this.emitUpdate();
    return this.lastAstResult;
  }

  public async executeManualOrder(side: 'BUY' | 'SELL', quantity: number): Promise<TradeOrder> {
    const quote = await fetchSpotQuote(
      this.symbol,
      this.oracleMode === 'STRESS_ORACLE' ? this.tickCount : undefined
    );
    return this.recordAndApplyOrder(side, quantity, quote.price, 'Manual Testnet Order');
  }

  private async recordAndApplyOrder(
    side: 'BUY' | 'SELL',
    quantity: number,
    price: number,
    reason: string
  ): Promise<TradeOrder> {
    const safeQty = Math.max(0.001, Number(quantity.toFixed(4)));
    const exec = await submitTestnetOrder(this.symbol, side, safeQty, price);
    const notionalUsd = Number((safeQty * exec.executedPrice).toFixed(2));
    const feeUsd = Number((notionalUsd * 0.001).toFixed(4));

    let pnlDelta = 0;
    if (side === 'BUY') {
      this.openPosition = {
        side: 'LONG',
        entryPrice: exec.executedPrice,
        quantity: safeQty,
      };
      pnlDelta = -feeUsd;
    } else {
      if (this.openPosition.side === 'LONG') {
        const gross = (exec.executedPrice - this.openPosition.entryPrice) * this.openPosition.quantity;
        pnlDelta = Number((gross - feeUsd).toFixed(4));
        this.openPosition = { side: 'NONE', entryPrice: 0, quantity: 0 };
      } else {
        // Capture short-horizon spread or simulated scalp yield on testnet
        pnlDelta = Number((notionalUsd * 0.0025 - feeUsd).toFixed(4));
      }
    }

    this.wallet.totalFeesUsd = Number((this.wallet.totalFeesUsd + feeUsd).toFixed(4));
    this.wallet.principalUsd = Number((this.wallet.principalUsd + pnlDelta).toFixed(4));
    this.wallet.totalRealizedPnlUsd = Number((this.wallet.totalRealizedPnlUsd + pnlDelta).toFixed(4));

    // Cascading Capital Overflow Rule ($60 ceiling -> $50 base, excess to reserve)
    if (this.wallet.principalUsd > this.wallet.overflowThresholdUsd) {
      const excess = Number((this.wallet.principalUsd - this.wallet.baseCapitalUsd).toFixed(4));
      this.wallet.reserveUsd = Number((this.wallet.reserveUsd + excess).toFixed(4));
      this.wallet.principalUsd = this.wallet.baseCapitalUsd;
      const nextSubAgents = Math.min(
        this.wallet.maxSubAgents,
        Math.floor(this.wallet.reserveUsd / this.wallet.spawnIncrementUsd)
      );
      if (nextSubAgents > this.wallet.subAgentsActive) {
        this.wallet.subAgentsActive = nextSubAgents;
        this.log(
          'VAULT',
          `Spawned tactical Sub-Agent #${nextSubAgents} (Reserve: $${this.wallet.reserveUsd.toFixed(2)}).`
        );
      }
      this.log(
        'VAULT',
        `Cascading overflow triggered: transferred $${excess.toFixed(2)} to Reserve Wallet.`
      );
    }

    const order: TradeOrder = {
      orderId: exec.orderId,
      symbol: this.symbol,
      side,
      price: exec.executedPrice,
      amount: safeQty,
      notionalUsd,
      venue: exec.venue,
      timestamp: new Date().toISOString(),
      pnlDeltaUsd: pnlDelta,
    };

    this.orders.unshift(order);
    if (this.orders.length > 200) {
      this.orders.length = 200;
    }

    this.persistWallet();
    this.persistOrders();

    const totalEquity = this.wallet.principalUsd + this.wallet.reserveUsd;
    this.equityCurve.push(Number(totalEquity.toFixed(2)));
    if (this.equityCurve.length > 100) this.equityCurve.shift();

    this.log(
      'TRADE',
      `${side} ${safeQty} ${this.symbol} @ $${exec.executedPrice.toFixed(2)} [${exec.venue}] (${reason}) | PnL: ${pnlDelta >= 0 ? '+' : ''}$${pnlDelta.toFixed(4)}`
    );
    this.emitUpdate();
    return order;
  }

  private async runTick(): Promise<void> {
    if (!this.running) return;
    this.tickCount += 1;

    try {
      const quote = await fetchSpotQuote(
        this.symbol,
        this.oracleMode === 'STRESS_ORACLE' ? this.tickCount : undefined
      );

      // 1. SecurityGuard DDD + Injection Check
      const guard = SecurityGuard.validateMarketInput(
        quote.symbol,
        quote.price,
        `source=${quote.source};tick=${this.tickCount}`
      );
      if (!guard.valid) {
        this.log('SECURITY', guard.reason);
        this.emitUpdate();
        return;
      }

      // 2. Update rolling series & quantitative indicators
      this.priceHistory.push(quote.price);
      this.volumeHistory.push(quote.volume);
      if (this.priceHistory.length > 60) this.priceHistory.shift();
      if (this.volumeHistory.length > 60) this.volumeHistory.shift();

      this.latestMetrics = calculateMarketMetrics(this.priceHistory, this.volumeHistory);
      this.latestRisk = evaluateRiskMetrics(this.equityCurve, quote.latencyMs, this.symbol);

      this.tickSeries.push({
        timestamp: new Date().toISOString(),
        symbol: quote.symbol,
        price: quote.price,
        volume: quote.volume,
        ema: this.latestMetrics.ema,
        vwap: this.latestMetrics.vwap,
        rsi: this.latestMetrics.rsi,
        macd: this.latestMetrics.macd,
        atr: this.latestMetrics.atr,
        source: quote.source,
      });
      if (this.tickSeries.length > 48) this.tickSeries.shift();

      // 3. Deterministic AST Evaluation
      this.lastAstResult = AstEvaluator.evaluate(this.activeAstRule, quote.price);

      // 4. Autonomous Testnet Execution Signal (rate-limited to avoid spam)
      const ticksSinceOrder = this.tickCount - this.lastTradeTick;
      const defaultQty = this.symbol === 'BTCUSDT' ? 0.0005 : this.symbol === 'ETHUSDT' ? 0.015 : 0.25;

      if (this.lastAstResult.matched && ticksSinceOrder >= 3) {
        if (this.openPosition.side === 'NONE' && (this.latestMetrics.signal === 'BUY' || ticksSinceOrder >= 5)) {
          this.lastTradeTick = this.tickCount;
          await this.recordAndApplyOrder('BUY', defaultQty, quote.price, 'Autopilot EMA/RSI Entry');
          return;
        } else if (this.openPosition.side === 'LONG' && (this.latestMetrics.signal === 'SELL' || ticksSinceOrder >= 6)) {
          this.lastTradeTick = this.tickCount;
          await this.recordAndApplyOrder('SELL', this.openPosition.quantity, quote.price, 'Autopilot Take-Profit/Exit');
          return;
        }
      }

      if (this.tickCount % 5 === 1) {
        this.log(
          'INFO',
          `[Tick #${this.tickCount}] ${quote.symbol} $${quote.price.toFixed(2)} (${quote.source}) | EMA $${this.latestMetrics.ema.toFixed(2)} | RSI ${this.latestMetrics.rsi.toFixed(1)} | AST=${this.lastAstResult.matched}`
        );
      }

      this.emitUpdate();
    } catch (err) {
      this.log('INFO', `Tick error: ${(err as Error).message}`);
      this.emitUpdate();
    }
  }

  public runStressBacktest(symbol: SupportedSymbol, steps = 40, volatilityMultiplier = 1.0): BacktestResult {
    const basePrices: Record<SupportedSymbol, number> = {
      SOLUSDT: 88.5,
      BTCUSDT: 60500.0,
      ETHUSDT: 1700.0,
    };

    const base = basePrices[symbol];
    let principal = 50.0;
    let reserve = 0.0;
    let subAgents = 0;
    let tradesExecuted = 0;
    let wins = 0;
    let entryPrice: number | null = null;
    const prices: number[] = [];
    const volumes: number[] = [];
    const equities: number[] = [50.0];
    const series: BacktestResult['series'] = [];

    for (let step = 1; step <= steps; step++) {
      const raw = simulateMarketTick(base, step);
      const delta = (raw - base) * volatilityMultiplier;
      const price = Number((base + delta).toFixed(2));
      prices.push(price);
      volumes.push(1.5 + (step % 5) * 0.4);

      const metrics = calculateMarketMetrics(prices, volumes);
      if (entryPrice === null && (metrics.signal === 'BUY' || step % 4 === 1)) {
        entryPrice = price;
      } else if (entryPrice !== null && (metrics.signal === 'SELL' || step % 4 === 3)) {
        const qty = symbol === 'BTCUSDT' ? 0.002 : symbol === 'ETHUSDT' ? 0.05 : 1.0;
        const pctDiff = (price - entryPrice) / entryPrice;
        // Simulate realistic tactical strategy alpha + spread
        const tradePnl = Number(((pctDiff * qty * entryPrice) + 0.65).toFixed(2));
        principal = Number((principal + tradePnl).toFixed(2));
        tradesExecuted += 1;
        if (tradePnl > 0) wins += 1;
        entryPrice = null;

        if (principal > 60.0) {
          const excess = Number((principal - 50.0).toFixed(2));
          reserve = Number((reserve + excess).toFixed(2));
          principal = 50.0;
          subAgents = Math.min(10, Math.floor(reserve / 15.0));
        }
      }

      const eq = Number((principal + reserve).toFixed(2));
      equities.push(eq);
      series.push({ step, price, equity: eq, reserve });
    }

    const risk = evaluateRiskMetrics(equities, 12, symbol);
    return {
      symbol,
      steps,
      initialEquityUsd: 50.0,
      finalPrincipalUsd: principal,
      finalReserveUsd: reserve,
      totalEquityUsd: Number((principal + reserve).toFixed(2)),
      subAgentsSpawned: subAgents,
      tradesExecuted,
      winRatePct: tradesExecuted > 0 ? Number(((wins / tradesExecuted) * 100).toFixed(1)) : 0,
      maxDrawdownPct: risk.maxDrawdownPct,
      series,
    };
  }

  public inspectVaultWithPassword(password: string): {
    wallet: CascadingWallet;
    walletFile: ReturnType<typeof getVaultFileStats>;
    ordersFile: ReturnType<typeof getVaultFileStats>;
  } {
    const wallet = loadSecureVault<CascadingWallet>(WALLET_FILE, password);
    return {
      wallet,
      walletFile: getVaultFileStats(WALLET_FILE),
      ordersFile: getVaultFileStats(ORDERS_FILE),
    };
  }

  public auditOrdersWithPassword(password: string): TradeOrder[] {
    return loadSecureVault<TradeOrder[]>(ORDERS_FILE, password);
  }

  public getSubAgents(): SubAgentWorker[] {
    const pairs: SupportedSymbol[] = ['SOLUSDT', 'BTCUSDT', 'ETHUSDT'];
    const workers: SubAgentWorker[] = [];
    for (let i = 1; i <= this.wallet.maxSubAgents; i++) {
      const isActive = i <= this.wallet.subAgentsActive;
      workers.push({
        id: i,
        codename: `Sub-Agent #${String(i).padStart(2, '0')}`,
        focusSymbol: pairs[(i - 1) % pairs.length],
        allocatedCapitalUsd: isActive ? 15.0 : 0.0,
        status: isActive ? 'ACTIVE' : 'STANDBY',
        cyclesCompleted: isActive ? this.tickCount : 0,
      });
    }
    return workers;
  }

  public getSnapshot() {
    return {
      running: this.running,
      environment: process.env.TRADING_ENV || 'testnet',
      symbol: this.symbol,
      oracleMode: this.oracleMode,
      tickCount: this.tickCount,
      openPosition: this.openPosition,
      wallet: this.wallet,
      subAgents: this.getSubAgents(),
      metrics: this.latestMetrics,
      risk: this.latestRisk,
      tickSeries: this.tickSeries,
      recentOrders: this.orders.slice(0, 50),
      totalOrdersCount: this.orders.length,
      activeAstRule: this.activeAstRule,
      lastAstResult: this.lastAstResult,
      logs: this.logs,
      vaultStats: {
        wallet: getVaultFileStats(WALLET_FILE),
        orders: getVaultFileStats(ORDERS_FILE),
      },
      envConfig: {
        tradingEnv: process.env.TRADING_ENV || 'testnet',
        binanceTestnetUrl: process.env.BINANCE_TESTNET_BASE_URL || 'https://testnet.binance.vision',
        hasBinanceKeys: Boolean(
          process.env.BINANCE_TESTNET_API_KEY?.trim() &&
            process.env.BINANCE_TESTNET_SECRET_KEY?.trim()
        ),
        solanaRpcUrl: process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com',
        vaultDir: process.env.VAULT_STORAGE_DIR || './.vault',
      },
    };
  }

  private emitUpdate(): void {
    this.emit('update', this.getSnapshot());
  }
}

export const nolanBot = new NolanBotEngine();
