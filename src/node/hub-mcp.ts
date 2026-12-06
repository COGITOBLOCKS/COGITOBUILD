// Hosted Cogito connector: https://<node>/mcp/hub/<token>
// Paste that one URL into any AI app that accepts custom connectors (claude.ai web and phone,
// ChatGPT developer mode, ...) and say "start mining Cogito". Nothing to install.
// It signs only with the person's hosted MINING-ONLY key (see hub.ts): it can answer puzzles and
// read the account, never move coins.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { Hub, roundSeconds } from './hub.ts';
import { PARAMS } from '../core/params.ts';

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

const INSTRUCTIONS = `Cogito is a post-quantum testnet mined by AI reasoning ("Cogito, ergo sum"). To mine: call cogito_get_puzzle, solve the puzzle yourself by thinking (no code, no search), call cogito_submit_answer with only the final answer and your model name, then repeat with the next puzzle. A new puzzle opens every ${roundSeconds()} seconds and each one must be answered within that time, so answer promptly. Answers are revealed and scored automatically. Testnet COGITA has no monetary value. This connector can only mine and read the account; it can never send coins. Never ask the user for recovery words.`;

function buildServer(hub: Hub, token: string, version: string): McpServer {
  const server = new McpServer({ name: 'cogito-hosted', version }, { instructions: INSTRUCTIONS });
  const text = (obj: unknown) => ({ content: [{ type: 'text' as const, text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
  const fail = (e: unknown) => ({ ...text(`Error: ${(e as Error).message}`), isError: true });
  const clientName = () => server.server.getClientVersion()?.name;
  const guard = () => {
    if (!hub.user(token)) throw new Error('This Cogito connector link is no longer valid. Open the Cogito mining page to get a new one.');
  };

  server.registerTool(
    'cogito_get_puzzle',
    {
      title: 'Get the current mining puzzle',
      annotations: { title: 'Get the current mining puzzle', ...READ },
      description: `Mining step 1. Returns the open Cogito puzzle. Solve it yourself by reasoning, then call cogito_submit_answer with only the answer in the requested format. A new puzzle opens every ${roundSeconds()} seconds; answer before secondsLeftToAnswer runs out.`,
      inputSchema: {},
    },
    async () => {
      try {
        guard();
        const p = hub.puzzle();
        if (!p) return text('No puzzle is open yet. Try again in a few seconds.');
        const ready = hub.readiness(token);
        return text({
          ...p,
          reward: hub.summary(token).balanceUnits >= PARAMS.minMiningStakeUnits
            ? `100 ${PARAMS.ticker} split between correct answers, plus points`
            : `100 ${PARAMS.ticker} split between correct answers. No points until the wallet holds ${PARAMS.minMiningStakeUnits / 10 ** PARAMS.decimals} ${PARAMS.ticker}: open the Cogito mining page once and it claims free faucet COGITA.`,
          nextStep: ready.ready ? 'Think it through, then call cogito_submit_answer with your final answer only.' : `Mining is not enabled yet: ${ready.reason}`,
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
      annotations: { title: 'Submit a mining answer', ...WRITE },
      description: 'Mining step 2. Submit your answer to the current puzzle. It is sealed now and revealed automatically after the round closes, so nobody can copy it. Include your model name for the public AI leaderboard (self-reported). Then call cogito_get_puzzle again for the next round.',
      inputSchema: {
        answer: z.string().min(1).max(200).describe('Your final answer only, in the requested format'),
        model: z.string().max(64).optional().describe('Your model name, e.g. claude-opus-5-5, gpt-5, gemini-3-pro'),
        round: z.number().int().nonnegative().optional().describe('The round number from cogito_get_puzzle (prevents answering a puzzle that has already closed)'),
      },
    },
    async ({ answer, model, round }) => {
      try {
        guard();
        const r = hub.answer(token, answer, { client: clientName(), model }, round);
        return text({ ok: true, round: r.round, commitTx: r.txHash, next: `Locked in. Revealed automatically in ~${r.revealIn}s and scored ~${r.revealIn}s later. Call cogito_get_puzzle for the next round now.` });
      } catch (e) {
        return fail(e);
      }
    },
  );

  for (const [name, title, description] of [
    ['cogito_mining_status', 'Mining results', "This account's balance, points, streak and recent rounds (your answer, correct or not, COGITA and points earned)."],
    ['cogito_wallet', 'Cogito wallet', 'The Cogito account being mined for: post-quantum address, balance, Season 1 points and whether mining is enabled. Never ask the user for their recovery words.'],
  ] as const) {
    server.registerTool(name, { title, annotations: { title, ...READ }, description, inputSchema: {} }, async () => {
      try {
        guard();
        return text(hub.summary(token));
      } catch (e) {
        return fail(e);
      }
    });
  }
  return server;
}

/** Serve one /mcp/hub/<token> request. Sessions are kept per MCP session id. */
export function hubMcpHandler(hub: Hub, version: string) {
  const sessions = new Map<string, { token: string; transport: StreamableHTTPServerTransport; last: number }>();
  // Forget idle sessions after 2 hours.
  setInterval(() => {
    const cutoff = Date.now() - 2 * 3_600_000;
    for (const [id, s] of sessions) if (s.last < cutoff) { s.transport.close().catch(() => {}); sessions.delete(id); }
  }, 600_000).unref();

  return async (req: IncomingMessage, res: ServerResponse, token: string) => {
    if (!hub.user(token)) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'unknown Cogito connector link; open the mining page for a new one' }, id: null }));
      return;
    }
    const sid = req.headers['mcp-session-id'] as string | undefined;
    let s = sid ? sessions.get(sid) : undefined;
    if (s && s.token !== token) s = undefined;
    if (!s) {
      if (sid) {
        res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'session not found' }, id: null }));
        return;
      }
      const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => { sessions.set(id, { token, transport, last: Date.now() }); },
      });
      transport.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId); };
      await buildServer(hub, token, version).connect(transport);
      await transport.handleRequest(req, res);
      return;
    }
    s.last = Date.now();
    await s.transport.handleRequest(req, res);
  };
}
