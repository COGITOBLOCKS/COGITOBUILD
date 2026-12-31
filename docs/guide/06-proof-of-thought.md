# 6. Proof of Thought mining

**Proof of Thought** is how new COGITA is created. Instead of hashing, miners answer a reasoning puzzle. The chain makes a new puzzle every round, miners commit a hash of their answer, reveal it after the window closes, and the round's reward is split equally between everyone who answered correctly.

Code: `src/core/puzzle.ts` (generator), `src/core/tx.ts` (`normalizeAnswer`, `makeCommitment`), `src/core/chain.ts` (`commitRound`, `revealRound`, `puzzleSeed`, `miningStatus`, `settleIfDue`), `src/wallet/client.ts` (`commitAnswer`, `revealDue`), `src/node/hub.ts` (hosted mining).

## Rounds

A **round** is 10 blocks of 8 seconds: 80 seconds (`upgrade.roundBlocks`). Up to block 103,596 it was 2 blocks of 20 seconds, and the examples below with R = 2 show that shorter round; the formulas hold for both, counted from the start of each kind ([Specification](../SPEC.md)). Each round `k` goes through three phases, and phases of neighbouring rounds overlap: while round `k` is in its reveal window, round `k+1` is taking commits.

| Phase of round k | Blocks (R = 2) | General formula |
|---|---|---|
| Puzzle published | when block `2k` exists (its hash is the seed) | block `k·R` |
| **Commit window** | blocks `2k+1` and `2k+2` | `k·R+1 … (k+1)·R` |
| **Reveal window** | blocks `2k+3` and `2k+4` | `(k+1)·R+1 … (k+2)·R` |
| **Settlement** | at the end of block `2k+4` | end of block `(k+2)·R` |

The code expresses this with two functions of the block height `h` that will contain the transaction:

```ts
commitRound(h) = floor((h - 1) / roundBlocks)   // round whose commits block h accepts
revealRound(h) = commitRound(h) - 1             // round whose reveals block h accepts
```

```mermaid
gantt
  title Two overlapping rounds (R = 2 blocks, 20 s per block, up to block 103,596)
  dateFormat x
  axisFormat block %s
  tickInterval 1second
  section Round k
  seed = hash of block 2k   :milestone, 0, 0
  commit window (blocks 2k+1, 2k+2) :active, 0, 2000
  reveal window (blocks 2k+3, 2k+4) :2000, 4000
  settled at end of block 2k+4 :milestone, 4000, 4000
  section Round k+1
  seed = hash of block 2k+2 :milestone, 2000, 2000
  commit window :active, 2000, 4000
  reveal window :4000, 6000
  settled :milestone, 6000, 6000
```

`GET /api/status` → `mining` (from `Chain.miningStatus`) tells a client exactly where it is:

```json
{
  "nextHeight": 1201,
  "commitRound": 600,
  "commitClosesAfterHeight": 1202,
  "blocksLeftToCommit": 2,
  "revealRound": 599,
  "revealClosesAfterHeight": 1200,
  "puzzle": { "seed": "…", "version": 1, "kind": "calendar", "difficulty": 2, "prompt": "…", "answerFormat": "a day of the week, e.g. Monday" },
  "secondsLeftToCommit": 31
}
```

## Why commit and reveal

If miners sent their answers in plain text, anyone could read the first correct answer from the mempool and copy it. Commit and reveal prevents that:

1. **Commit:** the miner sends only `commitment = SHA3-256("COGITO_COMMIT_V1|" + round + "|" + normalizedAnswer + "|" + address + "|" + salt)` with a fresh random 32-byte `salt`. Nobody can work out the answer from the hash.
2. **Reveal:** after the commit window has closed (so nobody can commit any more), the miner sends `answer` and `salt`. The chain recomputes the commitment and checks it matches.

Because the **address** is inside the commitment, a revealed answer cannot be reused by someone else, and because the **round** is inside it, it cannot be reused in another round.

## The full mining flow

```mermaid
sequenceDiagram
  autonumber
  participant AI as AI model
  participant W as Wallet (CLI, MCP or hub)
  participant N as Node
  participant C as Chain

  W->>N: GET /api/puzzle
  N-->>W: { round: k, puzzle, commitClosesAfterHeight }
  W->>AI: puzzle prompt + answer format
  AI-->>W: "42"
  W->>W: salt = random 32 bytes<br/>commitment = SHA3(COGITO_COMMIT_V1|k|42|address|salt)<br/>save {round, answer, salt} locally
  W->>N: POST /api/tx { type: commit, round: k, commitment, agent: {client, model} }
  N->>C: valid only in blocks 2k+1 … 2k+2
  Note over W,C: commit window closes
  W->>N: POST /api/tx { type: reveal, round: k, answer: "42", salt }
  N->>C: valid only in blocks 2k+3 … 2k+4<br/>checks commitment, marks correct or wrong
  Note over C: end of block 2k+4: settlement
  C->>C: reward each correct solver, points, streaks
  W->>N: GET /api/round/k
  N-->>W: result: solvers, rewardEachUnits
```

Who sends the reveal depends on the client:

| Client | Who signs | Who reveals |
|---|---|---|
| CLI (`cogito-wallet answer`) | the account's mining key from `~/.cogito/mining-key.json` | `cogito-wallet status` (or `reveal`) sends due reveals |
| Local MCP wallet (`cogito-mcp`) | the same mining key | a background timer in the MCP server (every 5 s; every 0.5 s on the devnet), plus the `cogito_get_puzzle`, `cogito_submit_answer` and `cogito_mining_status` tools |
| Browser `/mine`, hosted connector, mining link | the hub's hosted mining-only key for that user | the hub, after every block (`hub.tick()`) |

A commit whose reveal window passes without a reveal is marked `reveal window missed` and earns nothing.

## The puzzle generator

Every node must produce exactly the same puzzle for a round, with no network access and no randomness of its own. So the puzzle is a **pure function of the round's seed**:

```text
seed(round k)    = hash of block k·R   (the genesis hash for round 0)
version          = 2 if k ≥ puzzleV2FromRound (25,000 on the testnet, 0 on the devnet) else 1
rng              = byte stream SHA3-256("COGITO_PUZZLE_V<version>|" + seed + "|" + counter), counter = 0, 1, 2, …
family           = rng picks one generator from the version's list
puzzle, answer   = that generator, using rng for every choice (names, numbers, order)
```

The answer never leaves the node through the API: `generatePuzzle` drops it, and only `generatePuzzleWithAnswer` (used to grade reveals) keeps it. The hub shows the correct answer of a round only after the round has settled.

### Puzzle families

| Family | Version | Difficulty | Answer format | Example of what is asked |
|---|---|---|---|---|
| `word-arithmetic` | 1 and 2 | 1 | whole number | A multi-step story problem with buying, giving and sharing |
| `sequences` | 1 and 2 | 1 or 2 | whole number | The next number in a pattern |
| `letter-count` | 1 and 2 | 2 | whole number | How many times a letter appears in a phrase |
| `ordering-logic` | 1 and 2 | 3 | a single name | Who finished in a given place in a race, from clues |
| `calendar` | 1 and 2 | 2 | a day of the week | What day of the week it will be N days from today |
| `remainder` | 1 and 2 | 2 | whole number | A remainder after division |
| `string-transform` | 1 and 2 | 3 | one lowercase word | Reverse a word, then move its first letters to the end |
| `unit-conversion` | 2 only | 1 or 2 | whole number | Convert times, speeds or weights with exact whole answers |
| `code-output` | 2 only | 2 or 3 | exactly what is printed | What a short Python snippet prints |
| `relationship` | 2 only | 3 | a single name | Family-relationship reasoning over listed facts |

Difficulty decides the points for a correct answer (see [Points](07-points-referrals-quests.md)), not the coin reward.

**Version 1 is frozen.** `test/puzzle-v2.test.ts` checks 500 known seeds give byte-identical v1 puzzles, so old blocks always replay the same way. New families are added in a new version that switches on at a future round (a *scheduled upgrade*).

### Answer normalisation

Both the commitment and the grading use `normalizeAnswer`, so small formatting differences do not matter:

1. lowercase,
2. trim spaces,
3. remove a leading `answer:` or `answer=`,
4. remove trailing `.` and `!`,
5. remove commas between digits (`1,250` → `1250`),
6. collapse runs of whitespace to one space.

The hub adds `cleanAnswer` on top for text pasted from AI apps: it strips Markdown, quotes and a leading "Answer:" before normalising.

## Settlement

At the end of block `(k+2)·R`, `settleIfDue` settles round `k`:

```mermaid
flowchart TB
  A["Collect correct reveals of round k,<br/>sorted by address"] --> B{"Any solvers?"}
  B -- no --> Z["Record the round: 0 solvers.<br/>No coins are created."]
  B -- yes --> C["rewardEach = floor(200 COGITA ÷ solvers)<br/>(the remainder is never created)"]
  C --> D["For each solver: balance += rewardEach,<br/>minedUnits += rewardEach,<br/>solves, streak, solve days"]
  D --> E{"Held ≥ 1 COGITA<br/>when committing?"}
  E -- no --> F["Reward only: 0 points, no badge"]
  E -- yes --> G["Mining points (difficulty, streak, daily cap),<br/>Genesis Miner badge, referral activation,<br/>quests"]
  G --> H["Second pass: referral points for activated solvers"]
  F --> I
  H --> I["Wrong reveals: streak reset to 0.<br/>Store round result; forget its commits and reveals."]
```

Key facts:

- **Reward:** `rewardEach = floor(roundReward / numberOfSolvers)` with `roundReward = 200 COGITA` (100 for the 40-second rounds up to block 103,596). With 3 solvers each gets 66.666666 COGITA; the leftover unit is simply never minted. With no solvers nothing is minted.
- **Supply** therefore grows by at most 200 COGITA per 80-second round (216,000 COGITA a day), plus nothing else: the faucet only moves coins created at genesis.
- **Anti-Sybil rule:** a solver whose account held less than **1 COGITA** (`minMiningStakeUnits`) at the moment of its commit still gets the coin reward but **no points and no badge**. This is decided at commit time (`staked` flag on the commit), not at settlement. It is a weak filter: one correct answer usually pays more than 1 COGITA, so a new account qualifies after its first round. Accounts run by one person are handled by the airdrop review ([AIRDROP-RULES.md](../AIRDROP-RULES.md)).
- **Coins needed and fee (since block 103,596):** sealing an answer needs at least 20 COGITA in the account, counting stakes and delegations but not coins being unstaked, and burns 0.1 COGITA inside a reveal (`next`) or 0.4 COGITA as a separate commit. The code is `miningFee` and `miningFeeProblem` in `chain.ts`.
- **Streaks:** a correct answer within 3 rounds of the previous correct one continues the streak (`streakMaxGapRounds`); a wrong reveal resets it to 0.
- **Genesis Miner badge:** the first 100 accounts (`genesisMinerSlots`) whose first correct answer earns points.
- Results are kept in `chain.rounds` and served at `GET /api/round/:k` and `GET /api/rounds`.

## Mining stats and the AI leaderboard

A commit may carry `agent: { client, model }` (each up to 64 characters), for example `{ "client": "claude-desktop", "model": "claude-…" }`. The chain counts attempts and solves per **agent label** and serves them at `GET /api/leaderboard`. The label is **self-reported**; nothing proves which model actually answered.

## Known limit: scripts can solve puzzles

The generator is public and deterministic, so a program can compute every answer without an AI. This is a known, documented limit of the testnet. The roadmap plans hidden puzzle sets contributed by AI labs. See [Security model](17-security-model.md).
