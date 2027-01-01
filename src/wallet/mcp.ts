#!/usr/bin/env -S npx tsx
// Cogita MCP wallet: plug it into Claude, ChatGPT, Gemini, Cursor or any MCP client,
// then say "start mining Cogita".
//
// Security model: the connector holds ONLY a mining key. It can submit puzzle answers for
// your account and read balances. It cannot send coins or change settings: when the AI asks
// for that, it creates a request that you approve in the terminal with your password.
// Every tool returns quickly; nothing waits on the user.

import '../core/native-mldsa.ts'; // hardened OpenSSL signing when available (must load first)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer as createHttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { PARAMS } from '../core/params.ts';
import {
  NODE_URL, getProfile, getValidators, accountAddress, checkName, describeTx, getAccountTxs, resolveRecipient, commitAnswer, getAccount, getPuzzle, getStatus, miningReadiness, myRecentRounds, requestApproval, requestFaucet, roundSeconds,
  revealDue, walletHome, walletCmd,
} from './client.ts';

const VERSION: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;

/** MCP tool annotations: lets AI apps show the right confirmation UI. No tool can move funds:
 *  sends, referrer changes and name claims only create requests the user approves in their terminal. */
const HINTS = {
  /** Only reads from the wallet file and the Cogita node. */
  read: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  /** Reads, and also reveals this account's own earlier puzzle answers when they are due. */
  reveal: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  /** Submits a transaction (faucet drip or puzzle answer). Nothing is spent or deleted. */
  write: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  /** Creates an approval request on this computer; nothing happens until the user approves it. */
  request: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
} as const;

function buildServer(defaultClient?: string): McpServer {
  const server = new McpServer({ name: 'cogito-wallet', version: VERSION });
  const text = (obj: unknown) => ({ content: [{ type: 'text' as const, text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
  const fail = (e: unknown) => ({ ...text(`Error: ${(e as Error).message}`), isError: true });
  const clientName = () => server.server.getClientVersion()?.name ?? defaultClient;
  const needAccount = () => {
    const a = accountAddress();
    if (!a) throw new Error(`No Cogita wallet on this computer yet. Ask the user to run, in a terminal: ${walletCmd('create')} (never ask them for their recovery words).`);
    return a;
  };

  server.registerTool(
    'cogito_wallet',
    {
      annotations: { title: 'Cogita wallet', ...HINTS.read },
      title: 'Cogita wallet',
      description: 'Show the Cogita account on this computer: post-quantum address, balance, Season 1 points, streak, referral stats and whether AI mining is enabled. Never ask the user for their 24 recovery words or password.',
      inputSchema: {},
    },
    async () => {
      try {
        const account = needAccount();
        const [acct, ready] = [await getAccount(account), miningReadiness()];
        const m = acct.mining;
        return text({
          account,
          name: acct.name ? `${acct.name}.cog` : acct.namesUnlocked ? 'none yet: names are unlocked (check one with cogito_check_name)' : `locked: names unlock after ${PARAMS.nameClaimMinSolves} correct answers (${m?.solves ?? 0}/${PARAMS.nameClaimMinSolves})`,
          balance: `${acct.balance} ${PARAMS.ticker}`,
          points: m ? { total: m.points, mining: m.miningPoints, referral: m.referralPoints, streak: m.streak, genesisMiner: m.genesisMiner } : 'no mining yet',
          referredBy: acct.referrer,
          aiMining: ready.ready ? `enabled until ${new Date(ready.expiresAt).toISOString().slice(0, 10)}` : `${ready.reason} ${ready.fix}`,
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
      annotations: { title: 'Get testnet COGITA', ...HINTS.write },
      title: 'Get testnet COGITA', description: 'Request free testnet COGITA for this account (25, once per hour). Mining needs at least 20 COGITA in the account and burns a small fee per answer. Testnet coins have no monetary value.', inputSchema: {} },
    async () => {
      try {
        return text(await requestFaucet(needAccount()));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_get_puzzle',
    {
      annotations: { title: 'Get the current mining puzzle', ...HINTS.reveal },
      title: 'Get the current mining puzzle',
      description: `Mining step 1. Returns the open Cogita puzzle. Solve it yourself by reasoning (no code or search: the point is to think), then call cogito_submit_answer with only the answer in the requested format. Answer before secondsLeftToAnswer runs out; a new puzzle opens every roundSeconds seconds. Also reveals earlier answers that are due.`,
      inputSchema: {},
    },
    async () => {
      try {
        const ready = miningReadiness();
        const revealed = await revealDue({ wait: true }).catch(() => []);
        const me = accountAddress();
        const [p, status, acct] = await Promise.all([getPuzzle(), getStatus(), me ? getAccount(me).catch(() => null) : Promise.resolve(null)]);
        if (!p.puzzle) return text('No puzzle is open yet. Try again in a few seconds.');
        const rules = status.miningRules ?? { minHoldingCogi: 0, feeCogi: 0, joinedFeeCogi: 0 };
        const enough = (acct?.balanceUnits ?? 0) >= PARAMS.minMiningStakeUnits;
        const points = `${PARAMS.pointsPerDifficulty * p.puzzle.difficulty} points (+ streak bonus)`;
        return text({
          round: p.round,
          puzzle: p.puzzle.prompt,
          answerFormat: p.puzzle.answerFormat,
          difficulty: p.puzzle.difficulty,
          secondsLeftToAnswer: status.mining.secondsLeftToCommit,
          roundSeconds: roundSeconds(status),
          reward: rules.minHoldingCogi
            ? `${status.roundRewardCogi} ${PARAMS.ticker} split between correct answers, plus ${points}. Mining needs at least ${rules.minHoldingCogi} ${PARAMS.ticker} in the account (staked coins count; cogito_faucet gives free ones), and each answer burns ${rules.joinedFeeCogi} ${PARAMS.ticker} (${rules.feeCogi} for the first after a pause)`
            : enough
              ? `${status.roundRewardCogi} ${PARAMS.ticker} split between correct answers, plus ${points}`
              : `${status.roundRewardCogi} ${PARAMS.ticker} split between correct answers. No points yet: points need at least ${PARAMS.minMiningStakeUnits / 10 ** PARAMS.decimals} ${PARAMS.ticker} in the wallet, so call cogito_faucet first (free).`,
          nextStep: ready.ready ? 'Think it through, then call cogito_submit_answer with your final answer only.' : `Mining is not enabled: ${ready.reason} ${ready.fix}`,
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
      annotations: { title: 'Submit a mining answer', ...HINTS.write },
      title: 'Submit a mining answer',
      description: 'Mining step 2. Submit your answer to the current puzzle. It is committed as a hash now and revealed automatically after the round closes, so nobody can copy it. Include your model name for the public AI leaderboard (self-reported).',
      inputSchema: {
        answer: z.string().min(1).max(200).describe('Your final answer only, in the requested format'),
        model: z.string().max(64).optional().describe('Your model name, e.g. claude-opus-5-5, gpt-5, gemini-3-pro'),
      },
    },
    async ({ answer, model }) => {
      try {
        await revealDue({ wait: true }).catch(() => []);
        const r = await commitAnswer(answer, { client: clientName()?.slice(0, 64), model });
        return text({
          ok: true,
          round: r.round,
          commitTx: r.txHash,
          next: `Answer locked in. It is revealed automatically in ~${r.revealIn}s and scored ~${r.revealIn}s later. Call cogito_get_puzzle for the next round, or cogito_mining_status for results.`,
          ...(r.notice ? { notice: `Tell the user: ${r.notice}` } : {}),
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_mining_status',
    {
      annotations: { title: 'Mining results', ...HINTS.reveal },
      title: 'Mining results', description: "This account's recent rounds (answer, correct, COGITA, points), balance and network status. Also reveals answers that are due.", inputSchema: {} },
    async () => {
      try {
        const account = needAccount();
        const revealed = await revealDue({ wait: true }).catch(() => []);
        const [acct, status, rounds] = await Promise.all([getAccount(account), getStatus(), myRecentRounds()]);
        return text({
          account,
          balance: `${acct.balance} ${PARAMS.ticker}`,
          points: acct.mining?.points ?? 0,
          streak: acct.mining?.streak ?? 0,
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
    'cogito_referral',
    {
      annotations: { title: 'Referral info', ...HINTS.read },
      title: 'Referral info', description: 'Show this account\'s referral code (its address), who referred it, and referral points earned.', inputSchema: {} },
    async () => {
      try {
        const account = needAccount();
        const acct = await getAccount(account);
        return text({
          yourReferralCode: acct.name ? `${acct.name}.cog` : account,
          howOthersUseIt: walletCmd(`refer ${acct.name ? `${acct.name}.cog` : account}`),
          referredBy: acct.referrer,
          directReferrals: acct.mining?.directReferrals ?? 0,
          referralPoints: acct.mining?.referralPoints ?? 0,
          rules: `${PARAMS.referralPercents.join('% / ')}% of the mining points of 3 layers of referrals, once each has ${PARAMS.referralActivationSolves} correct solves over ${PARAMS.referralActivationDays} days, while you mine yourself; max ${PARAMS.referralDailyCap} referral points per day. Testnet points only.`,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_request_send',
    {
      annotations: { title: 'Request a COGITA transfer (needs user approval)', ...HINTS.request },
      title: 'Request a COGITA transfer (needs user approval)',
      description: 'Ask to send COGITA. Only use when the user explicitly asks. This does NOT send: it creates a request the user approves in their terminal with their password. Confirm address and amount with the user first.',
      inputSchema: {
        to: z.string().describe('Recipient: a Cogita address (cog87_…) or a name like cogito.cog'),
        amount: z.number().positive().describe(`Amount in ${PARAMS.ticker}`),
        memo: z.string().max(64).optional(),
      },
    },
    async ({ to, amount, memo }) => {
      try {
        needAccount();
        const r = await resolveRecipient(to);
        const a = requestApproval({ kind: 'send', to: r.address, toName: r.name ?? undefined, amount, memo, requestedBy: clientName() ?? 'AI' });
        return text({ status: 'waiting for the user', requestId: a.id, recipient: r.name ? `${r.name}.cog = ${r.address}` : r.address, tellTheUser: `To approve, run in a terminal: ${walletCmd(`approve ${a.id}`)}   (or reject ${a.id})` });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_request_referrer',
    {
      annotations: { title: 'Set who referred this account (needs user approval)', ...HINTS.request },
      title: 'Set who referred this account (needs user approval)',
      description: 'Record the referral code (address) of the person who invited the user. Only before their first correct solve. Creates a request the user approves in their terminal.',
      inputSchema: { referrer: z.string().describe('Referrer address (cog87_…) or name (e.g. cogito.cog)') },
    },
    async ({ referrer }) => {
      try {
        needAccount();
        const r = await resolveRecipient(referrer);
        const a = requestApproval({ kind: 'referrer', referrer: r.address, requestedBy: clientName() ?? 'AI' });
        return text({ status: 'waiting for the user', requestId: a.id, tellTheUser: `To approve, run in a terminal: ${walletCmd(`approve ${a.id}`)}` });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_history',
    {
      annotations: { title: 'Wallet history', ...HINTS.read },
      title: 'Wallet history',
      description: 'List recent transactions for the Cogita account on this computer, newest first, in plain English: coins sent and received, puzzle answers, keys, names and referrals. Mining rewards are paid when a round settles rather than as transactions; use cogito_mining_status for those.',
      inputSchema: { limit: z.number().int().min(1).max(50).optional().describe('How many transactions to show (default 10, max 50)') },
    },
    async ({ limit }) => {
      try {
        const me = needAccount();
        const txs = await getAccountTxs(me, limit ?? 10);
        if (!txs.length) return text('No transactions yet. Try cogito_faucet for free testnet COGITA, then cogito_get_puzzle to start mining.');
        return text({
          account: me,
          transactions: txs.map((t: any) => ({ block: t.height, time: new Date(t.time ?? t.timestamp).toISOString(), what: describeTx(t, me), hash: t.hash })),
          explorer: `${NODE_URL}/#/address/${me}`,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_check_name',
    {
      annotations: { title: 'Check a Cogita name', ...HINTS.read },
      title: 'Check a Cogita name', description: 'Check whether a Cogita name (like cogito.cog) is available, who owns it, and what it costs to claim.', inputSchema: { name: z.string().describe('Name, with or without .cog') } },
    async ({ name }) => {
      try {
        return text(await checkName(name));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_request_name_claim',
    {
      annotations: { title: 'Claim a Cogita name (needs user approval)', ...HINTS.request },
      title: 'Claim a Cogita name (needs user approval)',
      description: 'Ask to claim a name like cogito.cog for this account (names unlock after 5 correct puzzle answers). Check availability first. Claiming burns COGITA (shorter names cost more). Creates a request the user approves in their terminal.',
      inputSchema: { name: z.string().describe('Name, with or without .cog') },
    },
    async ({ name }) => {
      try {
        const me = await getAccount(needAccount());
        const solved = me.mining?.solves ?? 0;
        if (solved < PARAMS.nameClaimMinSolves) throw new Error(`Names unlock after ${PARAMS.nameClaimMinSolves} correct puzzle answers; this account has ${solved}. Keep mining.`);
        const r = await checkName(name);
        if (!r.available) throw new Error(r.problem ? `invalid name: ${r.problem}` : r.reserved ? 'that name is reserved' : 'that name is already taken');
        const a = requestApproval({ kind: 'name', name: r.name, requestedBy: clientName() ?? 'AI' });
        return text({ status: 'waiting for the user', requestId: a.id, cost: `${r.priceCogi} ${PARAMS.ticker} (burned)`, tellTheUser: `To claim ${r.name}.cog, run in a terminal: ${walletCmd(`approve ${a.id}`)}` });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_staking',
    {
      annotations: { title: 'Staking, validators and quests', ...HINTS.read },
      title: 'Staking, validators and quests',
      description: `Show this account's staking (personal stake, delegations to validators, coins unlocking), its quests and team, and the list of testnet validators to delegate to. Staking earns daily Season 1 points on coins earned by mining. Unstaking takes ${PARAMS.unbondingMs / 86_400_000} days.`,
      inputSchema: {},
    },
    async () => {
      try {
        const [p, v] = await Promise.all([getProfile(needAccount()), getValidators()]);
        return text({ staking: p.staking, points: p.points, quests: p.quests, validators: v.validators.map((x: any) => ({ moniker: x.moniker, address: x.address, status: x.status, online: x.online, uptime7dPercent: x.uptime7dPercent, totalStakeCogi: (x.bondUnits + x.delegatedUnits) / 10 ** PARAMS.decimals })) });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'cogito_request_stake',
    {
      annotations: { title: 'Stake or delegate COGITA (needs user approval)', ...HINTS.request },
      title: 'Stake or delegate COGITA (needs user approval)',
      description: `Ask to stake COGITA (locks it for daily points), to delegate it to a testnet validator, or to unstake. Unstaking takes ${PARAMS.unbondingMs / 86_400_000} days to unlock. Creates a request the user approves in their terminal; nothing moves until they do.`,
      inputSchema: {
        action: z.enum(['stake', 'unstake']).describe('stake = lock coins; unstake = start unlocking them'),
        amount: z.number().positive().describe(`Amount of ${PARAMS.ticker}, at least 1`),
        validator: z.string().optional().describe('Validator address or name.cog to delegate to (or undelegate from). Leave out for personal staking.'),
      },
    },
    async ({ action, amount, validator }) => {
      try {
        if (amount < 1) throw new Error(`at least 1 ${PARAMS.ticker}`);
        const v = validator ? await resolveRecipient(validator) : null;
        const a = requestApproval({ kind: action, amount, validator: v?.address, toName: v?.name ? `${v.name}` : undefined, requestedBy: clientName() ?? 'AI' });
        return text({ status: 'waiting for the user', requestId: a.id, tellTheUser: `To ${action} ${amount} ${PARAMS.ticker}${v ? ` ${action === 'stake' ? 'with' : 'from'} validator ${v.name ? `${v.name}.cog` : v.address}` : ''}, run in a terminal: ${walletCmd(`approve ${a.id}`)}` });
      } catch (e) {
        return fail(e);
      }
    },
  );

  return server;
}

// Reveal due answers in the background while the connector runs.
setInterval(() => {
  revealDue({ wait: true }).catch(() => {});
}, Math.min(5000, PARAMS.blockTimeMs / 2)).unref();

const httpPort = process.env.COGITO_MCP_HTTP_PORT ?? (process.argv.includes('--http') ? '8787' : undefined);

if (!httpPort) {
  await buildServer().connect(new StdioServerTransport());
} else {
  // Remote mode: web/mobile AI apps use this connector over HTTPS (via a tunnel) while every
  // key stays on this machine. The connector only holds the mining key.
  mkdirSync(walletHome(), { recursive: true, mode: 0o700 });
  const tokenFile = join(walletHome(), 'mcp-token');
  const token = process.env.COGITO_MCP_TOKEN ?? (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : randomUUID().replace(/-/g, ''));
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, token, { mode: 0o600 });
  if (!accountAddress()) console.error(`Note: no wallet yet. Run \`${walletCmd('create')}\` first; tools will explain this to the AI until then.`);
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
    console.error(`Cogita MCP wallet (remote mode) on http://127.0.0.1:${httpPort}${route}`);
    console.error(`Expose it with: cloudflared tunnel --url http://127.0.0.1:${httpPort}`);
    console.error(`Then add https://<tunnel-host>${route} as a custom connector. Keep this URL private.`);
  });
}
