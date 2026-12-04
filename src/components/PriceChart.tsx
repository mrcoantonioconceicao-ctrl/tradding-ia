import type { PriceTick } from '../types';

interface PriceChartProps {
  ticks: PriceTick[];
  symbol: string;
}

export function PriceChart({ ticks, symbol }: PriceChartProps) {
  if (ticks.length < 2) {
    return (
      <div className="h-64 flex flex-col items-center justify-center border border-slate-800 bg-[#0E131B] rounded-lg text-sm text-slate-400">
        <span>Collecting live market ticks for {symbol}...</span>
        <span className="text-xs text-slate-500 mt-1">Updates automatically every 3 seconds</span>
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = ticks.flatMap((t) => [t.price, t.ema, t.vwap].filter((v) => v > 0));
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const spread = Math.max(rawMax - rawMin, rawMin * 0.001 || 0.05);
  const minVal = rawMin - spread * 0.12;
  const maxVal = rawMax + spread * 0.12;
  const range = maxVal - minVal || 1;

  const toX = (idx: number) => padLeft + (idx / Math.max(1, ticks.length - 1)) * plotW;
  const toY = (val: number) => padTop + (1 - (val - minVal) / range) * plotH;

  const buildPath = (extractor: (t: PriceTick) => number) =>
    ticks
      .map((t, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(extractor(t)).toFixed(1)}`)
      .join(' ');

  const pricePath = buildPath((t) => t.price);
  const emaPath = buildPath((t) => (t.ema > 0 ? t.ema : t.price));
  const vwapPath = buildPath((t) => (t.vwap > 0 ? t.vwap : t.price));

  const areaPath = `${pricePath} L ${toX(ticks.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    y: padTop + r * plotH,
    label: (maxVal - r * range).toFixed(symbol === 'BTCUSDT' ? 0 : 2),
  }));

  const latest = ticks[ticks.length - 1];

  return (
    <div className="w-full overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3 text-xs text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
            Spot Price
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-400 inline-block" />
            EMA (9)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-sky-400 inline-block border-t border-dashed border-sky-400" />
            VWAP
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-400">
          Feed: {latest.source} · {ticks.length} ticks
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-64 bg-[#0E131B] border border-slate-800 rounded-lg"
        role="img"
        aria-label={`${symbol} live price, EMA, and VWAP chart`}
      >
        <defs>
          <linearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {gridTicks.map((g, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              y1={g.y}
              x2={width - padRight}
              y2={g.y}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={g.y + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              ${g.label}
            </text>
          </g>
        ))}

        <path d={areaPath} fill="url(#priceAreaGrad)" />
        <path d={vwapPath} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={emaPath} fill="none" stroke="#fbbf24" strokeWidth="1.75" />
        <path d={pricePath} fill="none" stroke="#34d399" strokeWidth="2.25" />

        <circle
          cx={toX(ticks.length - 1)}
          cy={toY(latest.price)}
          r="3.5"
          fill="#34d399"
        />

        <text
          x={padLeft}
          y={height - 8}
          fill="#64748b"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {new Date(ticks[0].timestamp).toLocaleTimeString()}
        </text>
        <text
          x={width - padRight}
          y={height - 8}
          textAnchor="end"
          fill="#64748b"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {new Date(latest.timestamp).toLocaleTimeString()}
        </text>
      </svg>
    </div>
  );
}
