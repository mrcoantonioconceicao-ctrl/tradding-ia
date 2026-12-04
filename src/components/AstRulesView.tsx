import { useState } from 'react';
import type { BotSnapshot } from '../types';

interface AstRulesViewProps {
  snapshot: BotSnapshot;
}

export function AstRulesView({ snapshot }: AstRulesViewProps) {
  const [intent, setIntent] = useState('If SOLUSDT > 60 then buy 0.25');
  const [compiledNode, setCompiledNode] = useState<Record<string, unknown> | null>(
    snapshot.activeAstRule
  );
  const [evalLogs, setEvalLogs] = useState<string[]>(snapshot.lastAstResult.logs);
  const [matched, setMatched] = useState<boolean>(snapshot.lastAstResult.matched);
  const [busy, setBusy] = useState(false);

  const latestPrice =
    snapshot.tickSeries[snapshot.tickSeries.length - 1]?.price ||
    (snapshot.symbol === 'BTCUSDT' ? 60500 : snapshot.symbol === 'ETHUSDT' ? 1700 : 88.5);

  const handleEvaluate = async (applyToBot: boolean) => {
    setBusy(true);
    try {
      const res = await fetch('/api/ast/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent, price: latestPrice, applyToBot }),
      });
      const data = await res.json();
      if (res.ok) {
        setCompiledNode(data.node);
        setEvalLogs(data.evaluation.logs);
        setMatched(data.evaluation.matched);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-100">
          Deterministic AST Strategy Compiler (sec_ast)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Compiles natural trading rules into strict deterministic AstNode structures and evaluates
          them against live spot prices.
        </p>

        <div className="mt-4 space-y-3">
          <label htmlFor="ast-intent" className="block text-xs text-slate-400">
            Natural Intent Expression
          </label>
          <input
            id="ast-intent"
            type="text"
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            placeholder="e.g., If SOLUSDT > 60 then buy 0.25"
            className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={busy}
              onClick={() => handleEvaluate(false)}
              className="px-4 py-2 text-sm font-medium rounded-md bg-slate-700 hover:bg-slate-600 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Compile & Evaluate
            </button>
            <button
              disabled={busy}
              onClick={() => handleEvaluate(true)}
              className="px-4 py-2 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Apply Rule to Live Bot
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Reference Price ({snapshot.symbol}): ${latestPrice.toFixed(2)}
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Compiled AST Node JSON</h3>
          <pre className="p-4 text-xs font-mono bg-[#0B0F14] border border-slate-800 rounded-md text-sky-300 overflow-x-auto">
            {JSON.stringify(compiledNode, null, 2)}
          </pre>
        </section>

        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Deterministic Evaluation Trace</h3>
            <span
              className={`text-xs font-mono font-semibold ${
                matched ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {matched ? 'CONDITION PASSED' : 'CONDITION BLOCKED'}
            </span>
          </div>
          <div className="p-4 bg-[#0B0F14] border border-slate-800 rounded-md space-y-2 text-xs font-mono">
            {evalLogs.length === 0 ? (
              <span className="text-slate-500">Run evaluation to inspect deterministic trace.</span>
            ) : (
              evalLogs.map((line, i) => (
                <p key={i} className="text-slate-300">
                  {line}
                </p>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
