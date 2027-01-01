# 15. Testing and continuous integration

Cogita Chain uses Node's built-in test runner (`node:test`) with `tsx`, so there is no test framework to
install or configure. Tests live in `test/` and run straight from the TypeScript source.

## Running the tests

```bash
npm install
npm test            # tsx --test test/*.test.ts  (all suites)
npm run typecheck   # tsc --noEmit over src/ and test/
```

Run a single suite or a single test:

```bash
npx tsx --test test/staking.test.ts
npx tsx --test --test-name-pattern="double spending" test/*.test.ts
```

The integration suite starts a real node, so it needs a free local port (it picks one between 17000 and
18999) and takes the longest. Everything else runs in memory.

## How the tests are built

```mermaid
flowchart LR
  subgraph Unit[In-memory tests]
    H[test/helpers.ts<br/>class Net] --> C[Chain from src/core/chain.ts]
    H -->|"block(), submit(), fund(), round()"| C
  end
  subgraph E2E[End-to-end test]
    I[integration.test.ts] -->|spawns| N[src/node/server.ts<br/>COGITO_DEV_FAST=1, temp data dir]
    I -->|runs| W[bin/cogito.mjs CLI]
    I -->|runs| M[bin/cogito-mcp.mjs over stdio]
    W --> N
    M --> N
  end
```

### The `Net` helper (`test/helpers.ts`)

Most suites build a throwaway chain with `new Net()` instead of a real node:

| Member | What it does |
| --- | --- |
| `chain` | A `Chain` with a fresh genesis: one random validator key, one faucet key holding 1,000,000 COGITA. |
| `t` | Simulated clock. It starts at the top of the current UTC hour, because the mempool compares transactions with the real `Date.now()` and day-based limits (device daily limits) must agree with "today". |
| `block()` | Advances the clock by 10 s and produces a block with the validator key. |
| `submit(account, key, payload)` | Builds a transaction with the right nonce and genesis hash, signs it with `key` for `account`, and submits it. |
| `fund(to, units)` | Sends coins from the faucet. |
| `toRoundStart()` | Produces blocks until a new commit window starts. |
| `round(solvers, wrong)` | Plays one full mining round: funds everyone to the 1 COGITA minimum, computes the real answer from the puzzle generator, commits for everyone (wrong answers for `wrong`), closes the window, reveals, closes the next window, and returns the settled round. |

`newAccount()` makes a fresh 24-word account and returns its root, mining and device keys.

```ts
import { Net, newAccount } from './helpers.ts';

const net = new Net();
const alice = newAccount();
net.fund(alice.root.address);
const round = net.round([{ account: alice.root.address, key: alice.root }]);
// round is a RoundResult: { round, puzzleKind, difficulty, commits, reveals, solvers, rewardEachUnits, settledAtHeight }
```

### The integration test

`test/integration.test.ts` boots `src/node/server.ts` with `COGITO_DEV_FAST=1` in a temporary data folder
and drives the wallet the way a person and an AI would: create two wallets, use the faucet, send coins,
read history, open the explorer, and mine a full Proof of Thought round through the MCP connector. The
testnet is never touched, because the devnet has its own chain id.

## What each suite covers

| Suite | Tests | What it proves |
| --- | --- | --- |
| `chain.test.ts` | 5 | Keys are deterministic and addresses carry the algorithm tag; signed transactions verify and tampered ones do not; puzzles are deterministic and checkable; a full round commits, reveals, settles and splits rewards, and replaying the blocks gives the same state; retired signature algorithms are rejected. |
| `integration.test.ts` | 14 | The real node, CLI and MCP wallet end to end (see above), plus: faucet cooldown errors, garbage transactions rejected without crashing, history paging, block lookup by height and hash, pages served, the new home page or the classic one, no path traversal, shared navigation on every page, `/privacy` matching `docs/PRIVACY.md`, and the devnet never claiming to be the testnet. |
| `keys.test.ts` | 7 | 24 words round-trip and derive the same keys; keystore encryption detects wrong passwords and tampering; the backup string reveals nothing and restores the same account; mining keys can only mine; expired keys are refused and device keys keep their daily limits; Season 1 points (difficulty, streaks, daily cap); three-level referrals (activation, active-referrer rule, no cycles, replay matches). |
| `keystore-native.test.ts` | 7 | Node key storage: tampered scrypt settings refused, plain `keys.json` migrated and deleted, wrong password fails clearly, keys never lost when protection fails, DPAPI on Windows, password elsewhere, switch-off; OpenSSL signing matches byte for byte and passes its self-test where available. |
| `pubkey-once.test.ts` | 2 | The first transaction carries the public key and later ones are about 5 KB smaller; registered keys sign by reference and keep their role limits. |
| `admission.test.ts` | 7 | Only the exact form of a transaction is admitted; a device key's daily limit covers transfers, stakes and names, also when queued; older blocks that break these rules still load; the page policy. |
| `replay.test.ts` | 2 | A transaction signed for one chain is refused on a reset or different chain; the same transaction or nonce can only be used once. |
| `spec-vectors.test.ts` | 2 | Fixed test vectors from `docs/SPEC.md` §12: addresses, key derivation, canonical JSON, answers, commitments, genesis and signing bytes. |
| `names.test.ts` | 4 | Address checksums catch typos; name rules; names unlock after 5 correct answers; claiming, transferring and releasing. |
| `points.test.ts` | 2 | Season 1 points and referrals match the published rules exactly; the points report works for an account that never mined. |
| `staking.test.ts` | 6 | Staking locks coins and unstaking unlocks them after 7 days with supply unchanged; validator bond, heartbeats, delegation and exit; daily staking points (only mined coins count, loyalty, cap, uptime gate, commission, validator points); quests pay once after 5 answers; teams; the state root is exactly the old formula before any v0.6 transaction. |
| `hub.test.ts` | 5 | The mining hub: join, authorise, answer, auto-reveal, get paid; an answer for a closed round is never applied to the next one; the hosted key can only mine; expired or revoked keys stop; state survives a restart; `cleanAnswer` accepts what people paste from AI apps. |
| `wallet-app.test.ts` | 11 | The wallet app: the password vault and CLI-compatible backups, nothing secret stored in plain text, exact amounts and address typos, plans that only a real tap can take once, every connector request matching a wallet action, the AI chat proposing without signing, chain data marked as data, each AI provider's request format with the key sent only to it, the miner's answer parsing, and hub requests (ask, decide once, limits, expiry). |
| `wallet-e2e.test.ts` | 2 | The real node on the fast devnet: `/wallet` is served; an MCP client asks for a payment through the hosted connector, nothing moves until the wallet confirms, then the transfer lands and the request reads as confirmed. |
| `hardening.test.ts` | 6 | Findings from the December 2026 review: all-or-nothing blocks, more than one validator refused, mempool admission stays cheap, client IP rules, hub sign-ups kept in memory until authorised. |
| `ratelimit.test.ts` | 2 | Token-bucket burst and refill per client; memory stays bounded. |
| `puzzle-v2.test.ts` | 4 | Puzzle v1 is frozen (500 known seeds give byte-identical puzzles); v1 before the activation round and v2 from it; v2 is deterministic and varied; relationship answers are names in the prompt. |
| `mcp-annotations.test.ts` | 1 | Every MCP tool has a title, safety annotations and a short name (needed for connector directories). |
| `vault.test.ts` | 3 | The browser wallet's secret is sealed with the password and opens only with it and only for its own account; short passwords and damaged records are refused; the mining page writes only the sealed record to storage. |
| `dovetail.test.ts` | 16 | Dovetail signature proofs: off by default; a block with a proof is checked and a wrong one refused; fewer than 25 signatures stay plain; versions, `untilHeight` and the pinned commit; original signatures kept an hour and checked one by one; a follower gets the same state. Uses the real program when it is built. |
| `throughput.test.ts` | 5 | 2,500-transaction blocks, 8-second blocks and 3-block rounds from their height only, with the same coins a day. |
| `fees.test.ts` | 6 | The fee per byte, the byte cap and memo limits: off by default, paid by the sender, burned, and checked again by a follower. |
| `history-codec.test.ts`, `history.test.ts` | 3, 9 | The history store: erasure coding rebuilds an epoch from any half of its pieces; the header root, who keeps which piece, storage proofs on random slices, the reward, and wrong proofs refused. |
| `private.test.ts` | 7 | Private transfers: off by default; deposits lock the pool amount; a withdrawal after the delay pays out once, to the recipient it is bound to; the fee comes out of the pool amount; viewing keys; and a real Plonky3 proof checked by a follower when the program is built. |

| `useful-work-router.test.ts` | 12 | The useful-work router: off by default; even rotation; lanes and prices; independent operators and providers; new workers' start; overflow set by the caller; economy and fast workers; leases; deadlines with queueing and margin; how strong the verifier's turn is; and the chain's schedule as it expects. |
| `upgrades.test.ts` | 4 | The upgrade schedule: the release version matches the package, versions compare by number, each upgrade is live once the chain reaches its height and the log line and reminders follow it, and the public testnet's heights (124,948 and 168,148). |
| `stakeholder-safety.test.ts` | 5 | Every switch on across both heights with the real Dovetail and private-pool programs: folded blocks, exact fees, a private transfer, forged and oversized proofs, a double spend, nothing made or lost, a follower that agrees; a node on the old rules stopping at the first new block; smuggled "@" signatures; replay; a proof moved between blocks. |
| `storage-rule.test.ts` | 4 | The storage rule: its heights and numbers, 70% of the pledge and replication while the history is small, mining refused without a pledge or with a stale proof, and cheating (pledge out of range, changed slice, another address's proof). |

The table lists the main suites. `npm test` runs 263 tests in 46 files. `cargo test --release --manifest-path native/private/Cargo.toml` runs the 4 tests of the private-pool circuit.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

```mermaid
flowchart LR
  P[Push to main<br/>or pull request] --> C[ubuntu-latest<br/>Node 22]
  C --> I[npm ci]
  I --> T[npm run typecheck]
  T --> U[npm test]
  U --> R{All green?}
  R -->|yes| OK[Ready for review]
  R -->|no| FIX[Fix before merging]
```

CI runs on Node 22, so OpenSSL signing is not available there and the pure-JavaScript signer is tested;
the test that needs OpenSSL ML-DSA is skipped with the reason shown.

### Wallet downloads (Windows, Mac, Chrome extension)

`.github/workflows/wallet-release.yml` builds the wallet's downloads on GitHub's own machines:

| Job | Runner | Output |
|---|---|---|
| Chrome extension | `ubuntu-latest` | `Cogita-Wallet-Chrome-Extension.zip` |
| Windows app | `windows-latest` | `Cogita-Wallet-Windows-Setup.exe` (runs `cargo test` first) |
| Mac app | `macos-15-intel` | `Cogita-Wallet-Mac.dmg`, universal (runs `cargo test` first) |
| Publish the release | `ubuntu-latest` | the release `wallet-v<version>` with the three files and `SHA256SUMS.txt` |

Pull requests that touch the wallet run the three build jobs only, so a broken build shows before
merging. A push to `main` that changes the wallet also runs the publish job. Raise `version` in the
root `package.json` for a new release; the same version again replaces that release's files. Signing
runs only when the owner has added the certificate secrets described in
`apps/desktop/windows/README.md` and `apps/desktop/mac/README.md`.

### Publishing the MCP server

`.github/workflows/publish-mcp.yml` is started **by hand** (Actions → "Publish to MCP Registry" → Run
workflow). It checks `server.json` (name starts with `io.github.COGITOBLOCKS/`, description at most 100
characters, icons reachable), signs in to the MCP Registry with GitHub's identity token (no secrets), and
publishes. The same version cannot be published twice, so bump `version` in `server.json` first.

## Writing a new test

1. Prefer an in-memory test with `Net`. Only add to the integration suite when the HTTP layer, CLI or MCP
   wallet is what you are testing.
2. Name the test after the rule it proves, in plain words (`"names unlock after 5 correct answers"`).
3. For consensus rules, also check that **replaying** the blocks into a new `Chain` gives the same state
   root. Many suites already do this; it catches state that is not part of the hash.
4. For a change to puzzle generation, keep `puzzle-v2.test.ts` green: v1 must stay byte-identical, because
   old rounds are re-graded on every replay.
5. Run `npm test` and `npm run typecheck` before opening a pull request.
