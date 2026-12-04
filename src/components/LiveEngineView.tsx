import { useState } from 'react';
import type { BotSnapshot, SupportedSymbol } from '../types';
import { PriceChart } from './PriceChart';

interface LiveEngineViewProps {
  snapshot: BotSnapshot;
  onSelectSymbol: (symbol: SupportedSymbol) => Promise<void>;
  onSelectOracle: (mode: 'LIVE_TESTNET' | 'STRESS_ORACLE') => Promise<void>;
  onManualTrade: (side: 'BUY' | 'SELL', quantity: number) => Promise<void>;
}

const SYMBOLS: SupportedSymbol[] = ['SOLUSDT', 'BTCUSDT', 'ETHUSDT'];

export function LiveEngineView({
  snapshot,
  onSelectSymbol,
  onSelectOracle,
  onManualTrade,
}: LiveEngineViewProps) {
  const [quantity, setQuantity] = useState('0.15');
  const [submitting, setSubmitting] = useState(false);
  const [tradeFeedback, setTradeFeedback] = useState<string | null>(null);

  const latestTick = snapshot.tickSeries[snapshot.tickSeries.length - 1];
  const currentPrice = latestTick?.price ?? 0;
  const totalEquity = snapshot.wallet.principalUsd + snapshot.wallet.reserveUsd;

  const handleOrder = async (side: 'BUY' | 'SELL') => {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setTradeFeedback('Enter a valid positive order quantity.');
      return;
    }
    setSubmitting(true);
    setTradeFeedback(null);
    try {
      await onManualTrade(side, qty);
      setTradeFeedback(`${side} ${qty} ${snapshot.symbol} submitted to Testnet.`);
    } catch (err) {
      setTradeFeedback((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800 bg-[#121821] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-400">Active Spot Price · {snapshot.symbol}</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {currentPrice > 0 ? `$${currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Syncing...'}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Signal: {snapshot.metrics.signal} · Tick #{snapshot.tickCount}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Nolan Principal / Reserve</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            ${snapshot.wallet.principalUsd.toFixed(2)}{' '}
            <span className="text-sm font-normal text-slate-400">
              / ${snapshot.wallet.reserveUsd.toFixed(2)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Total Equity: ${totalEquity.toFixed(2)} · {snapshot.wallet.subAgentsActive}/{snapshot.wallet.maxSubAgents} Sub-Agents
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Realized Testnet PnL</p>
          <p
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              snapshot.wallet.totalRealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {snapshot.wallet.totalRealizedPnlUsd >= 0 ? '+' : ''}$
            {snapshot.wallet.totalRealizedPnlUsd.toFixed(4)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Orders: {snapshot.totalOrdersCount} · Fees: ${snapshot.wallet.totalFeesUsd.toFixed(4)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Risk & API Latency</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {snapshot.risk.apiLatencyMs} ms
          </p>
          <p
            className={`mt-1 text-xs font-mono tabular-nums ${
              snapshot.risk.riskStatus === 'CONTROLLED'
                ? 'text-emerald-400'
                : snapshot.risk.riskStatus === 'HIGH_LATENCY'
                  ? 'text-amber-400'
                  : 'text-red-400'
            }`}
          >
            {snapshot.risk.riskStatus} · Max DD {snapshot.risk.maxDrawdownPct.toFixed(2)}%
          </p>
        </div>
      </div>

      {/* Main Chart + Order Execution Toolbar */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 border border-slate-800 bg-[#121821] rounded-lg p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Event-Driven Market Stream & Quantitative Indicators
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Environment: {snapshot.envConfig.tradingEnv} · Oracle: {snapshot.oracleMode}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-slate-800 rounded-md">
                {SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    onClick={() => onSelectSymbol(sym)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      snapshot.symbol === sym
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-slate-800 rounded-md">
                <button
                  onClick={() => onSelectOracle('LIVE_TESTNET')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    snapshot.oracleMode === 'LIVE_TESTNET'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Live Feed
                </button>
                <button
                  onClick={() => onSelectOracle('STRESS_ORACLE')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    snapshot.oracleMode === 'STRESS_ORACLE'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Stress Oracle
                </button>
              </div>
            </div>
          </div>

          <PriceChart ticks={snapshot.tickSeries} symbol={snapshot.symbol} />

          {/* Indicator Strip */}
          <div className="mt-5 pt-5 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div>
              <p className="text-xs text-slate-400">EMA (9)</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-100">
                ${snapshot.metrics.ema.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">RSI (14)</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-100">
                {snapshot.metrics.rsi.toFixed(1)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">MACD</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-100">
                {snapshot.metrics.macd >= 0 ? '+' : ''}
                {snapshot.metrics.macd.toFixed(4)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">ATR (14)</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-100">
                {snapshot.metrics.atr.toFixed(4)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">VWAP</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-100">
                ${snapshot.metrics.vwap.toFixed(2)}
              </p>
            </div>
          </div>
        </section>

        {/* Manual Testnet Order & Position Panel */}
        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6 flex flex-col justify-between space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Testnet Order Desk</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {snapshot.envConfig.hasBinanceKeys
                ? 'HMAC-SHA256 signed Binance Testnet active'
                : 'Isolated Paper-Testnet matching engine active'}
            </p>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Open Position</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {snapshot.openPosition.side === 'LONG'
                    ? `LONG ${snapshot.openPosition.quantity} ${snapshot.symbol}`
                    : 'FLAT (No open exposure)'}
                </span>
              </div>
              {snapshot.openPosition.side === 'LONG' && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Entry Price</span>
                  <span className="font-mono tabular-nums text-slate-100">
                    ${snapshot.openPosition.entryPrice.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">AST Gate Status</span>
                <span
                  className={`font-mono ${
                    snapshot.lastAstResult.matched ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {snapshot.lastAstResult.matched ? 'PERMITTED' : 'BLOCKED'}
                </span>
              </div>
            </div>

            <div className="mt-5">
              <label htmlFor="manual-qty" className="block text-xs text-slate-400 mb-1.5">
                Order Quantity ({snapshot.symbol.replace('USDT', '')})
              </label>
              <input
                id="manual-qty"
                type="number"
                step="0.01"
                min="0.001"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                disabled={submitting}
                onClick={() => handleOrder('BUY')}
                className="px-4 py-2.5 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Execute Buy
              </button>
              <button
                disabled={submitting}
                onClick={() => handleOrder('SELL')}
                className="px-4 py-2.5 text-sm font-medium rounded-md bg-red-600 hover:bg-red-500 text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Execute Sell
              </button>
            </div>

            {tradeFeedback && (
              <p className="mt-3 text-xs font-mono text-slate-300 bg-[#0B0F14] border border-slate-800 rounded p-2.5">
                {tradeFeedback}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800">
            <p className="text-xs text-slate-400 mb-2">Portfolio Exposure Distribution</p>
            <div className="space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-300">
                <span>SOL Allocation</span>
                <span>{snapshot.risk.exposureSolPct}%</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>BTC Allocation</span>
                <span>{snapshot.risk.exposureBtcPct}%</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>ETH Allocation</span>
                <span>{snapshot.risk.exposureEthPct}%</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Live Execution Logs */}
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-100">Live Engine Event Stream</h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            Showing latest {Math.min(snapshot.logs.length, 20)} events
          </span>
        </div>

        <div className="bg-[#0B0F14] border border-slate-800 rounded-md divide-y divide-slate-800/70 max-h-72 overflow-y-auto">
          {snapshot.logs.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">Waiting for first bot cycle...</p>
          ) : (
            snapshot.logs.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs font-mono"
              >
                <span className="text-slate-500 tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    entry.level === 'TRADE'
                      ? 'text-emerald-400'
                      : entry.level === 'VAULT'
                        ? 'text-amber-400'
                        : entry.level === 'SECURITY'
                          ? 'text-red-400'
                          : entry.level === 'AST'
                            ? 'text-sky-400'
                            : 'text-slate-400'
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-slate-200 break-words">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
