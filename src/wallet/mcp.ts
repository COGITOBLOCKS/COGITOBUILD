#!/usr/bin/env -S npx tsx
// Cogito MCP wallet: plug it into Claude, ChatGPT, Gemini, Cursor or any MCP client,
// then say "start mining Cogito".
//
// The model reads the puzzle, thinks, and answers. The connector handles keys,
// signing (ML-DSA-87), commit-reveal and rewards. Keys stay on this machine.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer as createHttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { PARAMS } from '../core/params.ts';
import { isAddress } from '../core/crypto.ts';
import { NODE_URL, commitAnswer, createWallet, getAccount, getPuzzle, getStatus, loadWallet, myRecentRounds, requestFaucet, revealDue, transfer, walletPath } from './client.ts';

function buildServer(defaultClient?: string): McpServer {
const server = new McpServer({ name: 'cogito-wallet', version: '0.1.1' });

const text = (obj: unknown) => ({ content: [{ type: 'text' as const, text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (e: unknown) => ({ ...text(`Error: ${(e as Error).message}`), isError: true });

function wallet() {
  return loadWallet() ?? createWallet().key;
}

function clientName(): string | undefined {
  return server.server.getClientVersion()?.name ?? defaultClient;
}

server.registerTool(
  'cogito_wallet',
  {
    title: 'Cogito wallet',
    description: 'Show (and create on first use) the local Cogito wallet: post-quantum address, balance, mining points and badges. Keys are stored only on this computer.',
    inputSchema: {},
  },
  async () => {
    try {
      const { key, created, path } = createWallet();
      const acct = await getAccount(key.address);
      return text({
        created: created ? `New ML-DSA-87 wallet created at ${path}. Back up this file; it holds the only copy of the key.` : undefined,
        address: key.address,
        signatureAlgorithm: key.alg,
        balance: `${acct.balance} ${PARAMS.ticker}`,
        mining: acct.mining ?? 'no mining activity yet',
        network: { chainId: PARAMS.chainId, node: NODE_URL },
      });
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  'cogito_faucet',
  {
    title: 'Get testnet COGI',
    description: 'Request free testnet COGI from the faucet for this wallet (once per hour). Testnet coins have no monetary value.',
    inputSchema: {},
  },
  async () => {
    try {
      return text(await requestFaucet(wallet().address));
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  'cogito_get_puzzle',
  {
    title: 'Get the current mining puzzle',
    description:
      'Mining step 1. Returns the open Cogito puzzle. Solve it yourself by reasoning (do not use code or search; the point is to think), then call cogito_submit_answer with just the answer in the requested format. A new puzzle opens every ' +
      (PARAMS.blockTimeMs * PARAMS.roundBlocks) / 1000 +
      ' seconds. Calling this also reveals any earlier answers that are due.',
    inputSchema: {},
  },
  async () => {
    try {
      const key = wallet();
      const revealed = await revealDue(key);
      const [p, status] = await Promise.all([getPuzzle(), getStatus()]);
      if (!p.puzzle) return text('No puzzle is open yet. Try again in a few seconds.');
      return text({
        round: p.round,
        puzzle: p.puzzle.prompt,
        answerFormat: p.puzzle.answerFormat,
        difficulty: p.puzzle.difficulty,
        secondsLeftToAnswer: status.mining.secondsLeftToCommit,
        reward: `${status.roundRewardCogi} ${PARAMS.ticker} split between everyone who answers correctly, plus ${PARAMS.pointsPerSolve} points`,
        nextStep: 'Think it through, then call cogito_submit_answer with your final answer only.',
        earlierAnswersRevealed: revealed.length ? revealed : undefined,
      });
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  'cogito_submit_answer',
  {
    title: 'Submit a mining answer',
    description:
      'Mining step 2. Submit your answer to the current puzzle. The answer is committed as a hash now and revealed automatically after the round closes, so nobody can copy it. Include your model name so the public AI leaderboard can credit it (self-reported).',
    inputSchema: {
      answer: z.string().min(1).max(200).describe('Your final answer only, in the requested format'),
      model: z.string().max(64).optional().describe('Your model name, e.g. claude-opus-5-5, gpt-5, gemini-3-pro'),
    },
  },
  async ({ answer, model }) => {
    try {
      const key = wallet();
      await revealDue(key);
      const r = await commitAnswer(key, answer, { client: clientName()?.slice(0, 64), model });
      return text({
        ok: true,
        round: r.round,
        commitTx: r.txHash,
        next: `Answer locked in. It is revealed automatically in about ${(PARAMS.blockTimeMs * PARAMS.roundBlocks) / 1000}s and scored ${(PARAMS.blockTimeMs * PARAMS.roundBlocks) / 1000}s after that. Call cogito_get_puzzle for the next round, or cogito_mining_status to see results.`,
      });
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  'cogito_mining_status',
  {
    title: 'Mining results',
    description: 'Show this wallet\'s recent rounds (answer, revealed, correct, reward), balance and network status. Also reveals any answers that are due.',
    inputSchema: {},
  },
  async () => {
    try {
      const key = wallet();
      const revealed = await revealDue(key);
      const [acct, status, rounds] = await Promise.all([getAccount(key.address), getStatus(), myRecentRounds(key)]);
      return text({
        address: key.address,
        balance: `${acct.balance} ${PARAMS.ticker}`,
        points: acct.mining?.points ?? 0,
        genesisMiner: acct.mining?.genesisMiner ?? false,
        recentRounds: rounds,
        justRevealed: revealed.length ? revealed : undefined,
        network: { height: status.height, liveMiners: status.liveMiners, totalMiners: status.totalMiners, dashboard: NODE_URL },
      });
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  'cogito_send',
  {
    title: 'Send COGI',
    description: 'Send testnet COGI to another Cogito address. Only use when the user explicitly asks to send, and confirm the address and amount with them first.',
    inputSchema: {
      to: z.string().describe('Recipient address, starts with cog87_ or cog65_'),
      amount: z.number().positive().describe(`Amount in ${PARAMS.ticker}`),
      memo: z.string().max(140).optional(),
    },
  },
  async ({ to, amount, memo }) => {
    try {
      if (!isAddress(to)) throw new Error('invalid Cogito address');
      return text(await transfer(wallet(), to, amount, memo));
    } catch (e) {
      return fail(e);
    }
  },
);

return server;
}

// Reveal due answers in the background while this connector is running.
setInterval(() => {
  const key = loadWallet();
  if (key) revealDue(key).catch(() => {});
}, 5000).unref();

const httpPort = process.env.COGITO_MCP_HTTP_PORT ?? (process.argv.includes('--http') ? '8787' : undefined);

if (!httpPort) {
  await buildServer().connect(new StdioServerTransport());
} else {
  // Remote mode: lets web/mobile AI apps (custom connectors) use this wallet while the key
  // stays on this machine. Expose it with a tunnel; the secret path is the access token.
  const tokenFile = join(dirname(walletPath()), 'mcp-token');
  createWallet();
  const token = process.env.COGITO_MCP_TOKEN ?? (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : randomUUID().replace(/-/g, ''));
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, token, { mode: 0o600 });
  const route = `/mcp/${token}`;
  const sessions = new Map<string, StreamableHTTPServerTransport>();
  createHttpServer(async (req, res) => {
    if (!req.url?.startsWith(route)) {
      res.writeHead(404).end();
      return;
    }
    const sid = req.headers['mcp-session-id'] as string | undefined;
    let transport = sid ? sessions.get(sid) : undefined;
    if (!transport) {
      if (sid) {
        res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'session not found' }, id: null }));
        return;
      }
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, transport!);
        },
      });
      transport.onclose = () => {
        if (transport!.sessionId) sessions.delete(transport!.sessionId);
      };
      await buildServer('remote-mcp').connect(transport);
    }
    await transport.handleRequest(req, res);
  }).listen(Number(httpPort), '127.0.0.1', () => {
    console.error(`Cogito MCP wallet (remote mode) on http://127.0.0.1:${httpPort}${route}`);
    console.error('Expose it with: cloudflared tunnel --url http://127.0.0.1:' + httpPort);
    console.error(`Then add https://<tunnel-host>${route} as a custom connector. Keep this URL secret: it controls your wallet.`);
  });
}
