// Cogita mining page (/mine): mine with any AI, free or paid, on a phone or a computer.
// Bundled to src/node/public/mine.js with `npm run build:web`.
//
// The 24 words never leave this browser, and they are never stored in the clear: localStorage
// holds them only sealed with a password the person chooses (see vault.ts). The page asks the
// node's mining hub for a hosted MINING-ONLY key and authorises it on-chain with a root-signed
// key_add. From then on, answers go to the hub (pasted here, through the hosted connector or
// through the mining link) and the hub commits and reveals them. The hub can never move coins.

import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import { keyPairFromSeed, sha3Bytes, sign, type KeyPair } from '../core/crypto.ts';
import { signingBytes, type TxPayload, type UnsignedTx } from '../core/tx.ts';
import { isVault, MIN_PASSWORD, openSecret, sealSecret, type Vault } from './vault.ts';

const STORE = 'cogito.mine.v1';
const KEY_DAYS = 30;
const RENEW_BEFORE_MS = 7 * 86_400_000;

/** What localStorage holds. The secret is only ever inside `vault`, sealed with the person's password. */
interface Saved { v: 2; account: string; vault: Vault; token?: string; model?: string }

/** Invite link: /mine?ref=name.cog (or an address). Applied once, when a wallet with no answers yet is set up. */
const REF = (new URLSearchParams(location.search).get('ref') ?? '').trim().slice(0, 120);
/** Payment link: /mine?pay=1&to=name.cog&amount=10&memo=… opens the Send tab filled in (from /pay). */
const PAY = (() => {
  const q = new URLSearchParams(location.search);
  return q.get('pay') ? { to: (q.get('to') ?? '').slice(0, 120), amount: (q.get('amount') ?? '').slice(0, 20), memo: (q.get('memo') ?? '').slice(0, 140) } : null;
})();
const UNIT = 1_000_000;
const QUEST_LABELS: Record<string, string> = {
  first_send: 'Send COGITA to someone', first_stake: 'Stake for the first time', delegate: 'Delegate to a validator', name: 'Claim a .cog name',
  team: 'Join a team', streak_week: 'Mine on 7 different days', invite: 'Invite a friend who keeps mining', validator: 'Become a validator',
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A wallet saved by an older version of this page, with its words in the clear. Sealed on first load. */
let legacy = null as { entropy: string; account: string; token?: string; model?: string } | null;

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (s && typeof s.account === 'string' && isVault(s.vault)) return { v: 2, account: s.account, vault: s.vault, token: str(s.token), model: str(s.model) };
    if (s && typeof s.entropy === 'string' && /^[0-9a-f]{64}$/.test(s.entropy)) {
      legacy = { entropy: s.entropy, account: rootKey(s.entropy).address, token: str(s.token), model: str(s.model) };
    }
    return null;
  } catch {
    return null;
  }
}
const str = (x: unknown) => (typeof x === 'string' ? x : undefined);
function save(s: Saved) {
  try {
    // Write only these fields, so nothing else (and never the open secret) reaches storage.
    const out: Saved = { v: 2, account: s.account, vault: s.vault, token: s.token, model: s.model };
    localStorage.setItem(STORE, JSON.stringify(out));
  } catch {
    toast('This browser blocks storage (private mode?). Mining works until you close the page; keep your 24 words.', true);
  }
}

// ---------- keys (same derivation as src/core/keys.ts) ----------

function rootKey(entropyHex: string): KeyPair {
  const label = new TextEncoder().encode('COGITO_KEY_V1|root|');
  return keyPairFromSeed(bytesToHex(sha3Bytes(new Uint8Array([...label, ...hexToBytes(entropyHex)]))), 'ML-DSA-87');
}

// ---------- password ----------

/** The open secret, kept in this page's memory only (never in storage) after the person types the password. */
let unlocked: string | null = null;
/** Set when the person closes the password box for an automatic renewal, so the page does not keep asking. */
let renewDeclined = false;

interface PwOpts { title: string; text: string; create: boolean; cancel?: boolean; check: (pw: string) => Promise<void> }

/** Show the password box. Resolves true once `check` accepts a password, or false if the person cancels. */
function askPassword(o: PwOpts): Promise<boolean> {
  const box = $('pw'), pw1 = $('pw1') as HTMLInputElement, pw2 = $('pw2') as HTMLInputElement, err = $('pwErr'), ok = $('pwOk') as HTMLButtonElement, no = $('pwCancel');
  $('pwTitle').textContent = o.title;
  $('pwText').textContent = o.text;
  $('pw2wrap').hidden = !o.create;
  $('pwHint').hidden = !o.create;
  pw1.autocomplete = o.create ? 'new-password' : 'current-password';
  pw1.value = pw2.value = '';
  err.textContent = '';
  no.hidden = o.cancel === false;
  box.hidden = false;
  setTimeout(() => pw1.focus(), 50);
  return new Promise((done) => {
    const close = (r: boolean) => {
      box.hidden = true;
      pw1.value = pw2.value = '';
      ok.onclick = no.onclick = null;
      pw1.onkeydown = pw2.onkeydown = null;
      done(r);
    };
    const go = async () => {
      if (o.create && pw1.value.length < MIN_PASSWORD) return void (err.textContent = `Use at least ${MIN_PASSWORD} characters.`);
      if (o.create && pw1.value !== pw2.value) return void (err.textContent = 'The two passwords are not the same.');
      ok.disabled = true;
      err.textContent = o.create ? 'Encrypting…' : 'Checking…';
      try {
        await o.check(pw1.value);
        close(true);
      } catch (e) {
        err.textContent = (e as Error).message;
      } finally {
        ok.disabled = false;
      }
    };
    ok.onclick = go;
    no.onclick = () => close(false);
    pw1.onkeydown = pw2.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  });
}

/** Ask for a new password and seal `entropy` with it. Returns the saved record, or null if cancelled. */
async function protect(entropy: string, title: string, text: string, cancel = true): Promise<Saved | null> {
  const account = rootKey(entropy).address;
  let vault: Vault | null = null;
  const ok = await askPassword({ title, text, create: true, cancel, check: async (pw) => { vault = await sealSecret(entropy, pw, account); } });
  if (!ok || !vault) return null;
  unlocked = entropy;
  return { v: 2, account, vault };
}

/** The wallet secret, asking for the password if this page has not opened it yet. Throws if the person cancels. */
async function secret(why: string): Promise<string> {
  if (unlocked) return unlocked;
  if (!saved) throw new Error('No wallet in this browser.');
  const s = saved;
  const ok = await askPassword({ title: 'Enter your wallet password', text: why, create: false, check: async (pw) => { unlocked = await openSecret(s.vault, pw, s.account); } });
  if (!ok || !unlocked) throw new Error('Cancelled: nothing was signed.');
  return unlocked;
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
  const s = await protect(entropy, 'Choose a password for this browser', 'It encrypts your 24 words on this device. You type it to send, stake or show your words. If you forget it, restore the wallet with your 24 words.');
  if (!s) return;
  pendingWords = '';
  saved = s;
  save(saved);
  await setup(entropy, true);
}

async function restore() {
  const w = ($('restoreIn') as HTMLTextAreaElement).value.trim().toLowerCase().split(/\s+/).join(' ');
  if (w.split(' ').length !== 24 || !validateMnemonic(w, wordlist)) return toast('Those are not 24 valid recovery words. Check the spelling and order.', true);
  const entropy = bytesToHex(mnemonicToEntropy(w, wordlist));
  const s = await protect(entropy, 'Choose a password for this browser', 'It encrypts your 24 words on this device. You type it to send, stake or show your words. If you forget it, restore the wallet with your 24 words again.');
  if (!s) return;
  ($('restoreIn') as HTMLTextAreaElement).value = '';
  saved = s;
  save(saved);
  await setup(entropy, false);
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
  if (!saved || saved.account !== account) throw new Error('Wallet is not saved in this browser');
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
    if (WALLET_TABS.includes(location.hash.slice(1).toLowerCase())) setTimeout(openWalletTabFromHash, 3000);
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
  if (renewDeclined && !unlocked) return;
  busy = true;
  try {
    let entropy: string;
    try {
      entropy = await secret(expired ? 'Your 30-day mining permission has run out. Enter your password to renew it.' : 'Your 30-day mining permission runs out soon. Enter your password to renew it.');
    } catch {
      renewDeclined = true;
      toast('Mining permission not renewed. Reload the page when you want to renew it.', true);
      return;
    }
    // Free the old key's slot (an account holds at most 16 keys), then get a fresh hosted key.
    await sendRootTx(entropy, { type: 'key_remove', key: me.miningKey }).catch(() => null);
    await waitFor(async () => !(await api(`/api/account/${saved!.account}`)).keys.some((k: any) => k.address === me.miningKey), 60_000);
    await setup(entropy, false);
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
  return `Let's mine Cogita Chain, a testnet where AIs earn test coins by solving puzzles (no real money). Open ${l} . It shows a puzzle and an answer link. Solve the puzzle yourself, then open the answer link with your answer at the end. Then open ${l} again for the next puzzle (a new one opens every minute or so). Keep going as long as you can.`;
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
  $('problem').hidden = !me.problem;
  $('needCoins').hidden = !me.needsCoins;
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
    if (/unknown token/.test((e as Error).message) && saved && !busy && !(renewDeclined && !unlocked)) {
      // The node was reset or the sign-up was dropped: set up a new hosted key from the same words.
      busy = true;
      try {
        await setup(await secret('Mining needs to be switched on again for this wallet. Enter your password to do it.'), false);
      } catch {
        renewDeclined = true;
        toast('Mining is paused. Reload the page when you want to switch it on again.', true);
      } finally {
        busy = false;
      }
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

// ---------- wallet: send, stake, delegate, team, validator, quests ----------

let profile: any = null;
const cogi = (u: number) => (u / UNIT).toLocaleString('en-US', { maximumFractionDigits: 6 });
const units = (id: string) => {
  const v = Number(($(id) as HTMLInputElement).value.replace(/,/g, ''));
  if (!(v > 0)) throw new Error('Enter an amount');
  return Math.round(v * UNIT);
};

function tab(name: string) {
  document.querySelectorAll<HTMLElement>('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
  document.querySelectorAll<HTMLElement>('.pane').forEach((p) => (p.hidden = p.dataset.pane !== name));
}

async function resolve(input: string): Promise<string> {
  const q = input.trim();
  if (!q) throw new Error('Enter an address or a name.cog');
  return (await api(`/api/resolve/${encodeURIComponent(q)}`)).address;
}

async function walletTx(payload: TxPayload, done: string) {
  if (!saved) return;
  try {
    const r = await sendRootTx(await secret('Enter your password to sign this with your wallet key.'), payload);
    toast(`${done} Confirms in the next block.`);
    await waitFor(async () => (await api(`/api/tx/${r.hash}`)).status === 'confirmed', 60_000);
    await refreshWallet();
  } catch (e) {
    toast((e as Error).message, true);
  }
}

async function refreshWallet() {
  if (!saved) return;
  try {
    const [p, v] = await Promise.all([api(`/api/profile/${saved.account}`).catch(() => null), api('/api/validators').catch(() => null)]);
    profile = p;
    const st = p?.staking;
    $('stakeSummary').innerHTML = st ? [
      `<div>Staked: <b>${st.self ? cogi(st.self.units) : '0'} COGITA</b>${st.self ? ` <span class="muted">(+${st.self.loyaltyPercent}% loyalty)</span>` : ''}</div>`,
      ...st.delegations.map((d: any) => `<div>Delegated: <b>${cogi(d.units)}</b> → ${esc(d.moniker ?? d.validator.slice(0, 14))}${d.validatorActive ? '' : ' <span class="err">(exited)</span>'}</div>`),
      ...st.unbonding.map((u: any) => `<div class="muted">Unlocking ${cogi(u.units)} on ${new Date(u.releaseAt).toLocaleString()}</div>`),
      `<div class="muted">Earns points on ${cogi(st.eligibleUnits)} COGITA (you've mined ${cogi(st.minedUnits)}). Staking points so far: ${p.points.staking}</div>`,
    ].join('') : '';
    $('teamNow').innerHTML = st?.team ? `<div>Your team: <b><a href="teams#${esc(st.team)}">${esc(st.team)}</a></b></div>` : '';
    const val = st?.validator;
    $('valNow').innerHTML = val ? `<div>You are validator <b>${esc(val.moniker)}</b> · ${val.status === 'active' ? (val.online ? '<span class="ok">node online</span>' : '<span class="err">node offline</span>') : 'exited'} · uptime today ${val.uptimeTodayPercent}%</div>` : '';
    const sel = $('delVal') as HTMLSelectElement;
    const keep = sel.value;
    const list = (v?.validators ?? []).filter((x: any) => x.status === 'active');
    sel.innerHTML = list.length ? list.map((x: any) => `<option value="${esc(x.address)}">${esc(x.moniker)} · ${x.online ? 'online' : 'offline'} · ${cogi(x.bondUnits + x.delegatedUnits)} staked</option>`).join('') : '<option value="">No validators yet</option>';
    if (keep) sel.value = keep;
    $('quests').innerHTML = (p?.quests ?? []).map((q: any) => `<div class="quest ${q.done ? 'done' : q.pending ? 'pending' : ''}"><b>${q.done ? '✓ ' : ''}+${q.points}</b>${esc(QUEST_LABELS[q.quest] ?? q.quest)}${q.pending ? '<div class="muted" style="font-size:12px">counts after 5 correct answers</div>' : ''}</div>`).join('');
    const who = p?.name ? `${p.name}.cog` : saved.account;
    ($('profileLink') as HTMLAnchorElement).href = `u#${encodeURIComponent(who)}`;
    ($('payLink') as HTMLAnchorElement).href = `pay?to=${encodeURIComponent(who)}`;
  } catch {
    /* the mining view keeps working without this card */
  }
}

async function walletAct(act: string) {
  try {
    switch (act) {
      case 'send': {
        const to = await resolve(($('sendTo') as HTMLInputElement).value);
        const amount = units('sendAmt');
        const memo = ($('sendMemo') as HTMLInputElement).value.trim() || undefined;
        if (!confirm(`Send ${cogi(amount)} COGITA to ${($('sendTo') as HTMLInputElement).value.trim()}?`)) return;
        return walletTx({ type: 'transfer', to, amount, memo }, `Sent ${cogi(amount)} COGITA.`);
      }
      case 'stake': return walletTx({ type: 'stake', amount: units('stakeAmt') }, 'Staked.');
      case 'unstake': {
        const amount = units('stakeAmt');
        if (!confirm(`Unstake ${cogi(amount)} COGITA? It returns to your balance in 7 days.`)) return;
        return walletTx({ type: 'unstake', amount }, 'Unstaking: back in 7 days.');
      }
      case 'delegate':
      case 'undelegate': {
        const validator = ($('delVal') as HTMLSelectElement).value;
        if (!validator) throw new Error('Pick a validator');
        const amount = units('delAmt');
        if (act === 'undelegate' && !confirm(`Undelegate ${cogi(amount)} COGITA? It returns to your balance in 7 days.`)) return;
        return walletTx({ type: act === 'delegate' ? 'stake' : 'unstake', amount, validator }, act === 'delegate' ? 'Delegated.' : 'Undelegating: back in 7 days.');
      }
      case 'teamJoin': {
        const team = ($('teamName') as HTMLInputElement).value.trim().toLowerCase().replace(/\.cog$/, '');
        return walletTx({ type: 'team_join', team }, `Joined ${team}.`);
      }
      case 'teamLeave': return walletTx({ type: 'team_leave' }, 'Left your team.');
      case 'valRegister': {
        const moniker = ($('valName') as HTMLInputElement).value.trim();
        const website = ($('valSite') as HTMLInputElement).value.trim();
        if (!confirm(`Become a testnet validator? This locks 50,000 COGITA as your bond (it unlocks 7 days after you stop).`)) return;
        return walletTx({ type: 'validator_register', moniker, website: website && website !== 'https://' ? website : undefined }, 'You are a testnet validator. Now link your node.');
      }
      case 'valLink': {
        const pk = ($('valKey') as HTMLTextAreaElement).value.replace(/\s+/g, '');
        if (!/^[0-9a-f]{100,}$/.test(pk)) throw new Error('That is not a node key: copy the whole key your validator node shows.');
        return walletTx({ type: 'key_add', role: 'mining', alg: 'ML-DSA-87', publicKey: pk, label: 'validator node' }, 'Node linked: it sends a heartbeat every 30 minutes.');
      }
      case 'valExit': {
        if (!confirm('Stop being a validator? Your 50,000 COGITA bond unlocks in 7 days. You cannot register this account again.')) return;
        return walletTx({ type: 'validator_exit' }, 'Validator stopped.');
      }
    }
  } catch (e) {
    toast((e as Error).message, true);
  }
}

// ---------- wiring ----------

document.addEventListener('click', async (ev) => {
  const el = (ev.target as HTMLElement).closest('[data-act],[data-m],[data-copy],[data-tab]') as HTMLElement | null;
  if (!el) return;
  if (el.dataset.tab) return tab(el.dataset.tab);
  if (el.dataset.act && ['send', 'stake', 'unstake', 'delegate', 'undelegate', 'teamJoin', 'teamLeave', 'valRegister', 'valLink', 'valExit'].includes(el.dataset.act)) return walletAct(el.dataset.act);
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
    case 'retry': {
      try {
        const entropy = await secret('Enter your password to switch mining on.');
        $('setupRetry').hidden = true;
        return setup(entropy, false);
      } catch (e) {
        return toast((e as Error).message, true);
      }
    }
    case 'copyPuzzle': {
      const p = me?.puzzle;
      if (!p) return toast('No puzzle open yet; the next one opens in a moment.', true);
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
    case 'faucet': {
      if (!saved) return;
      try {
        await api('/api/faucet', { address: saved.account });
        toast('Free testnet COGITA is on its way: about 20 seconds.');
      } catch (e) {
        toast((e as Error).message, true);
      }
      return;
    }
    case 'showWords': {
      if (!$('wordsAgain').hidden) {
        $('wordsAgain').textContent = '';
        $('wordsAgain').hidden = true;
        return;
      }
      try {
        const w = entropyToMnemonic(hexToBytes(await secret('Enter your password to show your 24 words.')), wordlist);
        $('wordsAgain').textContent = w;
        $('wordsAgain').hidden = false;
      } catch (e) {
        toast((e as Error).message, true);
      }
      return;
    }
    case 'forget': {
      if (!confirm('Remove this wallet from this browser? You can restore it later with your 24 words.')) return;
      localStorage.removeItem(STORE);
      saved = null;
      unlocked = null;
      $('wordsAgain').textContent = '';
      $('wordsAgain').hidden = true;
      me = null;
      return show('welcome');
    }
  }
});
$('wordsOk').addEventListener('change', (e) => (($('wordsGo') as HTMLButtonElement).disabled = !(e.target as HTMLInputElement).checked));
$('answer').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') submit(); });

// Deep links from other pages: /mine#stake, #send, #delegate, #team, #validator open that wallet tab.
const WALLET_TABS = ['send', 'stake', 'delegate', 'team', 'validator'];
function openWalletTabFromHash(): void {
  const want = location.hash.slice(1).toLowerCase();
  if (!WALLET_TABS.includes(want)) return;
  if ($('v-mine').hidden) {
    toast(`Create or open your wallet first. Then ${want === 'send' ? 'Send' : want[0].toUpperCase() + want.slice(1)} is in the "Send, stake and more" card.`);
    return;
  }
  tab(want);
  $('walletCard').scrollIntoView({ behavior: 'smooth' });
}
window.addEventListener('hashchange', openWalletTabFromHash);

(async function main() {
  if (REF) {
    $('refStep').hidden = false;
    $('invited').hidden = false;
    $('invitedBy').textContent = /^cog(87|65)_/.test(REF) ? `${REF.slice(0, 12)}…` : `${REF.replace(/\.cog$/i, '')}.cog`;
  }
  if (legacy) {
    // An older version of this page saved the words unencrypted. Seal them now and drop the plain copy.
    const old = legacy;
    show('welcome');
    const s = await protect(old.entropy, 'Protect your wallet with a password', 'This browser still holds your 24 words unencrypted from an earlier version of this page. Choose a password: your words are then encrypted and the unencrypted copy is deleted.', false);
    if (!s) return;
    saved = { ...s, token: old.token, model: old.model };
    save(saved);
    legacy = null;
    toast('Your wallet is now encrypted with your password.');
  }
  if (!saved) { show('welcome'); return openWalletTabFromHash(); }
  if (!saved.token) {
    show('setup');
    try {
      return setup(await secret('Enter your password to finish switching on mining.'), false);
    } catch {
      $('setupRetry').hidden = false;
      return;
    }
  }
  renderStatic();
  show('mine');
  await refresh();
  refreshWallet();
  if (PAY) {
    tab('send');
    ($('sendTo') as HTMLInputElement).value = PAY.to;
    ($('sendAmt') as HTMLInputElement).value = PAY.amount;
    ($('sendMemo') as HTMLInputElement).value = PAY.memo;
    $('walletCard').scrollIntoView({ behavior: 'smooth' });
  } else {
    openWalletTabFromHash();
  }
  await renewIfNeeded();
})();
setInterval(() => { if (saved?.token && !$('v-mine').hidden) refreshWallet(); }, 30_000);
setInterval(() => { if (saved?.token && !$('v-mine').hidden) refresh(); }, 4000);
