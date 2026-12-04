import { useEffect, useState } from 'react';
import {
  Activity,
  Vault,
  FileSpreadsheet,
  GitBranch,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import type { BotSnapshot, SupportedSymbol } from './types';
import { LiveEngineView } from './components/LiveEngineView';
import { VaultView } from './components/VaultView';
import { OrdersView } from './components/OrdersView';
import { AstRulesView } from './components/AstRulesView';
import { SecurityView } from './components/SecurityView';
import { BacktestView } from './components/BacktestView';

type TabId = 'engine' | 'vault' | 'orders' | 'ast' | 'security' | 'backtest';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: 'engine', label: 'Live Engine', icon: Activity },
  { id: 'vault', label: 'Cascading Vault', icon: Vault },
  { id: 'orders', label: 'Order Ledger', icon: FileSpreadsheet },
  { id: 'ast', label: 'AST Rules', icon: GitBranch },
  { id: 'security', label: 'Security & Crypto', icon: ShieldCheck },
  { id: 'backtest', label: 'Stress Backtest', icon: FlaskConical },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('engine');
  const [snapshot, setSnapshot] = useState<BotSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    let active = true;

    fetch('/api/status')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: BotSnapshot) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      });

    const source = new EventSource('/api/stream');
    source.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as BotSnapshot;
        if (active) {
          setSnapshot(parsed);
          setError(null);
        }
      } catch {
        // Ignore malformed SSE keepalive frames
      }
    };

    source.onerror = () => {
      // EventSource automatically reconnects
    };

    return () => {
      active = false;
      source.close();
    };
  }, []);

  const handleToggleBot = async () => {
    if (!snapshot) return;
    setToggling(true);
    try {
      const endpoint = snapshot.running ? '/api/bot/stop' : '/api/bot/start';
      await fetch(endpoint, { method: 'POST' });
    } finally {
      setToggling(false);
    }
  };

  const handleSelectSymbol = async (symbol: SupportedSymbol) => {
    await fetch('/api/bot/symbol', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol }),
    });
  };

  const handleSelectOracle = async (mode: 'LIVE_TESTNET' | 'STRESS_ORACLE') => {
    await fetch('/api/bot/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
  };

  const handleManualTrade = async (side: 'BUY' | 'SELL', quantity: number) => {
    const res = await fetch('/api/bot/trade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side, quantity }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Order execution failed');
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#0B0F14] text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar Navigation */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0E131B] flex flex-col">
        <div className="px-6 py-5 border-b border-slate-800">
          <span className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
            Smart Rust Trading
          </span>
          <p className="text-xs text-slate-400 mt-1">
            Nolan & Sub-Agents · Testnet
          </p>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {snapshot && (
          <div className="hidden lg:block mt-auto p-5 border-t border-slate-800 text-xs space-y-2 text-slate-400 font-mono tabular-nums">
            <div className="flex justify-between">
              <span>Bot State</span>
              <span className={snapshot.running ? 'text-emerald-400' : 'text-amber-400'}>
                {snapshot.running ? 'RUNNING' : 'PAUSED'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Active Pair</span>
              <span className="text-slate-200">{snapshot.symbol}</span>
            </div>
            <div className="flex justify-between">
              <span>Sub-Agents</span>
              <span className="text-slate-200">
                {snapshot.wallet.subAgentsActive} / {snapshot.wallet.maxSubAgents}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="h-16 px-6 border-b border-slate-800 bg-[#0E131B] flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-sm text-slate-400 min-w-0 truncate">
            <span className="text-slate-300 font-medium whitespace-nowrap">Nolan Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="whitespace-nowrap">Testnet</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-100 font-medium truncate">{activeNav.label}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              disabled={!snapshot || toggling}
              onClick={handleToggleBot}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                snapshot?.running
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {snapshot?.running ? 'Pause Bot' : 'Start Bot'}
            </button>
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">
          {error && !snapshot ? (
            <div className="border border-red-900/50 bg-[#121821] rounded-lg p-6 text-sm text-red-400">
              Failed to connect to Nolan Engine API: {error}
            </div>
          ) : !snapshot ? (
            <div className="space-y-4">
              <div className="h-28 bg-[#121821] border border-slate-800 rounded-lg animate-pulse" />
              <div className="h-72 bg-[#121821] border border-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'engine' && (
                <LiveEngineView
                  snapshot={snapshot}
                  onSelectSymbol={handleSelectSymbol}
                  onSelectOracle={handleSelectOracle}
                  onManualTrade={handleManualTrade}
                />
              )}
              {activeTab === 'vault' && <VaultView snapshot={snapshot} />}
              {activeTab === 'orders' && <OrdersView snapshot={snapshot} />}
              {activeTab === 'ast' && <AstRulesView snapshot={snapshot} />}
              {activeTab === 'security' && <SecurityView snapshot={snapshot} />}
              {activeTab === 'backtest' && <BacktestView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
