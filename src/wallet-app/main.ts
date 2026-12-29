// Cogita Wallet app: the screens. Bundled to src/node/public/wallet.js with `npm run build:web` and
// packaged unchanged as the browser extension and the Android and iOS apps (`npm run build:apps`).
//
// Safety design (docs/guide/20-wallet-app.md):
//   - The 24-word entropy, the AI key and the mining hub token are stored only encrypted with the
//     person's password (vault.ts). Unlocked secrets live in memory and are dropped on lock.
//   - The AI chat (agent.ts) and connected AI apps (hub requests) can only PROPOSE actions that
//     sign with the root key or cost money. Proposals appear on the confirmation sheet, and only a
//     real tap on its Confirm button (event.isTrusted) signs and sends.
//   - AI text is shown as plain text, never as HTML, so it can't draw a fake button.

import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import type { KeyPair } from '../core/crypto.ts';
import { DEFAULT_NODE, NodeApi, fromUnits, rootKeyFromEntropy } from './node-api.ts';
import { createVault, isBackupString, makeBackupString, openBackupString, openJson, sealJson, unlockVault, MIN_PASSWORD } from './vault.ts';
import { Approvals, TOOLS, TOOL_BY_NAME, preparePlan, type Card, type Plan, type WalletContext } from './actions.ts';
import { LlmClient, PROVIDERS, baseUrlProblem, preset, type LlmSettings } from './llm.ts';
import { Agent } from './agent.ts';
import { AutoMiner } from './miner.ts';
import { loadStored, saveStored, type Secrets, type Stored } from './store.ts';
import { qrSvg } from './qr.ts';

// ---------- where we run ----------

const IS_EXTENSION = /^(chrome|moz|safari-web)-extension:$/.test(location.protocol);
/** The Windows and Mac desktop app (Tauri): tauri://localhost on Mac, https://tauri.localhost on Windows. */
const IS_DESKTOP = location.protocol === 'tauri:' || location.hostname === 'tauri.localhost';
const IS_APP = IS_DESKTOP || location.host === 'appassets.androidplatform.net' || location.protocol === 'cogita:' || location.protocol === 'file:';
const HOSTED = !IS_EXTENSION && !IS_APP && /^https?:$/.test(location.protocol);
const KEY_DAYS = 30;
const RENEW_BEFORE_MS = 7 * 86_400_000;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const val = (id: string) => ($(id) as HTMLInputElement).value;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const short = (a: string) => (a && a.length > 30 ? `${a.slice(0, 14)}…${a.slice(-9)}` : a);

// ---------- state ----------

let stored: Stored | null = loadStored(localStorage);
interface Session { entropy: string; root: KeyPair; key: CryptoKey; secrets: Secrets }
let session: Session | null = null;
const approvals = new Approvals();
/** plan id → hub request id, for requests from connected AI apps. */
const fromHub = new Map<string, string>();
const seenHub = new Set<string>();
let agent: Agent | null = null;
let miner: AutoMiner | null = null;
let lastActive = Date.now();
let overview: any = null;

function nodeBase(): string {
  if (HOSTED) return location.origin;
  return (stored?.prefs.node || DEFAULT_NODE).replace(/\/+$/, '');
}
const api = () => new NodeApi(nodeBase());

function ctx(): WalletContext {
  return {
    api: api(),
    account: session!.root.address,
    publicBase: nodeBase(),
    hubToken: () => session?.secrets.hubToken ?? null,
    app: {
      stopMining: () => miner?.stop('Stopped from the chat.') ?? 'The automatic miner is not running.',
      miningState: () => miner?.state() ?? { running: false },
    },
  };
}

function persist() {
  if (!stored) return;
  try {
    saveStored(localStorage, stored);
  } catch {
    toast('This device blocks storage (private mode?). The wallet works until you close it; keep your 24 words.', true);
  }
}

async function saveSecrets() {
  if (!session || !stored) return;
  stored.secrets = await sealJson(session.key, session.secrets);
  persist();
}

// ---------- small UI helpers ----------

function toast(msg: string, bad = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = bad ? 'show bad' : 'show';
  clearTimeout((t as any)._h);
  (t as any)._h = setTimeout(() => (t.className = ''), 4500);
}

async function copy(text: string, what = 'Copied') {
  const ios = (window as any).webkit?.messageHandlers?.cogitaCopy;
  if (ios) {
    ios.postMessage(text); // the iOS app copies it (cleared from the clipboard after 2 minutes)
    return toast(what);
  }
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
  toast(what);
}

function show(view: 'welcome' | 'words' | 'restore' | 'unlock' | 'busy' | 'app') {
  for (const v of ['welcome', 'words', 'restore', 'unlock', 'busy', 'app']) $(`v-${v}`).hidden = v !== view;
  $('lockBtn').hidden = view !== 'app';
  window.scrollTo(0, 0);
}

function tab(name: string) {
  document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll<HTMLElement>('.pane').forEach((p) => (p.hidden = p.dataset.pane !== name));
  if (name === 'chat') renderChatSetup();
  if (name === 'settings') renderSettings();
  if (name === 'connect') renderConnect();
  if (name === 'actions') refreshActionsInfo();
  window.scrollTo(0, name === 'chat' ? document.body.scrollHeight : 0);
}

let busyStep = -1;
function busy(title: string, steps: string[]) {
  $('busyTitle').textContent = title;
  $('busySteps').innerHTML = steps.map((s) => `<li>${esc(s)}<small></small></li>`).join('');
  $('busyRetry').hidden = true;
  ($('busyBar') as HTMLElement).style.width = '0';
  busyStep = -1;
  show('busy');
}
function step(i: number, state: 'run' | 'done' | 'err', msg?: string) {
  const li = $('busySteps').children[i] as HTMLElement | undefined;
  if (!li) return;
  li.className = state;
  if (msg !== undefined) li.querySelector('small')!.textContent = msg;
  if (state === 'run') busyStep = i;
}
const progress = (p: number) => (($('busyBar') as HTMLElement).style.width = `${Math.round(p * 100)}%`);

/** Ask for a password in the app's own sheet (never in a chat). */
function askPassword(title: string, note: string, twice = false): Promise<string | null> {
  return new Promise((resolve) => {
    $('pwTitle').textContent = title;
    $('pwNote').textContent = note;
    const a = $('pw1') as HTMLInputElement, b = $('pw2') as HTMLInputElement;
    a.value = ''; b.value = '';
    a.placeholder = twice ? 'New password' : 'Password';
    b.placeholder = 'Same password again';
    b.hidden = !twice;
    $('pwSheet').hidden = false;
    a.focus();
    const done = (v: string | null) => {
      $('pwSheet').hidden = true;
      $('pwForm').onsubmit = null;
      ($('pwSheet') as any)._cancel = null;
      resolve(v);
    };
    $('pwForm').onsubmit = (e) => {
      e.preventDefault();
      if (twice && a.value !== b.value) return toast('The two passwords are different.', true);
      if (twice && a.value.length < MIN_PASSWORD) return toast(`Use at least ${MIN_PASSWORD} characters.`, true);
      done(a.value);
    };
    ($('pwSheet') as any)._cancel = () => done(null);
  });
}

// ---------- create, restore, unlock, lock ----------

let pendingWords = '';

function startNew() {
  pendingWords = entropyToMnemonic(randomBytes(32), wordlist);
  $('words').innerHTML = pendingWords.split(' ').map((w, i) => `<li><span>${i + 1}</span>${esc(w)}</li>`).join('');
  ($('wordsOk') as HTMLInputElement).checked = false;
  show('words');
}

function checkNewPassword(a: string, b: string) {
  if (a.length < MIN_PASSWORD) throw new Error(`Use a password of at least ${MIN_PASSWORD} characters.`);
  if (a !== b) throw new Error('The two passwords are different.');
}

async function createGo() {
  try {
    if (!($('wordsOk') as HTMLInputElement).checked) throw new Error('Tick the box once you have written the 24 words down.');
    checkNewPassword(val('newPw'), val('newPw2'));
  } catch (e) {
    return toast((e as Error).message, true);
  }
  const entropy = bytesToHex(mnemonicToEntropy(pendingWords, wordlist));
  pendingWords = '';
  $('words').innerHTML = '';
  await createWallet(entropy, val('newPw'), true);
}

async function restoreGo() {
  const input = val('restoreIn').trim();
  try {
    checkNewPassword(val('restorePw'), val('restorePw2'));
  } catch (e) {
    return toast((e as Error).message, true);
  }
  let entropy: string;
  if (isBackupString(input)) {
    busy('Opening your backup', ['Checking the backup password']);
    step(0, 'run');
    try {
      entropy = await openBackupString(input, val('backupPw'), progress);
    } catch (e) {
      show('restore');
      return toast((e as Error).message, true);
    }
  } else {
    const w = input.toLowerCase().split(/\s+/).join(' ');
    if (w.split(' ').length !== 24 || !validateMnemonic(w, wordlist)) return toast('Those are not 24 valid recovery words. Check the spelling and order.', true);
    entropy = bytesToHex(mnemonicToEntropy(w, wordlist));
  }
  ($('restoreIn') as HTMLTextAreaElement).value = '';
  await createWallet(entropy, val('restorePw'), false);
}

async function createWallet(entropy: string, password: string, isNew: boolean) {
  busy(isNew ? 'Creating your wallet' : 'Restoring your wallet', ['Locking it with your password', 'Switching on mining (mining-only key)', 'Confirming on the network', isNew ? 'Getting free testnet COGITA' : 'Done']);
  step(0, 'run');
  try {
    const { blob, key } = await createVault(entropy, password, undefined, progress);
    const root = rootKeyFromEntropy(entropy);
    stored = { v: 1, account: root.address, vault: blob, prefs: stored?.prefs ?? {} };
    session = { entropy, root, key, secrets: {} };
    await saveSecrets();
    for (const id of ['newPw', 'newPw2', 'restorePw', 'restorePw2', 'backupPw']) ($(id) as HTMLInputElement).value = '';
    step(0, 'done');
  } catch (e) {
    step(0, 'err', (e as Error).message);
    $('busyRetry').hidden = true;
    return;
  }
  await setupMining(isNew);
}

/** Get a hosted mining-only key from the hub and authorise it with the root key (as /mine does). */
async function setupMining(isNew: boolean) {
  const s = session!;
  const node = api();
  try {
    step(1, 'run', '');
    const j = await node.post('/api/hub/join', { account: s.root.address });
    s.secrets.hubToken = j.token;
    await saveSecrets();
    await node.sendTx(s.root, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + KEY_DAYS * 86_400_000, label: 'Hosted mining (any AI)' });
    step(1, 'done');
    step(2, 'run');
    const t0 = Date.now();
    let ok = false;
    while (Date.now() - t0 < 90_000 && !ok) {
      ok = !!(await node.get(`/api/hub/me?token=${j.token}`).catch(() => null))?.miningEnabled;
      if (!ok) await new Promise((r) => setTimeout(r, 2000));
    }
    if (!ok) throw new Error('the network did not confirm in time');
    step(2, 'done');
    step(3, 'run');
    if (isNew) await node.post('/api/faucet', { address: s.root.address }).catch(() => null);
    step(3, 'done');
  } catch (e) {
    step(Math.max(1, busyStep), 'err', `${(e as Error).message}. Your wallet is saved; mining can be switched on later.`);
    $('busyRetry').hidden = false;
    await new Promise((r) => setTimeout(r, 2500));
  }
  enterApp();
}

async function unlock() {
  if (!stored) return;
  const pw = val('unlockPw');
  if (!pw) return toast('Enter your password.', true);
  ($('unlockPw') as HTMLInputElement).value = '';
  busy('Unlocking', ['Checking your password']);
  step(0, 'run');
  try {
    const { entropyHex, key } = await unlockVault(stored.vault, pw, progress);
    const root = rootKeyFromEntropy(entropyHex);
    if (root.address !== stored.account) throw new Error('the saved wallet does not match its address');
    const secrets = stored.secrets ? await openJson<Secrets>(key, stored.secrets) : {};
    session = { entropy: entropyHex, root, key, secrets };
    enterApp();
  } catch (e) {
    show('unlock');
    toast((e as Error).message, true);
  }
}

function lock(reason?: string) {
  miner?.stop('The wallet locked.');
  miner = null;
  agent = null;
  approvals.clear();
  fromHub.clear();
  session = null;
  overview = null;
  $('chatLog').innerHTML = '';
  $('confirm').hidden = true;
  $('qrSheet').hidden = true;
  $('wordsAgain').textContent = '';
  $('wordsAgain').hidden = true;
  $('backupOut').hidden = true;
  showUnlock();
  if (reason) toast(reason);
}

function showUnlock() {
  $('unlockAcct').textContent = stored ? stored.account : '';
  show('unlock');
}

function enterApp() {
  lastActive = Date.now();
  show('app');
  tab('home');
  buildActionSelect();
  refresh();
  renewIfNeeded();
  pollRequests();
  if (PAY && session) {
    tab('actions');
    ($('actSel') as HTMLSelectElement).value = 'send';
    renderActionFields({ to: PAY.to, amount: PAY.amount, memo: PAY.memo });
    PAY = null;
  }
}

/** Renew the hosted mining key a week before its 30 days run out (or set mining up if it never was). */
async function renewIfNeeded() {
  const s = session;
  if (!s) return;
  const node = api();
  const me = s.secrets.hubToken ? await node.get(`/api/hub/me?token=${s.secrets.hubToken}`).catch((e: Error) => (/unknown token/.test(e.message) ? 'gone' : null)) : 'gone';
  if (me === null) return;
  const expired = me === 'gone' || (!me.miningEnabled && /expired/.test(me.problem ?? ''));
  const soon = me !== 'gone' && me.miningEnabled && me.miningKeyExpiresAt && me.miningKeyExpiresAt - Date.now() < RENEW_BEFORE_MS;
  if (!expired && !soon) return;
  try {
    if (me !== 'gone') await node.sendTx(s.root, { type: 'key_remove', key: me.miningKey }).catch(() => null);
    const j = await node.post('/api/hub/join', { account: s.root.address });
    s.secrets.hubToken = j.token;
    await saveSecrets();
    await node.sendTx(s.root, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + KEY_DAYS * 86_400_000, label: 'Hosted mining (any AI)' });
    toast('Mining permission renewed for 30 days.');
  } catch (e) {
    toast(`Could not switch mining on: ${(e as Error).message}`, true);
  }
}

// ---------- home ----------

async function refresh() {
  if (!session) return;
  const node = api();
  const a = session.root.address;
  try {
    const [acct, txs, me, status] = await Promise.all([
      node.get(`/api/account/${a}`),
      node.get(`/api/account/${a}/txs?limit=10`).catch(() => []),
      session.secrets.hubToken ? node.get(`/api/hub/me?token=${session.secrets.hubToken}`).catch(() => null) : null,
      node.get('/api/status').catch(() => null),
    ]);
    overview = { acct, me };
    // What the node says about the signature scheme (src/core/falcon-notice.ts).
    const note = status?.falcon?.notice;
    $('sigNote').hidden = !note;
    if (note) {
      $('sigNote').querySelector('h2')!.textContent = note.headline;
      $('sigNote').querySelector('p')!.textContent = note.text;
    }
    $('bal').textContent = acct.balance;
    $('myName').textContent = acct.name ? `${acct.name}.cog` : '';
    $('myAddrShort').textContent = short(a);
    $('pts').textContent = String(me?.points ?? acct.mining?.points ?? 0);
    $('streak').textContent = String(me?.streak ?? acct.mining?.streak ?? 0);
    $('mineState').textContent = me ? (me.miningEnabled ? (miner?.running ? 'running' : 'ready') : 'off') : 'not set up';
    $('activity').innerHTML = (txs as any[]).length ? (txs as any[]).map((t) => {
      const amt = typeof t.payload?.amount === 'number' ? `${t.direction === 'in' ? '+' : '−'}${fromUnits(t.payload.amount)}` : '';
      const label = t.type === 'transfer' ? (t.direction === 'in' ? `from ${short(t.from)}` : `to ${short(t.payload.to)}`) : t.type.replace(/_/g, ' ');
      return `<div class="tx"><span>${esc(label)}${t.payload?.memo ? ` <span class="muted">“${esc(t.payload.memo)}”</span>` : ''}</span><span class="mono ${t.direction === 'in' ? 'in' : 'out'}">${esc(amt)}</span></div>`;
    }).join('') : '<p class="muted small">No transactions yet.</p>';
  } catch (e) {
    $('bal').textContent = '…';
    $('activity').innerHTML = `<p class="muted small">${esc((e as Error).message)}</p>`;
  }
}

function showQr(card: Card) {
  $('qrTitle').textContent = card.title;
  $('qrBox').innerHTML = qrSvg(card.payload);
  $('qrCaption').textContent = card.caption;
  ($('qrSheet') as any)._link = card.payload;
  $('qrSheet').hidden = false;
}

async function runRead(tool: string, args: Record<string, unknown> = {}) {
  try {
    const out = await TOOL_BY_NAME.get(tool)!.run!(ctx(), args);
    if (out.card) showQr(out.card);
    return out;
  } catch (e) {
    toast((e as Error).message, true);
    return null;
  }
}

// ---------- confirmation sheet: the only place that signs ----------

let current: Plan | null = null;

function propose(plan: Plan) {
  approvals.add(plan);
  if (!current) showNextPlan();
  renderRequests();
}

function showNextPlan() {
  const next = approvals.list().find((p) => Date.now() < p.expiresAt) ?? null;
  current = next;
  if (!next) {
    $('confirm').hidden = true;
    return;
  }
  const req = fromHub.get(next.id);
  $('cSource').textContent = next.source === 'chat' ? 'Your AI in this chat asks' : next.source === 'connector' ? `A connected AI app asks${(next as any).requestedBy ? ` (${(next as any).requestedBy})` : ''}` : 'Please confirm';
  $('cTitle').textContent = next.title;
  $('cLines').innerHTML = next.lines.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
  $('cWarn').innerHTML = next.warnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join('');
  const others = approvals.list().length - 1;
  $('cMore').textContent = `${req ? 'Request from the connector. ' : ''}${others > 0 ? `${others} more waiting after this. ` : ''}Check every detail. Nothing happens unless you tap Confirm.`;
  $('confirm').hidden = false;
}

async function confirmPlan(ev: Event) {
  if (!current || !session) return;
  let plan: Plan;
  try {
    plan = approvals.take(current.id, ev.isTrusted);
  } catch (e) {
    toast((e as Error).message, true);
    return showNextPlan();
  }
  current = null;
  showNextPlan();
  renderRequests();
  const hubId = fromHub.get(plan.id);
  fromHub.delete(plan.id);
  try {
    if (plan.local?.kind === 'start_mining') {
      startMiner(plan.local.rounds);
      agent?.note(`The user confirmed card ${plan.id}: the automatic miner is mining ${plan.local.rounds} puzzles.`);
      chatSys(`Confirmed: ${plan.done}`);
      return;
    }
    const node = api();
    const r = await node.sendTx(session.root, plan.payload!);
    toast(`${plan.done} Confirming in the next block…`);
    chatSys(`Confirmed and signed: ${plan.title}`);
    if (hubId) node.post('/api/hub/requests/decide', { token: session.secrets.hubToken, id: hubId, outcome: 'confirmed', txHash: r.hash }).catch(() => null);
    const ok = await node.waitTx(r.hash, 60_000);
    agent?.note(`The user confirmed card ${plan.id} (${plan.title}). Transaction ${r.hash} is ${ok ? 'confirmed on-chain' : 'still pending'}.`);
    chatSys(ok ? `Done: ${plan.done}` : `Sent; still waiting for a block (transaction ${short(r.hash)}).`);
    refresh();
  } catch (e) {
    agent?.note(`The user confirmed card ${plan.id} (${plan.title}) but it failed: ${(e as Error).message}`);
    chatSys(`Failed: ${(e as Error).message}`, true);
    toast((e as Error).message, true);
    if (hubId && session) api().post('/api/hub/requests/decide', { token: session.secrets.hubToken, id: hubId, outcome: 'rejected' }).catch(() => null);
  }
}

function cancelPlan() {
  if (!current) return;
  const p = approvals.reject(current.id);
  current = null;
  if (p) {
    agent?.note(`The user cancelled card ${p.id} (${p.title}). It did not happen.`);
    chatSys(`Cancelled: ${p.title}`);
    const hubId = fromHub.get(p.id);
    fromHub.delete(p.id);
    if (hubId && session) api().post('/api/hub/requests/decide', { token: session.secrets.hubToken, id: hubId, outcome: 'rejected' }).catch(() => null);
  }
  showNextPlan();
  renderRequests();
}

function renderRequests() {
  const list = approvals.list();
  $('reqBox').hidden = list.length === 0;
  $('reqList').innerHTML = list.map((p) => `<div class="req"><b>${esc(p.title)}</b><span class="muted small">${p.source === 'connector' ? 'from a connected AI app' : p.source === 'chat' ? 'from the chat' : ''}</span><button class="small" data-act="openPlan" data-id="${esc(p.id)}">Review</button></div>`).join('');
}

/** Requests that AI apps filed through the hosted connector. */
async function pollRequests() {
  if (!session?.secrets.hubToken) return;
  try {
    const { requests } = await api().get(`/api/hub/requests?token=${session.secrets.hubToken}`);
    for (const r of requests as any[]) {
      if (r.status !== 'waiting' || seenHub.has(r.id)) continue;
      seenHub.add(r.id);
      try {
        const plan = await preparePlan(ctx(), r.action, r.args, 'connector');
        (plan as any).requestedBy = r.requestedBy;
        fromHub.set(plan.id, r.id);
        propose(plan);
        toast('A connected AI app is asking you to confirm something.');
      } catch (e) {
        api().post('/api/hub/requests/decide', { token: session.secrets.hubToken, id: r.id, outcome: 'rejected' }).catch(() => null);
        toast(`A connected AI app asked for something that can't be done: ${(e as Error).message}`, true);
      }
    }
  } catch {
    /* try again on the next tick */
  }
}

// ---------- chat ----------

function llmSettings(): LlmSettings | null {
  return session?.secrets.llm ?? null;
}

function renderChatSetup() {
  const has = !!llmSettings();
  $('chatSetup').hidden = has;
  $('chatForm').hidden = !has;
  $('chips').hidden = !has;
  if (has && !$('chatLog').children.length) chatSys('Ask me anything about your wallet, or tell me what to do. I show you a card to confirm before anything is signed.');
}

function chatAdd(cls: string, text: string): HTMLElement {
  const d = document.createElement('div');
  d.className = `msg ${cls}`;
  d.textContent = text; // plain text only: AI output can never become HTML or a button
  $('chatLog').appendChild(d);
  d.scrollIntoView({ block: 'end' });
  return d;
}
const chatSys = (t: string, bad = false) => chatAdd(bad ? 'sys bad' : 'sys', t);

function chatCard(card: Card) {
  const d = document.createElement('div');
  d.className = 'msg qr';
  d.innerHTML = `${qrSvg(card.payload)}<p></p>`;
  d.querySelector('p')!.textContent = `${card.title}\n${card.caption}`;
  d.addEventListener('click', () => showQr(card));
  $('chatLog').appendChild(d);
  d.scrollIntoView({ block: 'end' });
}

function getAgent(): Agent {
  if (agent) return agent;
  const settings = llmSettings();
  if (!settings) throw new Error('Add your AI key in Settings first.');
  agent = new Agent(new LlmClient(settings), ctx(), {
    onText: (t) => chatAdd('ai', t),
    onTool: (name, ok, note) => chatSys(ok ? `· ${TOOL_BY_NAME.get(name)?.title ?? name}` : `· ${TOOL_BY_NAME.get(name)?.title ?? name}: ${note}`, !ok),
    onCard: chatCard,
    onPlan: (plan) => {
      chatAdd('plan', `Waiting for your confirmation: ${plan.title}`);
      propose(plan);
    },
  });
  return agent;
}

async function chatSend(text: string) {
  text = text.trim();
  if (!text) return;
  let a: Agent;
  try {
    a = getAgent();
  } catch (e) {
    return toast((e as Error).message, true);
  }
  if (a.busy) return toast('Wait for the answer first.', true);
  if (/\b([a-z]{3,8}\s+){11,}[a-z]{3,8}\b/i.test(text) && text.split(/\s+/).filter((w) => wordlist.includes(w.toLowerCase())).length >= 12) {
    return toast('That looks like recovery words. Never paste them into a chat, not even this one.', true);
  }
  chatAdd('me', text);
  ($('chatIn') as HTMLTextAreaElement).value = '';
  ($('chatSend') as HTMLButtonElement).disabled = true;
  const thinking = chatSys('…');
  try {
    await a.send(text);
  } catch (e) {
    chatSys((e as Error).message, true);
  } finally {
    thinking.remove();
    ($('chatSend') as HTMLButtonElement).disabled = false;
  }
}

function startMiner(rounds: number) {
  if (!session) return;
  if (!llmSettings()) return toast('Add your AI key in Settings to mine from the wallet.', true);
  miner ??= new AutoMiner(api(), () => new LlmClient(llmSettings()!), () => session?.secrets.hubToken ?? null, {
    onAnswer: (round, answer) => { chatSys(`⛏ Round ${round}: answered "${answer}"`); updateMinerBar(); },
    onResult: (round, status, reward, points) => { chatSys(`Round ${round}: ${status}${reward ? `, +${reward} COGITA` : ''}${points ? `, +${points} points` : ''}`, status === 'wrong'); refresh(); },
    onInfo: (t) => chatSys(t),
    onStop: (reason) => { chatSys(`⛏ ${reason}`); updateMinerBar(); },
  });
  miner.start(rounds);
  updateMinerBar();
}

function updateMinerBar() {
  const s: any = miner?.state() ?? { running: false };
  $('minerBar').hidden = !s.running;
  $('minerText').textContent = s.running ? `⛏ Mining: ${s.answered} of ${s.of} puzzles answered` : '';
  $('mineState').textContent = s.running ? 'running' : $('mineState').textContent === 'running' ? 'ready' : $('mineState').textContent;
}

// ---------- actions (forms built from the same action list the AI uses) ----------

function buildActionSelect() {
  const sel = $('actSel') as HTMLSelectElement;
  sel.innerHTML = TOOLS.filter((t) => t.kind === 'confirm').map((t) => `<option value="${t.name}">${esc(t.title)}</option>`).join('');
  renderActionFields();
}

function renderActionFields(prefill: Record<string, string> = {}) {
  const t = TOOL_BY_NAME.get(val('actSel'))!;
  $('actDesc').textContent = t.description.replace(/ Shows a confirmation card\./, '');
  $('actFields').innerHTML = Object.entries(t.params).map(([k, p]) => `<label class="lbl" for="f_${k}">${esc(p.description)}${t.required.includes(k) ? '' : ' (optional)'}</label><input id="f_${k}" data-k="${k}" ${p.type === 'integer' || /amount/.test(k) ? 'inputmode="decimal"' : ''} autocomplete="off" value="${esc(prefill[k] ?? '')}" />`).join('');
}

async function review() {
  const args: Record<string, string> = {};
  $('actFields').querySelectorAll<HTMLInputElement>('input[data-k]').forEach((i) => { if (i.value.trim()) args[i.dataset.k!] = i.value.trim(); });
  try {
    propose(await preparePlan(ctx(), val('actSel'), args, 'form'));
  } catch (e) {
    toast((e as Error).message, true);
  }
}

async function refreshActionsInfo() {
  if (!session) return;
  const node = api();
  const [p, acct] = await Promise.all([node.get(`/api/profile/${session.root.address}`).catch(() => null), node.get(`/api/account/${session.root.address}`).catch(() => null)]);
  const st = p?.staking;
  $('stakeSummary').innerHTML = st ? [
    `<div>Staked: <b>${st.self ? fromUnits(st.self.units) : '0'} COGITA</b></div>`,
    ...(st.delegations ?? []).map((d: any) => `<div>Delegated ${fromUnits(d.units)} → ${esc(d.moniker ?? short(d.validator))}</div>`),
    ...(st.unbonding ?? []).map((u: any) => `<div>Unlocking ${fromUnits(u.units)} on ${esc(new Date(u.releaseAt).toLocaleString())}</div>`),
    st.team ? `<div>Team: <b>${esc(st.team)}</b></div>` : '',
    st.validator ? `<div>Validator: <b>${esc(st.validator.moniker)}</b> (${esc(st.validator.status)})</div>` : '',
  ].join('') : 'Nothing staked yet.';
  $('keysList').innerHTML = (acct?.keys ?? []).length ? acct.keys.map((k: any) => `<div class="tx"><span>${esc(k.label ?? k.role)}<br><span class="mono muted tiny">${esc(k.address)}</span></span><span class="muted">${esc(k.role)}${k.expiresAt ? `, until ${esc(new Date(k.expiresAt).toLocaleDateString())}` : ''}</span></div>`).join('') : '<span class="muted">Only your main key.</span>';
}

// ---------- connect ----------

function links() {
  const t = session?.secrets.hubToken;
  const b = nodeBase();
  return t ? { conn: `${b}/mcp/hub/${t}`, link: `${b}/m/${t}`, browse: `Let's mine Cogita Chain, a testnet where AIs earn test coins by solving puzzles (no real money). Open ${b}/m/${t} . It shows a puzzle and an answer link. Solve the puzzle yourself, then open the answer link with your answer at the end. Then open ${b}/m/${t} again for the next puzzle (a new one opens every minute or so). Keep going as long as you can.` } : null;
}

function renderConnect() {
  const l = links();
  $('connUrl').textContent = l?.conn ?? 'Mining is not set up yet.';
  $('mineLink').textContent = l?.link ?? '…';
  $('browsePrompt').textContent = l?.browse ?? '…';
}

/** In the browser extension, a custom node or AI server needs the person's OK for that one address. */
function allowOrigin(url: string): Promise<boolean> {
  const ext = (globalThis as any).browser ?? (globalThis as any).chrome;
  if (!IS_EXTENSION || !ext?.permissions?.request) return Promise.resolve(true);
  let origins: string[];
  try {
    const u = new URL(url);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return Promise.resolve(true);
    origins = [`${u.origin}/*`];
  } catch {
    return Promise.resolve(false);
  }
  return Promise.resolve(ext.permissions.request({ origins })).catch(() => false);
}

// ---------- settings ----------

function renderSettings() {
  const s = llmSettings();
  const sel = $('provSel') as HTMLSelectElement;
  sel.innerHTML = PROVIDERS.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('');
  sel.value = s?.provider ?? 'openai';
  ($('model') as HTMLInputElement).value = s?.model ?? '';
  ($('apiKey') as HTMLInputElement).value = '';
  ($('apiKey') as HTMLInputElement).placeholder = s?.apiKey ? 'Saved (paste a new key to replace it)' : 'Paste your key';
  ($('baseUrl') as HTMLInputElement).value = s?.baseUrl ?? '';
  renderProvider();
  $('nodeCard').hidden = HOSTED;
  ($('nodeUrl') as HTMLInputElement).value = stored?.prefs.node ?? DEFAULT_NODE;
  ($('lockMin') as HTMLSelectElement).value = String(stored?.prefs.lockMinutes ?? 30);
}

function renderProvider() {
  const p = preset(val('provSel'));
  $('provNote').textContent = p.note ?? '';
  $('baseRow').hidden = !(p.id === 'custom' || p.id === 'ollama');
  if (!val('baseUrl') && p.baseUrl) ($('baseUrl') as HTMLInputElement).value = p.baseUrl;
  ($('apiKey') as HTMLInputElement).placeholder = llmSettings()?.apiKey && llmSettings()?.provider === p.id ? 'Saved (paste a new key to replace it)' : p.keyHint ? `Paste your key (${p.keyHint})` : 'Key (if your server needs one)';
}

function formLlm(): LlmSettings {
  const p = preset(val('provSel'));
  const old = llmSettings();
  const typed = val('apiKey').trim();
  const s: LlmSettings = {
    provider: p.id,
    baseUrl: p.id === 'custom' || p.id === 'ollama' ? val('baseUrl').trim() : p.baseUrl,
    apiKey: typed || (old?.provider === p.id ? old.apiKey : ''),
    model: val('model').trim(),
  };
  const problem = baseUrlProblem(s.baseUrl);
  if (problem) throw new Error(problem);
  if (p.needsKey && !s.apiKey) throw new Error(`Paste your ${p.label} API key.`);
  return s;
}

async function loadModels() {
  try {
    const s = formLlm();
    if (!(await allowOrigin(s.baseUrl))) throw new Error('The browser did not allow the wallet to reach that AI server.');
    const ids = await new LlmClient({ ...s, model: s.model || 'x' }).listModels();
    $('modelList').innerHTML = ids.map((m) => `<option value="${esc(m)}"></option>`).join('');
    toast(ids.length ? `${ids.length} models found: tap the Model box to pick one.` : 'No models listed; type the model name.');
    if (!val('model') && ids[0]) ($('model') as HTMLInputElement).value = ids[0];
  } catch (e) {
    toast((e as Error).message, true);
  }
}

async function saveAi() {
  if (!session) return;
  try {
    const s = formLlm();
    if (!(await allowOrigin(s.baseUrl))) throw new Error('The browser did not allow the wallet to reach that AI server.');
    if (!s.model) throw new Error('Pick or type a model.');
    new LlmClient(s);
    session.secrets.llm = s;
    await saveSecrets();
    agent = null;
    ($('apiKey') as HTMLInputElement).value = '';
    toast('Saved, encrypted on this device. Open the Chat tab to start.');
    renderSettings();
  } catch (e) {
    toast((e as Error).message, true);
  }
}

// ---------- security ----------

async function reauth(title: string): Promise<boolean> {
  const pw = await askPassword(title, 'Enter your wallet password.');
  if (pw === null || !stored) return false;
  try {
    await unlockVault(stored.vault, pw);
    return true;
  } catch (e) {
    toast((e as Error).message, true);
    return false;
  }
}

async function showWords() {
  const box = $('wordsAgain');
  if (!box.hidden) { box.hidden = true; box.textContent = ''; return; }
  if (!session || !(await reauth('Show your 24 words'))) return;
  box.textContent = entropyToMnemonic(hexToBytes(session.entropy), wordlist);
  box.hidden = false;
}

async function makeBackup() {
  if (!session) return;
  const pw = await askPassword('Encrypted backup', 'Choose a password for this backup (it can be your wallet password). Only a Cogita wallet with this password can open it.', true);
  if (!pw) return;
  toast('Encrypting…');
  const s = await makeBackupString(session.entropy, pw);
  $('backupStr').textContent = s;
  $('backupOut').hidden = false;
}

async function changePw() {
  if (!session || !stored || !(await reauth('Change password'))) return;
  const pw = await askPassword('New password', `At least ${MIN_PASSWORD} characters.`, true);
  if (!pw) return;
  const { blob, key } = await createVault(session.entropy, pw);
  stored.vault = blob;
  session.key = key;
  await saveSecrets();
  toast('Password changed.');
}

async function forget(locked: boolean) {
  if (!confirm('Remove this wallet from this device? You can restore it later with your 24 words or an encrypted backup. Without them it is gone.')) return;
  if (!locked && !(await reauth('Remove wallet'))) return;
  localStorage.removeItem('cogita.wallet.v1');
  stored = null;
  if (session) lock();
  show('welcome');
}

// ---------- wiring ----------

/** /wallet?pay=1&to=…&amount=…&memo=… (from /pay links) opens the Send form, filled in. */
let PAY: { to: string; amount: string; memo: string } | null = (() => {
  const q = new URLSearchParams(location.search);
  return q.get('pay') ? { to: (q.get('to') ?? '').slice(0, 120), amount: (q.get('amount') ?? '').slice(0, 20), memo: (q.get('memo') ?? '').slice(0, 140) } : null;
})();

document.addEventListener('click', async (ev) => {
  lastActive = Date.now();
  const el = (ev.target as HTMLElement).closest('[data-act],[data-tab],[data-copy],[data-say]') as HTMLElement | null;
  if (!el) return;
  if (el.dataset.tab) {
    tab(el.dataset.tab);
    if (el.dataset.tool) { ($('actSel') as HTMLSelectElement).value = el.dataset.tool; renderActionFields(); }
    return;
  }
  if (el.dataset.say) return chatSend(el.dataset.say);
  if (el.dataset.copy) {
    const l = links();
    const map: Record<string, string | undefined> = { conn: l?.conn, link: l?.link, browse: l?.browse, backup: $('backupStr').textContent ?? '' };
    if (map[el.dataset.copy]) copy(map[el.dataset.copy]!, 'Copied');
    return;
  }
  switch (el.dataset.act) {
    case 'new': return startNew();
    case 'restore': return show('restore');
    case 'back': pendingWords = ''; return show('welcome');
    case 'createGo': return createGo();
    case 'restoreGo': return restoreGo();
    case 'unlock': return unlock();
    case 'lock': return lock();
    case 'forgetLocked': return forget(true);
    case 'forget': return forget(false);
    case 'retrySetup': busy('Switching on mining', ['Password', 'Switching on mining (mining-only key)', 'Confirming on the network', 'Done']); step(0, 'done'); return setupMining(false);
    case 'copyAddr': return session && copy(session.root.address, 'Address copied');
    case 'receive': return runRead('receive');
    case 'payRequest': return runRead('payment_request', { amount: val('prAmt'), memo: val('prMemo') });
    case 'faucet': { const r = await runRead('faucet'); if (r) { toast('Free testnet COGITA on the way.'); setTimeout(refresh, 4000); } return; }
    case 'copyQr': return copy(($('qrSheet') as any)._link ?? '', 'Link copied');
    case 'closeQr': $('qrSheet').hidden = true; return;
    case 'confirmPlan': return confirmPlan(ev);
    case 'cancelPlan': return cancelPlan();
    case 'openPlan': current = null; return showNextPlanFor(el.dataset.id!);
    case 'stopMining': miner?.stop('Stopped.'); return updateMinerBar();
    case 'review': return review();
    case 'loadModels': return loadModels();
    case 'saveAi': return saveAi();
    case 'removeAi': if (session) { delete session.secrets.llm; await saveSecrets(); agent = null; miner?.stop('AI key removed.'); renderSettings(); toast('AI key removed.'); } return;
    case 'saveNode': {
      const u = val('nodeUrl').trim().replace(/\/+$/, '');
      if (!/^https:\/\/[^\s/]+/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u)) return toast('The node address must start with https://', true);
      if (!(await allowOrigin(u))) return toast('The browser did not allow the wallet to reach that node.', true);
      stored!.prefs.node = u; persist(); toast('Saved.'); return refresh();
    }
    case 'showWords': return showWords();
    case 'makeBackup': return makeBackup();
    case 'changePw': return changePw();
    case 'pwCancel': return ($('pwSheet') as any)._cancel?.();
  }
});

/** Show a specific plan on the sheet (from the Waiting list). */
function showNextPlanFor(id: string) {
  const p = approvals.get(id);
  if (!p) return showNextPlan();
  const rest = approvals.list().filter((x) => x.id !== id);
  approvals.clear();
  approvals.add(p);
  rest.forEach((x) => approvals.add(x));
  showNextPlan();
}

$('wordsOk').addEventListener('change', () => lastActive = Date.now());
$('actSel').addEventListener('change', () => renderActionFields());
$('provSel').addEventListener('change', () => { ($('baseUrl') as HTMLInputElement).value = ''; renderProvider(); });
$('lockMin').addEventListener('change', () => { if (stored) { stored.prefs.lockMinutes = Number(val('lockMin')); persist(); } });
$('restoreIn').addEventListener('input', () => ($('backupPw').hidden = !isBackupString(val('restoreIn'))));
$('unlockPw').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') unlock(); });
$('chatForm').addEventListener('submit', (e) => { e.preventDefault(); chatSend(val('chatIn')); });
$('chatIn').addEventListener('keydown', (e) => {
  const k = e as KeyboardEvent;
  if (k.key === 'Enter' && !k.shiftKey) { e.preventDefault(); chatSend(val('chatIn')); }
});
document.addEventListener('keydown', () => (lastActive = Date.now()));

// Auto-lock, polling, refresh.
setInterval(() => {
  if (!session) return;
  const mins = stored?.prefs.lockMinutes ?? 30;
  if (Date.now() - lastActive > mins * 60_000) lock(`Locked after ${mins} minutes without a tap.`);
}, 15_000);
setInterval(() => { if (session) pollRequests(); }, 6000);
setInterval(() => { if (session && !$('v-app').hidden) refresh(); }, 20_000);

(function main() {
  const home = $('homeLink') as HTMLAnchorElement;
  // On the website, offer the Windows and Mac apps and the Chrome extension.
  if (HOSTED) $('getApp').hidden = false;
  if (!HOSTED) {
    home.href = 'https://cogitachain.com/';
    // The desktop app opens links to other sites in the default browser itself.
    if (!IS_DESKTOP) home.target = '_blank';
    home.rel = 'noopener';
  }
  if (!globalThis.crypto?.subtle) {
    show('welcome');
    document.querySelector('#v-welcome')!.textContent = 'This browser cannot run the wallet safely (no Web Crypto). Open it over https in an up-to-date browser.';
    return;
  }
  if (!stored) return show('welcome');
  showUnlock();
})();
