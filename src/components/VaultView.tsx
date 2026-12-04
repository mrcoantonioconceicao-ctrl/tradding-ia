import { useEffect, useState } from 'react';
import type { BotSnapshot, CascadingWallet } from '../types';

interface VaultViewProps {
  snapshot: BotSnapshot;
}

interface SolanaStatus {
  rpcUrl: string;
  programId: string;
  connected: boolean;
  slot: number | null;
  error: string | null;
}

export function VaultView({ snapshot }: VaultViewProps) {
  const [password, setPassword] = useState('nolan-testnet-local');
  const [unlockedWallet, setUnlockedWallet] = useState<CascadingWallet | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [solana, setSolana] = useState<SolanaStatus | null>(null);

  useEffect(() => {
    fetch('/api/solana/status')
      .then((r) => r.json())
      .then((data) => setSolana(data))
      .catch(() => setSolana(null));
  }, []);

  const handleInspectVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setDecryptError(null);
    try {
      const res = await fetch('/api/vault/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockedWallet(null);
        setDecryptError(data.error || 'Failed to decrypt sec_wallet.enc');
      } else {
        setUnlockedWallet(data.wallet);
      }
    } catch (err) {
      setDecryptError((err as Error).message);
    } finally {
      setUnlocking(false);
    }
  };

  const w = snapshot.wallet;
  const overflowProgress = Math.min(
    100,
    Math.max(0, ((w.principalUsd - w.baseCapitalUsd) / (w.overflowThresholdUsd - w.baseCapitalUsd)) * 100)
  );
  const nextAgentProgress = Math.min(
    100,
    ((w.reserveUsd % w.spawnIncrementUsd) / w.spawnIncrementUsd) * 100
  );

  return (
    <div className="space-y-6">
      {/* Cascading Capital Rules */}
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Cascading Capital & Overflow Accounting
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Base Capital: $50.00 · Overflow Ceiling: $60.00 · Sub-Agent Spawn Increment: $15.00
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Last Sync: {new Date(w.lastSync).toLocaleTimeString()}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-4 bg-[#0B0F14] border border-slate-800 rounded-md">
            <p className="text-xs text-slate-400">Nolan Principal Balance</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
              ${w.principalUsd.toFixed(2)}
            </p>
            <div className="mt-3">
              <div className="flex justify-between text-xs text-slate-400 font-mono tabular-nums mb-1">
                <span>$50.00 base</span>
                <span>$60.00 overflow</span>
              </div>
              <div className="h-2 bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-200"
                  style={{ width: `${overflowProgress}%` }}
                />
              </div>
            </div>
          </div>

          <div className="p-4 bg-[#0B0F14] border border-slate-800 rounded-md">
            <p className="text-xs text-slate-400">Reserve Wallet (Overflow Vault)</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-400">
              ${w.reserveUsd.toFixed(2)}
            </p>
            <div className="mt-3">
              <div className="flex justify-between text-xs text-slate-400 font-mono tabular-nums mb-1">
                <span>Next Sub-Agent Progress</span>
                <span>{nextAgentProgress.toFixed(0)}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-200"
                  style={{ width: `${nextAgentProgress}%` }}
                />
              </div>
            </div>
          </div>

          <div className="p-4 bg-[#0B0F14] border border-slate-800 rounded-md">
            <p className="text-xs text-slate-400">Active Tactical Sub-Agents</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
              {w.subAgentsActive} / {w.maxSubAgents}
            </p>
            <p className="mt-3 text-xs text-slate-400">
              Spawns 1 worker per $15.00 accumulated in Reserve
            </p>
          </div>
        </div>
      </section>

      {/* Sub-Agents Grid */}
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-100 mb-4">
          Tactical Sub-Agent Pool (Max 10)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Agent</th>
                <th className="py-2.5 pr-4 font-medium">Target Pair</th>
                <th className="py-2.5 pr-4 font-medium text-right">Allocated Capital</th>
                <th className="py-2.5 pr-4 font-medium text-right">Cycles</th>
                <th className="py-2.5 font-medium text-right">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
              {snapshot.subAgents.map((agent) => (
                <tr key={agent.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-4 text-slate-200">{agent.codename}</td>
                  <td className="py-2.5 pr-4 text-slate-300">{agent.focusSymbol}</td>
                  <td className="py-2.5 pr-4 text-right text-slate-200">
                    ${agent.allocatedCapitalUsd.toFixed(2)}
                  </td>
                  <td className="py-2.5 pr-4 text-right text-slate-400">{agent.cyclesCompleted}</td>
                  <td
                    className={`py-2.5 text-right ${
                      agent.status === 'ACTIVE' ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {agent.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Zero-Plaintext Vault Decryption & Solana RPC */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-100">
            Zero-Plaintext Vault Audit (sec_wallet.enc)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Permissions: {snapshot.vaultStats.wallet.permissions} · Size:{' '}
            {snapshot.vaultStats.wallet.bytes} bytes · AES-256-GCM + AAD
          </p>

          <form onSubmit={handleInspectVault} className="mt-4 flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Master password (default: nolan-testnet-local)"
              className="flex-1 px-3 py-2 text-sm font-mono bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={unlocking}
              className="px-4 py-2 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {unlocking ? 'Decrypting...' : 'Unlock Vault'}
            </button>
          </form>

          {decryptError && (
            <p className="mt-3 text-xs font-mono text-red-400 bg-[#0B0F14] border border-red-900/50 rounded p-3">
              {decryptError}
            </p>
          )}

          {unlockedWallet && (
            <pre className="mt-4 p-3.5 text-xs font-mono bg-[#0B0F14] border border-slate-800 rounded-md text-emerald-300 overflow-x-auto">
              {JSON.stringify(unlockedWallet, null, 2)}
            </pre>
          )}
        </section>

        <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-100">
            Solana On-Chain Smart Vault (sec_solana)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Anchor PDA program telemetry on Devnet/Testnet
          </p>

          <div className="mt-4 space-y-2.5 text-xs font-mono bg-[#0B0F14] border border-slate-800 rounded-md p-4">
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">RPC Cluster</span>
              <span className="text-slate-200 truncate">{solana?.rpcUrl || snapshot.envConfig.solanaRpcUrl}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Program ID</span>
              <span className="text-slate-200 truncate">
                {solana?.programId || 'Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Connection</span>
              <span className={solana?.connected ? 'text-emerald-400' : 'text-amber-400'}>
                {solana ? (solana.connected ? 'CONNECTED' : `OFFLINE (${solana.error})`) : 'Checking...'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Current Slot</span>
              <span className="text-slate-200 tabular-nums">
                {solana?.slot !== null && solana?.slot !== undefined ? solana.slot.toLocaleString() : '—'}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
