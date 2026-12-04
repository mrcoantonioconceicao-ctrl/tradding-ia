import { useState } from 'react';
import type { BotSnapshot, TradeOrder } from '../types';

interface OrdersViewProps {
  snapshot: BotSnapshot;
}

export function OrdersView({ snapshot }: OrdersViewProps) {
  const [password, setPassword] = useState('nolan-testnet-local');
  const [auditedOrders, setAuditedOrders] = useState<TradeOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterSide, setFilterSide] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const handleAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/orders/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuditedOrders(null);
        setError(data.error || 'Failed to decrypt sec_orders.enc');
      } else {
        setAuditedOrders(data.orders);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const rows = (auditedOrders ?? snapshot.recentOrders).filter((o) => {
    if (filterSide !== 'ALL' && o.side !== filterSide) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        o.symbol.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q) ||
        o.venue.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Encrypted Order Audit (sec_orders.enc)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              File size: {snapshot.vaultStats.orders.bytes} bytes · Permissions:{' '}
              {snapshot.vaultStats.orders.permissions} · Total stored: {snapshot.totalOrdersCount}
            </p>
          </div>
          {auditedOrders && (
            <span className="text-xs font-mono text-emerald-400">
              Decrypted {auditedOrders.length} records from disk
            </span>
          )}
        </div>

        <form onSubmit={handleAudit} className="mt-4 flex flex-col sm:flex-row gap-3">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Vault master password"
            className="flex-1 px-3 py-2 text-sm font-mono bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Decrypt Order Ledger
          </button>
        </form>

        {error && (
          <p className="mt-3 text-xs font-mono text-red-400 bg-[#0B0F14] border border-red-900/50 rounded p-3">
            {error}
          </p>
        )}
      </section>

      <section className="border border-slate-800 bg-[#121821] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-slate-800 rounded-md">
            {(['ALL', 'BUY', 'SELL'] as const).map((side) => (
              <button
                key={side}
                onClick={() => setFilterSide(side)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterSide === side
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {side === 'ALL' ? 'All Sides' : side}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by symbol, order ID, or venue..."
            className="w-full sm:w-64 px-3 py-1.5 text-xs bg-[#0B0F14] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Order ID</th>
                <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                <th className="py-2.5 pr-4 font-medium">Symbol</th>
                <th className="py-2.5 pr-4 font-medium">Side</th>
                <th className="py-2.5 pr-4 font-medium text-right">Price</th>
                <th className="py-2.5 pr-4 font-medium text-right">Quantity</th>
                <th className="py-2.5 pr-4 font-medium text-right">PnL Delta</th>
                <th className="py-2.5 font-medium text-right">Venue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500 font-sans">
                    No executed testnet orders match your current filter yet.
                  </td>
                </tr>
              ) : (
                rows.map((order) => (
                  <tr key={order.orderId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 text-slate-300">{order.orderId}</td>
                    <td className="py-2.5 pr-4 text-slate-400">
                      {new Date(order.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-200">{order.symbol}</td>
                    <td
                      className={`py-2.5 pr-4 font-semibold ${
                        order.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {order.side}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-200">
                      ${order.price.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-300">
                      {order.amount.toFixed(4)}
                    </td>
                    <td
                      className={`py-2.5 pr-4 text-right ${
                        order.pnlDeltaUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {order.pnlDeltaUsd >= 0 ? '+' : ''}${order.pnlDeltaUsd.toFixed(4)}
                    </td>
                    <td className="py-2.5 text-right text-slate-400">{order.venue}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
