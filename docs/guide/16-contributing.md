# 16. Contributing

This chapter is the practical companion to [`CONTRIBUTING.md`](../../CONTRIBUTING.md): how to set up, how a
change travels from your branch to the testnet, and step-by-step recipes for the most common kinds of
change.

## Workflow

```mermaid
flowchart LR
  F[Fork the repo] --> B[Branch from main]
  B --> C[Change code and add tests]
  C --> T[npm test<br/>npm run typecheck]
  T --> D{Changes consensus?}
  D -->|yes| K["PR title starts with [consensus]"]
  D -->|no| P[Normal PR]
  K --> R[CI + review]
  P --> R
  R --> M[Merged to main]
  M --> U{Consensus change?}
  U -->|no| UP[Nodes update with git pull]
  U -->|scheduled at a future round| SU[Nodes update before that round]
  U -->|immediate| RS[Testnet reset]
```

1. Fork and create a branch from `main`.
2. Keep each pull request to one focused change, and add tests for new behaviour.
3. `npm test` and `npm run typecheck` must pass (CI runs both; see [Testing and CI](15-testing-and-ci.md)).
4. Fill in the pull request template: **What & why**, and the checklist.
5. Mark consensus changes with `[consensus]` at the start of the title.

Ways to help, from `CONTRIBUTING.md`: new puzzle families, cryptography review, testing the MCP wallet
with more AI clients, and docs and tooling. Questions: [info@cogitachain.com](mailto:info@cogitachain.com).
Security problems are reported privately (see [Security model](17-security-model.md#reporting-a-vulnerability)).

## Is my change a consensus change?

A change is a **consensus change** (a hard fork) if two nodes running the old and new code could disagree
about whether a block or transaction is valid, or about the resulting state.

| Consensus (needs `[consensus]`) | Not consensus |
| --- | --- |
| Anything in `src/core/params.ts` | Rate limits, mempool size, faucet budget (environment variables) |
| Transaction format, signing bytes, validation (`src/core/tx.ts`) | API responses that only *read* state |
| What `Chain.processTx`, `applyBlock` or `endOfBlock` do (`src/core/chain.ts`) | Pages, website, CLI wording |
| Puzzle generation and answer normalisation (`src/core/puzzle.ts`) | Wallet storage, MCP tools, hub behaviour |
| The state-root formula, genesis format, address format, key derivation | Tests, docs, scripts |
| Points, referrals, staking or quest rules (they are part of state) | Logging |

When in doubt, check whether `test/spec-vectors.test.ts`, the replay checks in other suites or the frozen
puzzle test fails. If they do, it is consensus.

Two ways to ship a consensus change:

- **Scheduled**: switch the new rule on at a fixed future round, like `puzzleV2FromRound`. Existing chain
  data still loads, so operators only need to update before that round. Prefer this.
- **Immediate**: the testnet is reset ([Running a node](13-running-a-node.md#resetting-after-a-consensus-change)).
  Balances, names and points start over.

## Code style

- TypeScript in strict mode, ES modules, run directly by `tsx`. Imports include the `.ts` extension
  (`import { PARAMS } from './params.ts'`).
- Keep `src/core/` free of file and network I/O. The browser bundle (`src/web/mine.ts`) imports
  `crypto.ts` and `tx.ts`, so those must not need Node APIs. Only `keys.ts` (keystore encryption) and
  `native-mldsa.ts` (OpenSSL signing) use `node:crypto`, and the browser bundle imports neither.
- Amounts are integer **units** (1 COGITA = 1,000,000 units). Never use floating point for balances.
- Anything hashed or signed goes through canonical JSON (`canonicalJson` in `src/core/crypto.ts`) and a domain label
  (`COGITO_..._V1|`).
- Errors returned from validation are short, plain sentences, because users see them.
- Comments explain *why*, especially for rules that look odd.

## Recipe: add a transaction type

Using a hypothetical `profile_set` as the example. Every step is needed: skipping one leaves a type that
some clients can't sign or that nodes reject.

```mermaid
flowchart TD
  A[1. Payload type in TxPayload<br/>src/core/tx.ts] --> B[2. Shape checks in checkTxStateless]
  B --> C[3. Which key roles may sign it<br/>allowed table in Chain.processTx]
  C --> D[4. State change in processTx<br/>validate when apply=false, change state when apply=true]
  D --> E[5. Include any new state in the state root<br/>only when used, so old blocks keep their root]
  E --> F[6. Client builder in src/wallet/client.ts<br/>CLI command, MCP tool if useful, /mine UI if useful]
  F --> G[7. Read API in src/node/server.ts if needed]
  G --> H[8. Tests: in-memory, replay, role limits]
  H --> I[9. Docs: SPEC.md, this guide, USER_GUIDE.md]
```

Notes:

- `processTx(tx, height, timestamp, apply)` is called twice for every transaction: once with
  `apply = false` as a dry run when it enters the mempool, and once with `apply = true` when a block is
  built or applied. Both paths must return the same error for the same input.
- Root keys can sign everything. Decide deliberately whether `device` keys may sign the new type; `mining`
  keys should almost never get new powers.
- Follow the v0.6 pattern for new state: the extra part of the state root is only appended when that
  state is non-empty, so chains without the new transactions keep the exact old root (there is a test for
  this in `staking.test.ts`).

## Recipe: add a puzzle family

Puzzle families are the most welcome contribution. They live in `src/core/puzzle.ts`.

```ts
// A generator gets a deterministic random source and returns one puzzle.
const myFamily: Gen = (r) => {
  const a = r.int(10, 99), b = r.int(2, 9);
  return {
    kind: 'my-family',
    difficulty: 2,                       // 1–3: feeds points (10 × difficulty)
    prompt: `What is ${a} multiplied by ${b}, minus ${b}?`,
    answerFormat: 'a whole number',
    answer: String(a * b - b),           // normalised by normalizeAnswer
  };
};
```

Rules:

1. **Never** edit, reorder or extend `generatorsV1`. It is frozen: every replay re-grades old rounds with
   it, and `puzzle-v2.test.ts` checks 500 known seeds byte for byte.
2. Adding to the current version's list changes which puzzle every later round gets, so it is a
   consensus change. Add the family to a **new version** list (for example a `generatorsV3` that includes
   all of v2), with a new RNG domain label and a new activation round in `params.ts`.
3. Use only the `Rng` you are given, never `Math.random()` or the clock.
4. The answer must be exact and unambiguous after `normalizeAnswer` in `src/core/tx.ts` (lowercase, trimmed, single spaces,
   no trailing punctuation). Prefer numbers or single words.
5. Keep it cheap for an AI: a few hundred tokens of thinking, no web lookups.
6. Add tests: determinism, a sample of prompts, and that answers are what the prompt asks for.

## Recipe: add an API endpoint

1. Add the route in `src/node/server.ts`, in the right place in the request order (see
   [Node and API](11-node-and-api.md#request-handling-order)). Reads go before the 404 fallback.
2. Validate every path parameter with a strict regular expression.
3. Return JSON with `send(res, status, body)`. Never expose secrets (the node keystore, hub tokens other
   than the caller's own, the admin token).
4. If the website should use it, also add a proxied route in `website/server.ts` (with an input pattern
   and a cache time), because the standalone website only forwards listed routes.
5. Add a case to `test/integration.test.ts` if it matters to users.
6. Document it in [Node and API](11-node-and-api.md).

## Recipe: add an MCP tool

1. Add the tool in `src/wallet/mcp.ts` (local wallet) and/or `src/node/hub-mcp.ts` (hosted connector),
   with a zod input schema.
2. Give it a `title` and safety annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`).
   `mcp-annotations.test.ts` fails otherwise.
3. Anything that spends, moves coins or changes keys goes through the **approval** flow: the tool only
   creates a pending request and a human approves it with the CLI ([Wallets and clients](10-wallets-and-clients.md#the-approval-flow)).
4. Keep the tool name short and prefixed `cogito_`.

## Generated files

Some files in the repository are built from others. Rebuild them in the same pull request:

| You changed | Run | It updates |
| --- | --- | --- |
| `src/web/mine.ts` or `src/web/qr.ts` | `npm run build:web` | `src/node/public/mine.js`, `qr.js` |
| `docs/ROADMAP.md` | `npm run build:roadmap` | `src/node/public/roadmap.html` |
| `docs/PRIVACY.md` | `pandoc docs/PRIVACY.md -f gfm -t html5`, paste into `privacy.html` | `src/node/public/privacy.html` (a test checks the headings match) |
| `docs/WHITEPAPER.md` | `node scripts/whitepaper-pdf.cjs` | `docs/Cogita-Whitepaper.pdf` |
| `website/src/**` | `cd website && npm run build` | `website/dist/` (not committed; built on each server) |

## Documentation

When behaviour changes, update the docs in the same pull request:

- `docs/SPEC.md` for protocol rules and test vectors.
- This guide (`docs/guide/`) for how things work and fit together.
- `docs/USER_GUIDE.md` for anything a miner or wallet user does.
- `CHANGELOG.md` for every release.
