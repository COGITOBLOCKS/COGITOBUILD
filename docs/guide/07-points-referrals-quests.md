# 7. Points, referrals and quests (Season 1)

**Points** are a testnet score for Season 1. They are not a token; points earned through testnet activity count toward the mainnet COGITA airdrop. They are **derived state**: every node computes them identically from the blocks, but they never change a balance and are not in the state root. This chapter gives every formula exactly as `src/core/chain.ts` implements it, with worked examples.

All "per day" rules use the **UTC day** of the block timestamp.

## Where points come from

```mermaid
flowchart LR
  M["Mining points<br/>(correct answers)"] --> T["Total points"]
  R["Referral points<br/>(3 layers)"] --> T
  S["Staking points<br/>(daily)"] --> T
  V["Validator points<br/>and commission (daily)"] --> T
  Q["Quest points<br/>(once each)"] --> T
```

| Source | When credited | Daily cap |
|---|---|---|
| Mining | At round settlement, per correct answer | 1,000 |
| Referral | At round settlement, when someone you referred earns mining points | 500 |
| Staking | First block of each new UTC day, for the day that ended | 300 |
| Validator (uptime) and commission | First block of each new UTC day | none (fixed 100 + 10% commission) |
| Quests | When the quest's event happens (or later, once you have 5 correct answers) | none (each quest once) |

Every credit (and some "zero" events) is written to the account's **points ledger**, which the points page shows line by line. The ledger keeps the newest 1,000 entries per account; older entries are folded into running totals so the sums stay exact.

## Mining points

Given a correct answer by an account that held at least 1 COGITA when it committed:

```text
base        = 10 × difficulty                         (difficulty 1, 2 or 3 → 10, 20 or 30)
streakBonus = min(25, 5 × (streak − 1))               (streak counts this answer)
raw         = base + streakBonus
earned      = min(raw, 1000 − pointsAlreadyEarnedToday)
```

- **Streak:** this answer continues the streak if the previous correct answer was at most 3 rounds earlier (`streakMaxGapRounds`), otherwise the streak restarts at 1. A **wrong** reveal sets the streak to 0.
- **No stake, no points:** an account holding less than 1 COGITA at commit time gets the coin reward but 0 points (anti-Sybil). This only stops empty accounts; one person running several accounts is handled before the airdrop, where linked accounts count as one ([AIRDROP-RULES.md](../AIRDROP-RULES.md)).

**Example.** Difficulty-2 puzzle, fifth correct answer in a row, 960 points already today:

```text
base = 20, streakBonus = min(25, 5 × 4) = 20, raw = 40
earned = min(40, 1000 − 960) = 40
```

The sixth answer in a row on a difficulty-3 puzzle would be `raw = 30 + 25 = 55`, but only 0 points are left under the cap, so `earned = 0` (the ledger records `raw` and `capRoom` so the reason is visible).

## Referral points

An account can name the account that referred it with a `set_referrer` transaction (the `/mine?ref=name.cog` link does this for browser users). This builds a referral tree. When a referred account earns mining points, its referrers earn a share from a **separate pool**: the miner's own points are never reduced.

| Layer | Who | Share of the miner's mining points |
|---|---|---|
| 1 | the miner's referrer | 10% |
| 2 | that account's referrer | 5% |
| 3 | the next one up | 2% |

### Conditions

```mermaid
flowchart TB
  A["Miner earns mining points P > 0 this round"] --> B{"Miner activated?<br/>≥ 10 correct answers<br/>on ≥ 3 different days"}
  B -- no --> X["No referral points yet"]
  B -- yes --> C["For layer 1, 2, 3 up the tree"]
  C --> D{"Referrer solved a puzzle<br/>in the last 7 days?"}
  D -- no --> E["Nothing credited.<br/>Ledger: referral_missed<br/>(if it would have been ≥ 1 point)"]
  D -- yes --> F["Credit with carry and<br/>the 500/day cap"]
```

- **Activation:** a referred account counts only after **10 correct answers on 3 different days** (`referralActivationSolves`, `referralActivationDays`). The referrer then also completes the `invite` quest.
- **Active referrer:** a referrer earns only if it solved a puzzle itself within the last **7 days** (`referrerActiveWindowMs`).
- **Rules set by `set_referrer`:** it must be sent before the account's first correct answer, only once, never to yourself, only to an account that has sent at least one transaction, and never in a way that creates a cycle.

### The exact formula, with carry

Percentages of small numbers produce fractions. Instead of losing them, each referrer keeps a **carry** in hundredths of a point:

```text
hundredths = carryIn + P × percent
raw        = floor(hundredths / 100)
carryOut   = hundredths mod 100                        (kept for next time)
credited   = min(raw, 500 − referralPointsAlreadyEarnedToday)
```

The carry is one running number per referrer, shared across all its referees and layers.

**Example.** A layer-2 referrer (5%) with a carry of 60 hundredths; the miner earns 30 points:

```text
hundredths = 60 + 30 × 5 = 210 → raw = 2, carryOut = 10 → credited 2 points (if under the cap)
```

The referral calculation runs in a **second pass** after all solvers of the round are processed, so the result never depends on the order of solvers.

## Staking, validator and commission points

These are credited once a day; the full rules are in [Staking and validators](08-staking-and-validators.md#daily-staking-points). In short:

```text
eligible        = staked coins that were earned by mining (free or transferred coins do not count)
base            = floor(eligible COGITA / 100) × 1
loyalty         = +10% per full week the stake has been held, at most +50%
staking points  = floor(base × (100 + loyalty) / 100), 0 for a delegation whose validator had < 80% uptime that day
cap             = 300 per day across all of an account's stakes
validator       = 100 per day if the validator's uptime that day was ≥ 80%
commission      = 10% of each delegator's staking points through that validator (separate pool)
```

## Quests

Each quest pays once. The event can happen any time, but points are paid only once the account has **5 correct answers** (`questMinSolves`); events that happen earlier are remembered and paid as soon as the fifth answer arrives.

| Quest | Event | Points |
|---|---|---|
| `first_send` | First `transfer` to another account | 20 |
| `first_stake` | First `stake` (self-stake or delegation) | 50 |
| `delegate` | First delegation to a validator | 30 |
| `name` | First `.cog` name claimed | 50 |
| `team` | First `team_join` | 20 |
| `streak_week` | Correct answers on 7 different days | 100 |
| `invite` | Someone you referred becomes activated | 100 |
| `validator` | `validator_register` | 200 |

## Badges

| Badge | Rule |
|---|---|
| **Genesis Miner** | One of the first 100 accounts whose first correct answer earned points (so it held ≥ 1 COGITA). |

## Where to read points

| Need | API |
|---|---|
| Full report for one account: totals by source, today's caps and room left, next-answer value, referral tree, ledger | `GET /api/points/:address-or-name` |
| Profile with points, stakes, quests, team | `GET /api/profile/:address-or-name` |
| Top miners and AI models | `GET /api/leaderboard` |

The `/points` page and the profile page (`/u#cogito.cog`) show the same data. The exact constants used are returned in the report's `rules` field, so a client never has to hard-code them.
