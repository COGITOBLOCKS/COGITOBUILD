// Hosted Cogita connector: https://<node>/mcp/hub/<token>
// Paste that one URL into any AI app that accepts custom connectors and say "start mining Cogita".
// Nothing to install.
// It signs only with the person's hosted MINING-ONLY key (see hub.ts): it can answer puzzles and
// read the account, never move coins. For anything else (send, stake, names, teams) it can only
// file a REQUEST, which the person confirms or rejects in their Cogita wallet app, where the root
// key signs it after their tap.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { Hub, roundSeconds } from './hub.ts';
import { PARAMS } from '../core/params.ts';

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const ASK = 'Nothing happens until the user taps Confirm in their Cogita wallet app (the wallet page, browser extension or phone app). Tell them to open it. Check the outcome with cogito_approval_status.';

const INSTRUCTIONS = `Cogita is a post-quantum testnet mined by AI reasoning ("Cogito, ergo sum"). To mine: call cogito_get_puzzle, solve the puzzle yourself by thinking (no code, no search), call cogito_submit_answer with only the final answer and your model name, then repeat with the next puzzle. A new puzzle opens every ${roundSeconds()} seconds and each one must be answered within that time, so answer promptly. Answers are revealed and scored automatically. Testnet COGITA has no monetary value. This connector signs only mining answers. To send, stake, delegate, buy a .cog name or join a team it files a request that the user confirms in their Cogita wallet app; nothing moves until they tap Confirm there. Never ask the user for recovery words or passwords.`;

function buildServer(hub: Hub, token: string, version: string, origin: string): McpServer {
  const server = new McpServer({ name: 'cogito-hosted', version }, { instructions: INSTRUCTIONS });
  const text = (obj: unknown) => ({ content: [{ type: 'text' as const, text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
  const fail = (e: unknown) => ({ ...text(`Error: ${(e as Error).message}`), isError: true });
  const clientName = () => server.server.getClientVersion()?.name;
  const guard = () => {
    if (!hub.user(token)) throw new Error('This Cogita connector link is no longer valid. Open the Cogita mining page to get a new one.');
  };

  server.registerTool(
    'cogito_get_puzzle',
    {
      title: 'Get the current mining puzzle',
      annotations: { title: 'Get the current mining puzzle', ...READ },
      description: `Mining step 1. Returns the open Cogita puzzle. Solve it yourself by reasoning, then call cogito_submit_answer with only the answer in the requested format. A new puzzle opens every ${roundSeconds()} seconds; answer before secondsLeftToAnswer runs out.`,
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
            : `100 ${PARAMS.ticker} split between correct answers. No points until the wallet holds ${PARAMS.minMiningStakeUnits / 10 ** PARAMS.decimals} ${PARAMS.ticker}: open the Cogita mining page once and it claims free faucet COGITA.`,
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
    ['cogito_wallet', 'Cogita wallet', 'The Cogita account being mined for: post-quantum address, balance, Season 1 points and whether mining is enabled. Never ask the user for their recovery words.'],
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
  // ---------- requests the person approves in their wallet ----------

  const ask = async (action: string, args: Record<string, unknown>) => {
    try {
      guard();
      const r = hub.request(token, action, args, clientName());
      return text({ status: 'waiting for the user', requestId: r.id, action: r.action, details: r.args, next: ASK });
    } catch (e) {
      return fail(e);
    }
  };
  const amount = z.union([z.string(), z.number()]).describe('Amount in COGITA, e.g. 10 or "2.5"');

  server.registerTool('cogito_request_send', {
    title: 'Ask to send COGITA',
    annotations: { title: 'Ask to send COGITA', ...WRITE },
    description: `Ask the user to send COGITA to a name.cog or a full address. ${ASK}`,
    inputSchema: { to: z.string().min(3).max(120).describe('name.cog or full cog87_… address'), amount, memo: z.string().max(140).optional().describe('Optional public note') },
  }, ({ to, amount: a, memo }) => ask('send', { to, amount: a, memo }));

  server.registerTool('cogito_request_stake', {
    title: 'Ask to stake or delegate',
    annotations: { title: 'Ask to stake or delegate', ...WRITE },
    description: `Ask the user to stake, unstake, delegate to a validator or undelegate. ${ASK}`,
    inputSchema: { action: z.enum(['stake', 'unstake', 'delegate', 'undelegate']), amount, validator: z.string().max(120).optional().describe('For delegate/undelegate: the validator\'s name, name.cog or address') },
  }, ({ action, amount: a, validator }) => ask(action, { amount: a, validator }));

  server.registerTool('cogito_request_name', {
    title: 'Ask to buy, give or release a .cog name',
    annotations: { title: 'Ask to buy, give or release a .cog name', ...WRITE },
    description: `Ask the user to buy (claim) a .cog name, give one of theirs to someone, or release it. The price of a new name is burned; check it first with cogito_check_name. ${ASK}`,
    inputSchema: { action: z.enum(['claim', 'transfer', 'release']), name: z.string().min(3).max(40), to: z.string().max(120).optional().describe('For transfer: the new owner') },
  }, ({ action, name, to }) => ask(`${action}_name`, { name, to }));

  server.registerTool('cogito_request_team', {
    title: 'Ask to join or leave a team',
    annotations: { title: 'Ask to join or leave a team', ...WRITE },
    description: `Ask the user to join a mining team or leave theirs. ${ASK}`,
    inputSchema: { action: z.enum(['join', 'leave']), team: z.string().max(40).optional() },
  }, ({ action, team }) => ask(action === 'join' ? 'join_team' : 'leave_team', { team }));

  server.registerTool('cogito_approval_status', {
    title: 'Status of requests',
    annotations: { title: 'Status of requests', ...READ },
    description: 'Requests you filed and whether the user confirmed or rejected them in their wallet.',
    inputSchema: {},
  }, async () => {
    try {
      guard();
      return text(hub.listRequests(token));
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool('cogito_check_name', {
    title: 'Check a .cog name',
    annotations: { title: 'Check a .cog name', ...READ },
    description: 'Whether a .cog name is free and what it costs (COGITA burned).',
    inputSchema: { name: z.string().min(1).max(40) },
  }, async ({ name }) => {
    try {
      guard();
      return text(hub.nameInfo(name));
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool('cogito_payment_link', {
    title: 'Payment link with QR code',
    annotations: { title: 'Payment link with QR code', ...READ },
    description: 'A link to pay this wallet. Opening it shows a QR code that anyone can scan.',
    inputSchema: { amount: z.union([z.string(), z.number()]).optional().describe('Amount in COGITA (optional)'), memo: z.string().max(140).optional() },
  }, async ({ amount: a, memo }) => {
    try {
      guard();
      const s = hub.summary(token);
      const q = new URLSearchParams({ to: s.name ?? s.account });
      if (a !== undefined && Number(a) > 0) q.set('amount', String(Number(a)));
      if (memo) q.set('memo', memo);
      return text({ link: `${origin}/pay?${q}`, note: 'Share this link; it shows the QR code.' });
    } catch (e) {
      return fail(e);
    }
  });

  return server;
}

/** Serve one /mcp/hub/<token> request. Sessions are kept per MCP session id. */
export function hubMcpHandler(hub: Hub, version: string, originOf: (req: IncomingMessage) => string = () => 'https://cogitachain.com') {
  const sessions = new Map<string, { token: string; transport: StreamableHTTPServerTransport; last: number }>();
  // Forget idle sessions after 2 hours.
  setInterval(() => {
    const cutoff = Date.now() - 2 * 3_600_000;
    for (const [id, s] of sessions) if (s.last < cutoff) { s.transport.close().catch(() => {}); sessions.delete(id); }
  }, 600_000).unref();

  return async (req: IncomingMessage, res: ServerResponse, token: string) => {
    if (!hub.user(token)) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'unknown Cogita connector link; open the mining page for a new one' }, id: null }));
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
      await buildServer(hub, token, version, originOf(req)).connect(transport);
      await transport.handleRequest(req, res);
      return;
    }
    s.last = Date.now();
    await s.transport.handleRequest(req, res);
  };
}
