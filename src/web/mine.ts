// Cogito mining page (/mine): mine with any AI, free or paid, on a phone or a computer.
// Bundled to src/node/public/mine.js with `npm run build:web`.
//
// The 24 words and the root key live only in this browser (localStorage). The page asks the
// node's mining hub for a hosted MINING-ONLY key and authorises it on-chain with a root-signed
// key_add. From then on, answers go to the hub (pasted here, through the hosted connector or
// through the mining link) and the hub commits and reveals them. The hub can never move coins.

import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import { keyPairFromSeed, sha3Bytes, sign, type KeyPair } from '../core/crypto.ts';
import { signingBytes, type TxPayload, type UnsignedTx } from '../core/tx.ts';

const STORE = 'cogito.mine.v1';
const KEY_DAYS = 30;
const RENEW_BEFORE_MS = 7 * 86_400_000;

interface Saved { entropy: string; account: string; token?: string; model?: string }

/** Invite link: /mine?ref=name.cog (or an address). Applied once, when a wallet with no answers yet is set up. */
const REF = (new URLSearchParams(location.search).get('ref') ?? '').trim().slice(0, 120);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    return s && typeof s.entropy === 'string' ? s : null;
  } catch {
    return null;
  }
}
function save(s: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    toast('This browser blocks storage (private mode?). Mining works until you close the page; keep your 24 words.', true);
  }
}

// ---------- keys (same derivation as src/core/keys.ts) ----------

function rootKey(entropyHex: string): KeyPair {
  const label = new TextEncoder().encode('COGITO_KEY_V1|root|');
  return keyPairFromSeed(bytesToHex(sha3Bytes(new Uint8Array([...label, ...hexToBytes(entropyHex)]))), 'ML-DSA-87');
}

// ---------- node API ----------

async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error(j.error ?? `node returned ${res.status}`);
  return j as T;
}

async function sendRootTx(entropy: string, payload: TxPayload) {
  const key = rootKey(entropy);
  const [acct, status] = await Promise.all([api(`/api/account/${key.address}`), api('/api/status')]);
  const unsigned: UnsignedTx = {
    chainId: status.chainId, genesis: status.genesisHash, from: key.address, alg: key.alg,
    publicKey: acct.rootKeyKnown ? undefined : key.publicKey,
    nonce: acct.nextNonce, timestamp: Date.now(), payload,
  };
  const tx = { ...unsigned, signature: sign(key.alg, key.secretKey, signingBytes(unsigned)) };
  return api<{ hash: string }>('/api/tx', tx);
}

async function waitFor(check: () => Promise<boolean>, ms = 90_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await check().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

// ---------- state ----------

let saved = load();
let me: any = null; // /api/hub/me
let copiedRound: number | null = null;
let busy = false;

const MODELS = ['ChatGPT', 'Gemini', 'Claude', 'Copilot', 'Grok', 'DeepSeek', 'Meta AI', 'Other'];

function toast(msg: string, bad = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = bad ? 'show bad' : 'show';
  clearTimeout((t as any)._h);
  (t as any)._h = setTimeout(() => (t.className = ''), 4200);
}

async function copy(text: string, what = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(`${what}. Now paste it into your AI.`);
}

function show(view: 'welcome' | 'words' | 'restore' | 'setup' | 'mine') {
  for (const v of ['welcome', 'words', 'restore', 'setup', 'mine']) $(`v-${v}`).hidden = v !== view;
  window.scrollTo(0, 0);
}

// ---------- onboarding ----------

let pendingWords = '';

function startNew() {
  pendingWords = entropyToMnemonic(randomBytes(32), wordlist);
  $('words').innerHTML = pendingWords.split(' ').map((w, i) => `<li><span>${i + 1}</span>${esc(w)}</li>`).join('');
  ($('wordsOk') as HTMLInputElement).checked = false;
  ($('wordsGo') as HTMLButtonElement).disabled = true;
  show('words');
}

async function finishNew() {
  const entropy = bytesToHex(mnemonicToEntropy(pendingWords, wordlist));
  pendingWords = '';
  await setup(entropy, true);
}

async function restore() {
  const w = ($('restoreIn') as HTMLTextAreaElement).value.trim().toLowerCase().split(/\s+/).join(' ');
  if (w.split(' ').length !== 24 || !validateMnemonic(w, wordlist)) return toast('Those are not 24 valid recovery words. Check the spelling and order.', true);
  await setup(bytesToHex(mnemonicToEntropy(w, wordlist)), false);
}

function step(i: number, state: 'run' | 'done' | 'err', msg?: string) {
  const li = $('setupSteps').children[i] as HTMLElement;
  li.className = state;
  if (msg) li.querySelector('small')!.textContent = msg;
}

/** Create the hosted mining key and authorise it with the root key. Also used to renew. */
async function setup(entropy: string, isNew: boolean) {
  show('setup');
  const account = rootKey(entropy).address;
  saved = { ...(saved?.entropy === entropy ? saved : {}), entropy, account } as Saved;
  save(saved);
  try {
    step(0, 'run');
    const j = await api('/api/hub/join', { account });
    saved.token = j.token;
    save(saved);
    step(0, 'done');
    step(1, 'run');
    await sendRootTx(entropy, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + KEY_DAYS * 86_400_000, label: 'Hosted mining (any AI)' });
    const ok = await waitFor(async () => (await api(`/api/hub/me?token=${saved!.token}`)).miningEnabled);
    if (!ok) throw new Error('the network did not confirm in time; reload the page to try again');
    step(1, 'done');
    step(2, 'run');
    if (isNew) await api('/api/faucet', { address: account }).catch(() => null);
    step(2, 'done');
    if (REF) {
      step(3, 'run');
      try {
        step(3, 'done', await linkReferrer(entropy, account));
      } catch (e) {
        // Never block mining over an invite: say what happened and carry on.
        step(3, 'err', `Not linked: ${(e as Error).message}. You can still mine.`);
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
    renderStatic();
    await refresh();
    show('mine');
    toast('Mining is on. Copy the puzzle into any AI to start.');
  } catch (e) {
    const i = [...$('setupSteps').children].findIndex((li) => li.className === 'run');
    step(Math.max(0, i), 'err', (e as Error).message);
    $('setupRetry').hidden = false;
  }
}

/** Sets the inviter from ?ref= as this account's referrer (allowed only before the first correct answer). */
async function linkReferrer(entropy: string, account: string): Promise<string> {
  const who = await api(`/api/resolve/${encodeURIComponent(REF)}`).catch(() => {
    throw new Error(`no account found for "${REF}"`);
  });
  const label = who.name ? `${String(who.name).replace(/\.cog$/, '')}.cog` : `${who.address.slice(0, 12)}…`;
  if (who.address === account) throw new Error("that's your own invite link");
  const me = await api(`/api/account/${account}`);
  if (me.referrer) return me.referrer === who.address ? `Already linked to ${label}.` : 'This wallet already has a referrer.';
  if ((me.mining?.solves ?? 0) > 0) throw new Error('a referrer can only be set before your first correct answer');
  await sendRootTx(entropy, { type: 'set_referrer', referrer: who.address });
  return `Linked to ${label}. They earn a share from a separate pool; you keep all your points.`;
}

/** Renew a week before the 30-day mining permission runs out (or after it has). */
async function renewIfNeeded() {
  if (!saved?.token || !me || busy) return;
  const exp = me.miningKeyExpiresAt as number | null;
  const expired = !me.miningEnabled && /expired/.test(me.problem ?? '');
  const soon = me.miningEnabled && exp !== null && exp - Date.now() < RENEW_BEFORE_MS;
  if (!expired && !soon) return;
  busy = true;
  try {
    // Free the old key's slot (an account holds at most 16 keys), then get a fresh hosted key.
    await sendRootTx(saved.entropy, { type: 'key_remove', key: me.miningKey }).catch(() => null);
    await waitFor(async () => !(await api(`/api/account/${saved!.account}`)).keys.some((k: any) => k.address === me.miningKey), 60_000);
    await setup(saved.entropy, false);
  } finally {
    busy = false;
  }
}

// ---------- mining view ----------

function promptFor(p: any) {
  return `Cogita Chain mining puzzle (round ${p.round}). Solve it by thinking it through. Reply with ONLY the final answer, in this format: ${p.answerFormat}. No explanation.\n\nPuzzle: ${p.puzzle}`;
}

function links() {
  const o = location.origin;
  return {
    connector: `${o}/mcp/hub/${saved!.token}`,
    miningLink: `${o}/m/${saved!.token}`,
    scan: `${o}/scan#/address/${saved!.account}`,
    points: `${o}/points#${saved!.account}`,
    invite: `${o}/mine?ref=${me?.name ?? saved!.account}`,
  };
}

const STARTER = 'Start mining Cogita Chain. Get the puzzle, solve it yourself, submit your answer with your model name, then get the next puzzle and keep going until I say stop.';

function browsePrompt() {
  const l = links().miningLink;
  return `Let's mine Cogita Chain, a testnet where AIs earn test coins by solving puzzles (no real money). Open ${l} . It shows a puzzle and an answer link. Solve the puzzle yourself, then open the answer link with your answer at the end. Then open ${l} again for the next puzzle (a new one every 40 seconds). Keep going as long as you can.`;
}

function renderStatic() {
  const l = links();
  $('connUrl').textContent = l.connector;
  $('starter').textContent = STARTER;
  $('browse').textContent = browsePrompt();
  ($('scanLink') as HTMLAnchorElement).href = l.scan;
  ($('ptsLink') as HTMLAnchorElement).href = l.points;
  $('inviteUrl').textContent = l.invite;
  $('acct').textContent = `${saved!.account.slice(0, 14)}…${saved!.account.slice(-9)}`;
  const model = saved!.model ?? '';
  $('models').innerHTML = MODELS.map((m) => `<button class="chip${m === model ? ' on' : ''}" data-m="${esc(m)}">${esc(m)}</button>`).join('');
}

function renderPuzzle() {
  const p = me?.puzzle;
  if (!p) {
    $('pz').textContent = 'Waiting for the next puzzle…';
    $('round').textContent = '…';
    return;
  }
  const changed = $('pz').dataset.round !== String(p.round);
  if (changed) {
    $('pz').dataset.round = String(p.round);
    $('pz').textContent = p.puzzle;
    $('fmt').textContent = p.answerFormat;
    $('round').textContent = String(p.round);
    if (copiedRound !== null && copiedRound !== p.round && ($('answer') as HTMLInputElement).value === '') copiedRound = null;
  }
  tickClock();
}

let deadline = 0;
function tickClock() {
  const p = me?.puzzle;
  if (!p) return;
  if ($('pz').dataset.deadlineRound !== String(p.round) || Math.abs(Date.now() + p.secondsLeftToAnswer * 1000 - deadline) > 3000) {
    deadline = Date.now() + p.secondsLeftToAnswer * 1000;
    $('pz').dataset.deadlineRound = String(p.round);
  }
}
setInterval(() => {
  const p = me?.puzzle;
  if (!p) return;
  const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
  $('left').textContent = left > 0 ? `${left}s left` : 'closing…';
  ($('barFill') as HTMLElement).style.width = `${Math.min(100, (left / p.roundSeconds) * 100)}%`;
  $('left').className = left < 12 ? 'pill hot' : 'pill';
}, 500);

function renderStatus() {
  if (!me) return;
  $('bal').textContent = me.balance;
  $('pts').textContent = String(me.points);
  $('streak').textContent = String(me.streak);
  $('genesis').hidden = !me.genesisMiner;
  if (saved) $('inviteUrl').textContent = links().invite;
  $('problem').hidden = me.miningEnabled;
  $('problem').textContent = me.problem ?? '';
  const rows = (me.recentRounds ?? []).map((r: any) => `<tr><td class="mono">${r.round}</td><td>${esc(r.yourAnswer)}</td><td class="${r.status === 'correct' ? 'ok' : r.status === 'wrong' ? 'err' : 'muted'}">${esc(r.status)}${r.status === 'wrong' && r.correctAnswer ? ` <span class="muted">(was ${esc(r.correctAnswer)})</span>` : ''}</td><td class="num">${r.rewardCogi ? `+${r.rewardCogi}` : ''}</td><td class="num">${r.points ? `+${r.points}` : ''}</td></tr>`).join('');
  $('rounds').innerHTML = rows || '<tr><td colspan="5" class="muted">No answers yet. Copy the puzzle into your AI to start.</td></tr>';
}

async function refresh() {
  if (!saved?.token) return;
  try {
    me = await api(`/api/hub/me?token=${saved.token}`);
    renderPuzzle();
    renderStatus();
  } catch (e) {
    if (/unknown token/.test((e as Error).message) && saved && !busy) {
      // The node was reset or the sign-up was dropped: set up a new hosted key from the same words.
      busy = true;
      await setup(saved.entropy, false);
      busy = false;
    }
  }
}

async function submit() {
  const input = $('answer') as HTMLInputElement;
  const answer = input.value.trim();
  if (!answer) return toast('Paste the answer from your AI first.', true);
  const p = me?.puzzle;
  if (!p) return toast('No puzzle is open right now.', true);
  const round = copiedRound ?? p.round;
  ($('submit') as HTMLButtonElement).disabled = true;
  try {
    const r = await api('/api/hub/answer', { token: saved!.token, answer, round, model: saved!.model, client: 'cogito-mine-page' });
    input.value = '';
    copiedRound = null;
    toast(`Locked in for round ${r.round}. Scored in about ${r.revealIn * 2}s. Copy the next puzzle when it appears.`);
    await refresh();
  } catch (e) {
    toast((e as Error).message, true);
  } finally {
    ($('submit') as HTMLButtonElement).disabled = false;
  }
}

// ---------- wiring ----------

document.addEventListener('click', async (ev) => {
  const el = (ev.target as HTMLElement).closest('[data-act],[data-m],[data-copy]') as HTMLElement | null;
  if (!el) return;
  if (el.dataset.m !== undefined) {
    saved!.model = el.dataset.m;
    save(saved!);
    renderStatic();
    return;
  }
  if (el.dataset.copy) {
    const map: Record<string, () => string> = { conn: () => links().connector, starter: () => STARTER, browse: () => browsePrompt(), invite: () => links().invite };
    if (el.dataset.copy === 'invite') {
      try { await navigator.clipboard.writeText(map.invite()); } catch { /* shown on the page to copy by hand */ }
      return toast('Invite link copied. Send it to a friend: they open it to start mining.');
    }
    return copy(map[el.dataset.copy](), el.dataset.copy === 'conn' ? 'Connector link copied' : 'Copied');
  }
  switch (el.dataset.act) {
    case 'new': return startNew();
    case 'restore': return show('restore');
    case 'back': return show('welcome');
    case 'wordsGo': return finishNew();
    case 'restoreGo': return restore();
    case 'retry': $('setupRetry').hidden = true; return setup(saved!.entropy, false);
    case 'copyPuzzle': {
      const p = me?.puzzle;
      if (!p) return toast('No puzzle open yet; one opens every 40 seconds.', true);
      const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      if (left < 8) return toast(left ? `Only ${left}s left on this one. Wait a moment for the next puzzle.` : 'This puzzle is closing. The next one appears in a moment.', true);
      copiedRound = p.round;
      return copy(promptFor(p), `Puzzle copied (round ${p.round}, ${left}s left)`);
    }
    case 'paste': {
      try {
        ($('answer') as HTMLInputElement).value = (await navigator.clipboard.readText()).trim();
      } catch {
        toast('Your browser blocked reading the clipboard: long-press the box and choose Paste.', true);
      }
      return;
    }
    case 'submit': return submit();
    case 'showWords': {
      const w = entropyToMnemonic(hexToBytes(saved!.entropy), wordlist);
      $('wordsAgain').textContent = w;
      $('wordsAgain').hidden = !$('wordsAgain').hidden;
      return;
    }
    case 'forget': {
      if (!confirm('Remove this wallet from this browser? You can restore it later with your 24 words.')) return;
      localStorage.removeItem(STORE);
      saved = null;
      me = null;
      return show('welcome');
    }
  }
});
$('wordsOk').addEventListener('change', (e) => (($('wordsGo') as HTMLButtonElement).disabled = !(e.target as HTMLInputElement).checked));
$('answer').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') submit(); });

(async function main() {
  if (REF) {
    $('refStep').hidden = false;
    $('invited').hidden = false;
    $('invitedBy').textContent = /^cog(87|65)_/.test(REF) ? `${REF.slice(0, 12)}…` : `${REF.replace(/\.cog$/i, '')}.cog`;
  }
  if (!saved) return show('welcome');
  if (!saved.token) return setup(saved.entropy, false);
  renderStatic();
  show('mine');
  await refresh();
  await renewIfNeeded();
})();
setInterval(() => { if (saved?.token && !$('v-mine').hidden) refresh(); }, 4000);
