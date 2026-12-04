// Cogito wallet CLI, for humans and for testing.
//   npm run wallet -- create | address | balance | faucet | puzzle | answer "<answer>" [model] | reveal | status | send <to> <amount>

import { PARAMS } from '../core/params.ts';
import { commitAnswer, createWallet, getAccount, getPuzzle, getStatus, loadWallet, myRecentRounds, requestFaucet, revealDue, transfer } from './client.ts';

const [cmd, ...args] = process.argv.slice(2);
const need = () => {
  const k = loadWallet();
  if (!k) throw new Error('no wallet yet: run `npm run wallet -- create`');
  return k;
};
const out = (x: unknown) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));

try {
  switch (cmd) {
    case 'create': {
      const { key, created, path } = createWallet();
      out(created ? `Created ML-DSA-87 wallet ${key.address}\nSaved to ${path} (back it up)` : `Wallet already exists: ${key.address}`);
      break;
    }
    case 'address':
      out(need().address);
      break;
    case 'balance': {
      const a = await getAccount(need().address);
      out(`${a.balance} ${PARAMS.ticker}  (points: ${a.mining?.points ?? 0})`);
      break;
    }
    case 'faucet':
      out(await requestFaucet(need().address));
      break;
    case 'puzzle': {
      const [p, s] = await Promise.all([getPuzzle(), getStatus()]);
      out(p.puzzle ? `Round ${p.round} (${s.mining.secondsLeftToCommit}s left)\n${p.puzzle.prompt}\nFormat: ${p.puzzle.answerFormat}` : 'no puzzle open yet');
      break;
    }
    case 'answer':
      if (!args[0]) throw new Error('usage: answer "<answer>" [model]');
      out(await commitAnswer(need(), args[0], { client: 'cogito-cli', model: args[1] ?? 'human' }));
      break;
    case 'reveal':
      out(await revealDue(need()));
      break;
    case 'status':
      out({ revealed: await revealDue(need()), rounds: await myRecentRounds(need()) });
      break;
    case 'send':
      if (!args[0] || !args[1]) throw new Error('usage: send <to> <amount>');
      out(await transfer(need(), args[0], Number(args[1]), args[2]));
      break;
    default:
      out('commands: create | address | balance | faucet | puzzle | answer "<answer>" [model] | reveal | status | send <to> <amount> [memo]');
  }
} catch (e) {
  console.error('Error:', (e as Error).message);
  process.exit(1);
}
