import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { nolanBot } from './server/nolan_bot.ts';
import { SecurityGuard } from './server/sec_domain.ts';
import { AstEvaluator, type AstNode } from './server/sec_ast.ts';
import { runKdfBenchmark } from './server/sec_crypto.ts';
import { queryBinanceTestnetAccount, type SupportedSymbol } from './server/sec_binance.ts';
import { querySolanaStatus } from './server/sec_solana.ts';

const PORT = 3000;
const HOST = '0.0.0.0';

async function bootstrap() {
  const app = express();
  app.use(express.json());

  // --- API Routes ---

  app.get('/api/status', (_req, res) => {
    res.json(nolanBot.getSnapshot());
  });

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendSnapshot = (data: unknown) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendSnapshot(nolanBot.getSnapshot());
    const listener = (snapshot: unknown) => sendSnapshot(snapshot);
    nolanBot.on('update', listener);

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      nolanBot.off('update', listener);
    });
  });

  app.post('/api/bot/start', (_req, res) => {
    nolanBot.start();
    res.json({ ok: true, running: true });
  });

  app.post('/api/bot/stop', (_req, res) => {
    nolanBot.stop();
    res.json({ ok: true, running: false });
  });

  app.post('/api/bot/symbol', (req, res) => {
    const symbol = String(req.body?.symbol || '').toUpperCase();
    if (symbol !== 'SOLUSDT' && symbol !== 'BTCUSDT' && symbol !== 'ETHUSDT') {
      res.status(400).json({ error: 'Unsupported trading symbol' });
      return;
    }
    nolanBot.setSymbol(symbol as SupportedSymbol);
    res.json({ ok: true, symbol });
  });

  app.post('/api/bot/mode', (req, res) => {
    const mode = req.body?.mode;
    if (mode !== 'LIVE_TESTNET' && mode !== 'STRESS_ORACLE') {
      res.status(400).json({ error: 'Invalid oracle mode' });
      return;
    }
    nolanBot.setOracleMode(mode);
    res.json({ ok: true, mode });
  });

  app.post('/api/bot/trade', async (req, res) => {
    const side = req.body?.side === 'SELL' ? 'SELL' : 'BUY';
    const quantity = Number(req.body?.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'Quantity must be a positive number' });
      return;
    }
    const order = await nolanBot.executeManualOrder(side, quantity);
    res.json({ ok: true, order });
  });

  app.post('/api/bot/backtest', (req, res) => {
    const symbol = String(req.body?.symbol || 'SOLUSDT').toUpperCase() as SupportedSymbol;
    if (symbol !== 'SOLUSDT' && symbol !== 'BTCUSDT' && symbol !== 'ETHUSDT') {
      res.status(400).json({ error: 'Unsupported symbol for backtest' });
      return;
    }
    const steps = Math.min(120, Math.max(10, Number(req.body?.steps) || 40));
    const volatility = Math.min(5, Math.max(0.25, Number(req.body?.volatility) || 1.0));
    const result = nolanBot.runStressBacktest(symbol, steps, volatility);
    res.json(result);
  });

  app.post('/api/vault/inspect', (req, res) => {
    const password = String(req.body?.password || '');
    if (!password) {
      res.status(400).json({ error: 'Master password is required to decrypt sec_wallet.enc' });
      return;
    }
    try {
      const result = nolanBot.inspectVaultWithPassword(password);
      res.json({ ok: true, ...result });
    } catch {
      res.status(401).json({ error: 'AES-256-GCM authentication failed: invalid master password or AAD mismatch.' });
    }
  });

  app.post('/api/orders/audit', (req, res) => {
    const password = String(req.body?.password || '');
    if (!password) {
      res.status(400).json({ error: 'Master password is required to decrypt sec_orders.enc' });
      return;
    }
    try {
      const orders = nolanBot.auditOrdersWithPassword(password);
      res.json({ ok: true, orders });
    } catch {
      res.status(401).json({ error: 'AES-256-GCM decryption failed for sec_orders.enc.' });
    }
  });

  app.post('/api/security/test', (req, res) => {
    const symbol = String(req.body?.symbol || '');
    const price = Number(req.body?.price);
    const payload = String(req.body?.payload || '');
    const result = SecurityGuard.validateMarketInput(symbol, price, payload);
    res.json(result);
  });

  app.post('/api/security/benchmark', (req, res) => {
    const iterations = Math.min(15, Math.max(1, Number(req.body?.iterations) || 5));
    const result = runKdfBenchmark(iterations);
    res.json(result);
  });

  app.post('/api/ast/evaluate', (req, res) => {
    const intent = typeof req.body?.intent === 'string' ? req.body.intent.trim() : '';
    const customRule = req.body?.rule as AstNode | undefined;
    const price = Number(req.body?.price) || 88.5;

    let node: AstNode;
    if (intent) {
      node = AstEvaluator.translateNaturalIntent(intent, nolanBot.getSnapshot().symbol);
    } else if (customRule) {
      node = customRule;
    } else {
      res.status(400).json({ error: 'Provide either natural intent or an AstNode rule' });
      return;
    }

    const evaluation = AstEvaluator.evaluate(node, price);
    if (req.body?.applyToBot) {
      nolanBot.setAstRule(node);
    }
    res.json({ node, evaluation });
  });

  app.get('/api/binance/account', async (_req, res) => {
    const account = await queryBinanceTestnetAccount();
    res.json(account);
  });

  app.get('/api/solana/status', async (_req, res) => {
    const status = await querySolanaStatus();
    res.json(status);
  });

  // --- Vite / Static Middleware ---
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));

  if (isProd) {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`[Smart Rust Trading] Server listening on http://${HOST}:${PORT}`);
    if (process.env.AUTO_START_BOT !== 'false') {
      nolanBot.start();
    }
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Smart Rust Trading server:', err);
  process.exit(1);
});
