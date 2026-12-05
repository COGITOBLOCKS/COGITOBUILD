// Cogito wallet CLI:  npm run wallet -- <command>   (or: node bin/cogito.mjs <command>)

import { PARAMS } from '../core/params.ts';
import { isAddress, shortAddress } from '../core/crypto.ts';
import { normalizeName, nameProblem } from '../core/tx.ts';
import { isBackupString, isValidMnemonic } from '../core/keys.ts';
import {
  NODE_URL, accountAddress, approve, authorizeMining, backupString, commitAnswer, createAccount, getAccount, getAccountTxs, getPuzzle, getStatus,
  hasWallet, importAccount, checkName, claimName, transferName, releaseName, resolveRecipient, listApprovals, miningReadiness, miningSigner, myRecentRounds, reject, requestFaucet, revealDue, revealWords, revokeKey,
  setReferrer, transfer, waitForTx, walletHome, walletCmd,
} from './client.ts';
import { banner, crimson, muted, ok, bad, bold } from './brand.ts';

const [cmd, ...args] = process.argv.slice(2);
const line = (label: string, value: string) => console.log(`  ${muted(label.padEnd(12))} ${value}`);

/** Password from COGITO_PASSWORD or a hidden prompt. Never waits forever: with no terminal it fails at once. */
async function password(prompt = 'Wallet password: ', confirm = false): Promise<string> {
  if (process.env.COGITO_PASSWORD) return process.env.COGITO_PASSWORD;
  if (!process.stdin.isTTY) throw new Error('a password is needed: run this in a terminal, or set COGITO_PASSWORD');
  const ask = (q: string) =>
    new Promise<string>((resolve, rejectP) => {
      process.stdout.write(q);
      const stdin = process.stdin;
      let buf = '';
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding('utf8');
      const onData = (ch: string) => {
        for (const c of ch) {
          if (c === '\r' || c === '\n') {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.off('data', onData);
            process.stdout.write('\n');
            return resolve(buf);
          }
          if (c === '\u0003') {
            stdin.setRawMode(false);
            process.stdout.write('\n');
            return rejectP(new Error('cancelled'));
          }
          if (c === '\u007f' || c === '\b') buf = buf.slice(0, -1);
          else buf += c;
        }
      };
      stdin.on('data', onData);
    });
  const p = await ask(prompt);
  if (confirm && (await ask('Repeat password: ')) !== p) throw new Error('passwords did not match');
  return p;
}

const CMDS: [string, string][] = [
  ['create', 'new wallet: 24 recovery words + password'],
  ['import <24 words | COGITO1-…>', 'restore from words or an encrypted backup'],
  ['backup', 'encrypted backup string, safe to copy and paste'],
  ['words', 'show your 24 recovery words (keep them offline)'],
  ['address · balance · history', 'your account'],
  ['faucet', `claim free testnet ${PARAMS.ticker} (hourly)`],
  ['send <address | name.cog> <amount> [memo]', `send ${PARAMS.ticker} and wait for confirmation`],
  ['name check | claim | release <name>', 'Cogito names, e.g. cogito.cog'],
  ['name transfer <name> <to>', 'give a name to another account'],
  ['authorize-mining [days]', 'let your AI mine for N days (default 30)'],
  ['keys · revoke <key>', 'list or remove authorised keys'],
  ['refer <address> · referral', 'set who referred you · your referral stats'],
  ['approvals · approve <id> · reject <id>', 'requests your AI made that need you'],
  ['puzzle · answer "<answer>" · status', 'mine by hand'],
];
const HELP = () => `${banner()}\n\n${CMDS.map(([c, d]) => `  ${bold(c.padEnd(44))}${d}`).join('\n')}\n\n  ${muted(`node: ${NODE_URL}   wallet: ${walletHome()}`)}`;

function needAccount(): string {
  const a = accountAddress();
  if (!a) throw new Error('no wallet yet: run `create` (or `import`)');
  return a;
}

async function confirmTx(hash: string, what: string) {
  console.log(ok(`✔ ${what}`), muted(`tx ${hash.slice(0, 16)}…`));
  const c = await waitForTx(hash);
  console.log(ok(`✔ Confirmed in block ${c.height}`), muted(`after ${(c.ms / 1000).toFixed(1)}s (final)`));
}

try {
  switch (cmd) {
    case 'create': {
      if (hasWallet()) throw new Error(`a wallet already exists (${accountAddress()})`);
      console.log(banner());
      console.log(muted('  Choose a password (8+ characters). It encrypts your wallet on this device.\n'));
      const pw = await password('New password: ', true);
      const { words, account } = createAccount(pw);
      console.log(ok('\n✔ Wallet created'));
      line('account', crimson(account));
      line('signatures', 'ML-DSA-87 (NIST FIPS 204, post-quantum)');
      console.log(`\n  ${bold('Your 24 recovery words')} ${muted('(write them on paper, in order; shown once)')}\n`);
      words.split(' ').forEach((w, i) => process.stdout.write(`  ${muted(String(i + 1).padStart(2))} ${w.padEnd(10)}${(i + 1) % 4 === 0 ? '\n' : ''}`));
      console.log(`\n  ${bad('Anyone with these words controls your account. Never type them into a website or an AI chat.')}`);
      console.log(muted('  For a copy you can paste safely, run `backup`: it is encrypted.\n'));
      try {
        const r = await authorizeMining(pw);
        console.log(ok(`✔ AI mining enabled for 30 days`), muted(`(mining key ${r.miningKey.slice(0, 14)}…)`));
      } catch (e) {
        console.log(muted(`  Mining not enabled yet (${(e as Error).message}). Run \`authorize-mining\` when the node is reachable.`));
      }
      break;
    }
    case 'import': {
      const input = args.join(' ').trim();
      if (!isBackupString(input) && !isValidMnemonic(input)) throw new Error('give 24 recovery words (in quotes) or a COGITO1- backup string');
      const backupPw = isBackupString(input) ? await password('Backup password: ') : undefined;
      const pw = await password('New wallet password: ', true);
      const { account } = importAccount(input, pw, backupPw);
      console.log(ok(`✔ Wallet restored: ${account}`));
      console.log(muted('  Run `authorize-mining` to let your AI mine from this device.'));
      break;
    }
    case 'backup': {
      const s = backupString(await password());
      console.log(banner());
      console.log(`\n  ${bold('Encrypted backup')} ${muted('(safe to copy, paste or store in the cloud: it needs your password to open)')}\n`);
      console.log(`  ${crimson(s)}\n`);
      console.log(muted(`  Restore with:  ${walletCmd('import <this string>')}`));
      break;
    }
    case 'words': {
      const w = revealWords(await password());
      console.log(bad('\n  Anyone with these words controls your account. Never share them.\n'));
      w.split(' ').forEach((x, i) => process.stdout.write(`  ${muted(String(i + 1).padStart(2))} ${x.padEnd(10)}${(i + 1) % 4 === 0 ? '\n' : ''}`));
      console.log();
      break;
    }
    case 'address':
      console.log(needAccount());
      break;
    case 'balance': {
      const addr = needAccount();
      const a = await getAccount(addr);
      const m = a.mining;
      const r = miningReadiness();
      console.log(banner());
      line('account', crimson(addr));
      if (a.name) line('name', bold(`${a.name}.cog`));
      else line('names', a.namesUnlocked ? ok('unlocked: claim one with `name claim <name>`') : muted(`unlock after ${PARAMS.nameClaimMinSolves} correct answers (${m?.solves ?? 0}/${PARAMS.nameClaimMinSolves})`));
      line('balance', bold(`${a.balance} ${PARAMS.ticker}`));
      line('points', `${m?.points ?? 0}  ${muted(`(mining ${m?.miningPoints ?? 0} · referral ${m?.referralPoints ?? 0})`)}${m?.genesisMiner ? crimson('  ★ GENESIS MINER') : ''}`);
      line('solves', `${m?.solves ?? 0} / ${m?.attempts ?? 0}   streak ${m?.streak ?? 0} (best ${m?.bestStreak ?? 0})`);
      line('AI mining', r.ready ? ok(`on until ${new Date(r.expiresAt).toLocaleDateString()}`) : bad(`off: ${r.fix}`));
      break;
    }
    case 'history': {
      const me = needAccount();
      const txs = await getAccountTxs(me);
      console.log(banner('history'));
      if (!txs.length) console.log(muted('  No transactions yet.'));
      for (const t of txs.slice(0, 20)) {
        const p = t.payload;
        const what =
          p.type === 'transfer' ? (t.from === me ? `sent ${p.amount / 1e6} → ${p.to.slice(0, 12)}…` : `received ${p.amount / 1e6} ← ${t.from.slice(0, 12)}…`)
          : p.type === 'set_referrer' ? (t.from === me ? `referred by ${p.referrer.slice(0, 12)}…` : `new referral: ${t.from.slice(0, 12)}…`)
          : p.type === 'key_add' ? `authorised ${p.role} key` : p.type === 'key_remove' ? 'removed a key'
          : p.type === 'name_claim' ? `claimed ${p.name}.cog` : p.type === 'name_release' ? `released ${p.name}.cog`
          : p.type === 'name_transfer' ? (t.from === me ? `gave ${p.name}.cog away` : `received ${p.name}.cog`)
          : `mining ${p.type} (round ${p.round})`;
        console.log(`  ${muted(`#${t.height}`.padEnd(8))} ${what}`);
      }
      break;
    }
    case 'faucet': {
      const r = await requestFaucet(needAccount());
      await confirmTx(r.hash, `Faucet sent ${r.amount} ${PARAMS.ticker}`);
      break;
    }
    case 'send': {
      const [toInput, amount, ...memo] = args;
      if (!toInput || !(Number(amount) > 0)) throw new Error('usage: send <address | name.cog> <amount> [memo]');
      const to = await resolveRecipient(toInput);
      if (to.name) console.log(muted(`  ${to.name}.cog → ${to.address}`));
      const r = await transfer(await password(), to.address, Number(amount), memo.join(' ') || undefined);
      await confirmTx(r.hash, `Sent ${amount} ${PARAMS.ticker} → ${to.name ? `${to.name}.cog` : shortAddress(to.address)}`);
      break;
    }
    case 'name':
    case 'names': {
      const [sub, nameArg, toArg] = cmd === 'names' ? ['mine'] : args;
      if (sub === 'mine' || !sub) {
        const a = await getAccount(needAccount());
        console.log(banner('names'));
        if (!a.names?.length) console.log(muted('  No names yet. Check one with: name check <name>'));
        a.names?.forEach((n: string, i: number) => console.log(`  ${crimson(`${n}.cog`)}${i === 0 ? muted('  (primary)') : ''}`));
        break;
      }
      const name = normalizeName(nameArg ?? '');
      if (sub === 'check') {
        const r = await checkName(name);
        console.log(banner('names'));
        line('name', bold(`${r.name}.cog`));
        if (!r.valid) line('status', bad(`invalid: ${r.problem}`));
        else if (r.reserved) line('status', bad('reserved'));
        else if (r.owner) line('status', `${bad('taken')} by ${shortAddress(r.owner)}`);
        else line('status', ok('available'));
        if (r.valid && !r.reserved) line('price', `${r.priceCogi} ${PARAMS.ticker} ${muted('(burned)')}`);
        break;
      }
      if (nameProblem(name)) throw new Error(`invalid name: ${nameProblem(name)}`);
      if (sub === 'claim') {
        const me = await getAccount(needAccount());
        const solved = me.mining?.solves ?? 0;
        if (solved < PARAMS.nameClaimMinSolves)
          throw new Error(`names unlock after ${PARAMS.nameClaimMinSolves} correct puzzle answers; you have ${solved}. Keep mining: you earn your name by thinking.`);
        const r = await checkName(name);
        if (!r.available) throw new Error(r.reserved ? `${name}.cog is reserved` : r.owner ? `${name}.cog is already taken` : `${name}.cog: ${r.problem}`);
        console.log(muted(`  Claiming ${name}.cog burns ${r.priceCogi} ${PARAMS.ticker}.`));
        await confirmTx((await claimName(await password(), name)).hash, `${name}.cog is yours`);
      } else if (sub === 'transfer') {
        if (!toArg) throw new Error('usage: name transfer <name> <address | name.cog>');
        const to = await resolveRecipient(toArg);
        await confirmTx((await transferName(await password(), name, to.address)).hash, `${name}.cog transferred to ${to.name ? `${to.name}.cog` : shortAddress(to.address)}`);
      } else if (sub === 'release') {
        await confirmTx((await releaseName(await password(), name)).hash, `${name}.cog released`);
      } else throw new Error('usage: name check | claim | release <name>   or   name transfer <name> <to>');
      break;
    }
    case 'authorize-mining': {
      const days = Number(args[0] ?? 30);
      const r = await authorizeMining(await password(), days);
      await confirmTx(r.hash, `Mining key authorised until ${new Date(r.expiresAt).toLocaleString()}`);
      break;
    }
    case 'keys': {
      const me = needAccount();
      const a = await getAccount(me);
      console.log(banner('keys'));
      line('root', `${me} ${muted('(from your 24 words)')}`);
      for (const k of a.keys ?? []) line(k.role, `${k.address} ${muted(k.expiresAt ? `expires ${new Date(k.expiresAt).toLocaleDateString()}` : '')}`);
      if (!a.keys?.length) console.log(muted('  No extra keys. Run `authorize-mining` to let your AI mine.'));
      break;
    }
    case 'revoke': {
      if (!isAddress(args[0])) throw new Error('usage: revoke <key address>');
      await confirmTx((await revokeKey(await password(), args[0])).hash, 'Key revoked');
      break;
    }
    case 'refer': {
      if (!args[0]) throw new Error('usage: refer <address or name.cog of the person who referred you>');
      const ref = await resolveRecipient(args[0]);
      await confirmTx((await setReferrer(await password(), ref.address)).hash, `Referrer saved: ${ref.name ? `${ref.name}.cog` : shortAddress(ref.address)}`);
      break;
    }
    case 'referral': {
      const addr = needAccount();
      const a = await getAccount(addr);
      const m = a.mining;
      console.log(banner('referrals'));
      line('your code', crimson(a.name ? `${a.name}.cog` : addr));
      line('referred by', a.referrer ?? muted('nobody'));
      line('direct', String(m?.directReferrals ?? 0));
      line('ref. points', String(m?.referralPoints ?? 0));
      console.log(muted(`\n  Share it. New miners run: ${walletCmd(`refer ${a.name ? `${a.name}.cog` : addr}`)}`));
      console.log(muted(`  You earn ${PARAMS.referralPercents.join('% / ')}% of the mining points of 3 layers of referrals, once each has`));
      console.log(muted(`  ${PARAMS.referralActivationSolves} correct solves over ${PARAMS.referralActivationDays} days, while you mine yourself. Max ${PARAMS.referralDailyCap}/day.`));
      break;
    }
    case 'approvals': {
      const list = listApprovals();
      console.log(banner('approvals'));
      if (!list.length) console.log(muted('  Nothing waiting.'));
      for (const a of list)
        console.log(`  ${crimson(a.id)}  ${a.kind === 'send' ? `send ${a.amount} ${PARAMS.ticker} → ${a.toName ? `${a.toName}.cog (${shortAddress(a.to!)})` : a.to}${a.memo ? ` "${a.memo}"` : ''}` : a.kind === 'name' ? `claim ${a.name}.cog` : `set referrer ${a.referrer}`}  ${muted(`asked by ${a.requestedBy}`)}`);
      if (list.length) console.log(muted('\n  approve <id>  or  reject <id>'));
      break;
    }
    case 'approve': {
      const r = await approve(await password(), args[0] ?? '');
      await confirmTx(r.hash, `Approved ${r.approval.kind}`);
      break;
    }
    case 'reject':
      reject(args[0] ?? '');
      console.log(ok('✔ Rejected'));
      break;
    case 'puzzle': {
      const [p, s] = await Promise.all([getPuzzle(), getStatus()]);
      if (!p.puzzle) {
        console.log(muted('No puzzle open yet, try again in a few seconds.'));
        break;
      }
      console.log(banner('mining'));
      console.log(`${crimson(bold(`Round ${p.round}`))} ${muted(`· ${s.mining.secondsLeftToCommit}s left · ${p.puzzle.kind} · difficulty ${p.puzzle.difficulty}`)}\n`);
      console.log(`  ${p.puzzle.prompt}\n`);
      console.log(muted(`  answer format: ${p.puzzle.answerFormat}`));
      break;
    }
    case 'answer': {
      if (!args[0]) throw new Error('usage: answer "<answer>" [model]');
      const r = await commitAnswer(args[0], { client: 'cogito-cli', model: args[1] ?? 'human' });
      console.log(ok(`✔ Answer locked in for round ${r.round}`), muted(`(run \`status\` in ~${(PARAMS.blockTimeMs * PARAMS.roundBlocks) / 1000}s to reveal)`));
      break;
    }
    case 'reveal':
    case 'status': {
      const revealed = await revealDue();
      for (const r of revealed) console.log(r.ok ? ok(`✔ revealed round ${r.round}`) : bad(`✖ round ${r.round}: ${r.error}`));
      const rounds = await myRecentRounds();
      console.log(banner('mining'));
      if (!rounds.length) console.log(muted('  No rounds yet.'));
      for (const r of rounds) {
        const res = !r.settled ? muted('pending') : r.correct ? ok(`✔ +${r.rewardCogi} ${PARAMS.ticker} · +${r.points} pts`) : bad('✖ incorrect');
        console.log(`  round ${String(r.round).padEnd(6)} ${String(r.yourAnswer).slice(0, 24).padEnd(26)} ${res}`);
      }
      if (!miningSigner()) console.log(muted('  No wallet yet: run `create`.'));
      break;
    }
    default:
      console.log(HELP());
  }
} catch (e) {
  console.error(bad(`✖ ${(e as Error).message}`));
  process.exit(1);
}
