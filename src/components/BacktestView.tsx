import { useState } from 'react';
import type { SupportedSymbol } from '../types';

interface BacktestSeriesPoint {
  step: number;
  price: number;
  equity: number;
  reserve: number;
}

interface BacktestResult {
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
  series: BacktestSeriesPoint[];
}

export function BacktestView() {
  const [symbol, setSymbol] = useState<SupportedSymbol>('SOLUSDT');
  const [steps, setSteps] = useState(50);
  const [volatility, setVolatility] = useState(1.5);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);

  const runBacktest = async () => {
    setRunning(true);
    try {
      const res = await fetch('/api/bot/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, steps, volatility }),
      });
      const data = await res.json();
      setResult(data);
    } finally {
      setRunning(false);
    }
  };

  const renderEquitySvg = (series: BacktestSeriesPoint[]) => {
    const w = 720;
    const h = 210;
    const padL = 58;
    const padR = 16;
    const padT = 16;
    const padB = 24;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    const vals = series.flatMap((s) => [s.equity, s.reserve]);
    const minV = Math.min(...vals, 0);
    const maxV = Math.max(...vals, 60);
    const range = maxV - minV || 1;

    const toX = (i: number) => padL + (i / Math.max(1, series.length - 1)) * pw;
    const toY = (v: number) => padT + (1 - (v - minV) / range) * ph;

    const eqPath = series
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.equity).toFixed(1)}`)
      .join(' ');
    const resPath = series
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(s.reserve).toFixed(1)}`)
      .join(' ');

    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-56 bg-[#0B0F14] border border-slate-800 rounded-md"
        role="img"
        aria-label="Stress backtest equity curve"
      >
        {[0, 0.5, 1].map((r, i) => {
          const y = padT + r * ph;
          const label = (maxV - r * range).toFixed(2);
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#64748b"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                ${label}
              </text>
            </g>
          );
        })}
        <path d={resPath} fill="none" stroke="#f59e0b" strokeWidth="1.75" />
        <path d={eqPath} fill="none" stroke="#34d399" strokeWidth="2.25" />
      </svg>
    );
  };

  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-100">
          Isolated Stress & Backtest Simulator (sec_binance::simulate_market_tick)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Runs deterministic synthetic market ticks against the $50 base / $60 overflow cascade
          without mutating the encrypted live testnet wallet.
        </p>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Pair</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value as SupportedSymbol)}
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="SOLUSDT">SOLUSDT</option>
              <option value="BTCUSDT">BTCUSDT</option>
              <option value="ETHUSDT">ETHUSDT</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Simulation Steps</label>
            <input
              type="number"
              min={10}
              max={120}
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Volatility Multiplier</label>
            <input
              type="number"
              step="0.25"
              min={0.25}
              max={5}
              value={volatility}
              onChange={(e) => setVolatility(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100"
            />
          </div>
        </div>

        <button
          disabled={running}
          onClick={runBacktest}
          className="mt-4 px-4 py-2 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {running ? 'Simulating...' : 'Run Stress Backtest'}
        </button>
      </section>

      {result && (
        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pb-5 border-b border-slate-800">
            <div>
              <p className="text-xs text-slate-400">Final Total Equity</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-400">
                ${result.totalEquityUsd.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Reserve Overflow</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-400">
                ${result.finalReserveUsd.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Trades / Win Rate</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
                {result.tradesExecuted} · {result.winRatePct}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Sub-Agents / Max DD</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
                {result.subAgentsSpawned} · {result.maxDrawdownPct}%
              </p>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-4 text-xs text-slate-400 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> Total Equity (USD)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Reserve Vault (USD)
              </span>
            </div>
            {renderEquitySvg(result.series)}
          </div>
        </section>
      )}
    </div>
  );
}
