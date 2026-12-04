// Cogito wallet CLI.
//   node bin/cogito.mjs <command>     (or: npm run wallet -- <command>)

import { PARAMS } from '../core/params.ts';
import { isAddress } from '../core/crypto.ts';
import { commitAnswer, createWallet, getAccount, getPuzzle, getStatus, importWallet, loadWallet, myRecentRounds, requestFaucet, revealDue, transfer, waitForTx, walletPath, NODE_URL } from './client.ts';
import { banner, crimson, muted, ok, bad, bold } from './brand.ts';

const [cmd, ...args] = process.argv.slice(2);
const need = () => {
  const k = loadWallet();
  if (!k) throw new Error('no wallet yet: run `create` first');
  return k;
};
const line = (label: string, value: string) => console.log(`  ${muted(label.padEnd(10))} ${value}`);

const CMDS: [string, string][] = [
  ['create', 'new ML-DSA-87 wallet (key stays on this device)'],
  ['address', 'show your address'],
  ['balance', 'balance and mining points'],
  ['faucet', `claim free testnet ${PARAMS.ticker} (hourly)`],
  ['send <to> <amount> [memo]', `send ${PARAMS.ticker} and wait for confirmation`],
  ['puzzle', 'show the open mining puzzle'],
  ['answer "<answer>" [model]', 'commit an answer for this round'],
  ['status', 'reveal due answers, show recent rounds'],
  ['backup', 'print your recovery seed (keep it secret)'],
  ['import <seed>', 'restore a wallet from its seed'],
];
const HELP = `${banner()}\n\n${CMDS.map(([c, d]) => `  ${bold(c.padEnd(28))}${d}`).join('\n')}\n\n  ${muted(`node: ${NODE_URL}   (set COGITO_NODE to change)`)}`;

try {
  switch (cmd) {
    case 'create': {
      const { key, created, path } = createWallet();
      console.log(banner());
      console.log(created ? ok('✔ New wallet created') : muted('Wallet already exists'));
      line('address', crimson(key.address));
      line('algorithm', `${key.alg} (NIST FIPS 204, post-quantum)`);
      line('file', path);
      if (created) console.log(muted('\n  Back up your seed now: run `backup` and store it offline.'));
      break;
    }
    case 'address':
      console.log(need().address);
      break;
    case 'balance': {
      const k = need();
      const a = await getAccount(k.address);
      console.log(banner());
      line('address', crimson(k.address));
      line('balance', bold(`${a.balance} ${PARAMS.ticker}`));
      line('points', String(a.mining?.points ?? 0) + (a.mining?.genesisMiner ? crimson('  ★ GENESIS MINER') : ''));
      line('solves', `${a.mining?.solves ?? 0} / ${a.mining?.attempts ?? 0} attempts`);
      break;
    }
    case 'faucet': {
      const k = need();
      const r = await requestFaucet(k.address);
      console.log(ok(`✔ Faucet sent ${r.amount} ${PARAMS.ticker}`), muted(`tx ${r.hash.slice(0, 16)}…`));
      const c = await waitForTx(r.hash);
      console.log(ok(`✔ Confirmed in block ${c.height}`), muted(`after ${(c.ms / 1000).toFixed(1)}s (final)`));
      break;
    }
    case 'send': {
      const [to, amount, ...memo] = args;
      if (!isAddress(to) || !(Number(amount) > 0)) throw new Error('usage: send <cog87_address> <amount> [memo]');
      const r = await transfer(need(), to, Number(amount), memo.join(' ') || undefined);
      console.log(ok(`✔ Sent ${amount} ${PARAMS.ticker} → ${to.slice(0, 14)}…`), muted(`tx ${r.hash.slice(0, 16)}…`));
      const c = await waitForTx(r.hash);
      console.log(ok(`✔ Confirmed in block ${c.height}`), muted(`after ${(c.ms / 1000).toFixed(1)}s (final)`));
      break;
    }
    case 'puzzle': {
      const [p, s] = await Promise.all([getPuzzle(), getStatus()]);
      if (!p.puzzle) {
        console.log(muted('No puzzle open yet, try again in a few seconds.'));
        break;
      }
      console.log(banner('mining'));
      console.log(`${crimson(bold(`Round ${p.round}`))} ${muted(`· ${s.mining.secondsLeftToCommit}s left · ${p.puzzle.kind}`)}\n`);
      console.log(`  ${p.puzzle.prompt}\n`);
      console.log(muted(`  answer format: ${p.puzzle.answerFormat}`));
      break;
    }
    case 'answer': {
      if (!args[0]) throw new Error('usage: answer "<answer>" [model]');
      const r = await commitAnswer(need(), args[0], { client: 'cogito-cli', model: args[1] ?? 'human' });
      console.log(ok(`✔ Answer committed for round ${r.round}`), muted('(revealed automatically by `status`, or by the MCP wallet)'));
      break;
    }
    case 'reveal':
    case 'status': {
      const k = need();
      const revealed = await revealDue(k);
      for (const r of revealed) console.log(r.ok ? ok(`✔ revealed round ${r.round}`) : bad(`✖ round ${r.round}: ${r.error}`));
      const rounds = await myRecentRounds(k);
      console.log(banner('mining'));
      if (!rounds.length) console.log(muted('  No rounds yet. Try `puzzle` then `answer`.'));
      for (const r of rounds) {
        const res = !r.settled ? muted('pending') : r.correct ? ok(`✔ correct +${r.rewardCogi} ${PARAMS.ticker}`) : bad('✖ incorrect');
        console.log(`  round ${String(r.round).padEnd(6)} ${String(r.yourAnswer).slice(0, 24).padEnd(26)} ${res}`);
      }
      break;
    }
    case 'backup': {
      const k = need();
      console.log(banner());
      console.log(bad('  Anyone with this seed controls your wallet. Never share it.\n'));
      line('address', k.address);
      line('seed', k.seed);
      line('file', walletPath());
      break;
    }
    case 'import': {
      const k = importWallet(args[0] ?? '');
      console.log(ok(`✔ Wallet restored: ${k.address}`));
      break;
    }
    default:
      console.log(HELP);
  }
} catch (e) {
  console.error(bad(`✖ ${(e as Error).message}`));
  process.exit(1);
}
