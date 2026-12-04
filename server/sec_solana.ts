export interface SolanaClusterStatus {
  rpcUrl: string;
  programId: string;
  connected: boolean;
  slot: number | null;
  blockHeight: number | null;
  error: string | null;
}

const SMART_VAULT_PROGRAM_ID = 'Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS';

export async function querySolanaStatus(): Promise<SolanaClusterStatus> {
  const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getSlot',
      }),
      signal: AbortSignal.timeout(3500),
    });

    if (!res.ok) {
      return {
        rpcUrl,
        programId: SMART_VAULT_PROGRAM_ID,
        connected: false,
        slot: null,
        blockHeight: null,
        error: `RPC returned HTTP ${res.status}`,
      };
    }

    const slotBody = (await res.json()) as { result?: number };
    return {
      rpcUrl,
      programId: SMART_VAULT_PROGRAM_ID,
      connected: typeof slotBody.result === 'number',
      slot: slotBody.result ?? null,
      blockHeight: slotBody.result ?? null,
      error: null,
    };
  } catch (err) {
    return {
      rpcUrl,
      programId: SMART_VAULT_PROGRAM_ID,
      connected: false,
      slot: null,
      blockHeight: null,
      error: (err as Error).message,
    };
  }
}
