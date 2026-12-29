# 8. Staking and validators

Version 0.6 added **staking**, **delegation**, **testnet validators** and **heartbeats**. On the testnet these features lock real (testnet) coins and earn Season 1 points. They do not yet decide who produces blocks: block production stays with the single genesis validator until multi-validator consensus ships (see [Blocks, consensus and state](05-blocks-and-consensus.md)).

Code: `src/core/chain.ts` (`stake`, `unstake`, `validator_register`, `validator_exit`, `heartbeat` in `processTx`; `endOfBlock`; `dailyStakingCredits`; `uptimePercent`), `src/node/server.ts` (follower heartbeats), `src/wallet/client.ts` and `cli.ts` (commands).

## Concepts

| Term | Meaning |
|---|---|
| **Self-stake** | Coins an account locks for itself (`stake` without `validator`). |
| **Delegation** | Coins an account locks with a validator (`stake` with `validator`). The coins stay owned by the delegator. |
| **Unbonding** | After `unstake` (or `validator_exit`), coins wait **7 days** before returning to the balance. |
| **Validator bond** | The **50,000 COGITA** locked by `validator_register`. |
| **Heartbeat** | A transaction signed by a validator's node every 30 minutes that names a recent block. It proves the node is online **and** synced. |
| **Uptime** | Heartbeats on a UTC day ÷ 48, as a whole percent, at most 100%. |

Locked coins (stakes, delegations, bonds, unbonding) leave the balance but still exist: total supply never changes when you stake or unstake (`staking` test).

## Staking and unstaking

```mermaid
stateDiagram-v2
  [*] --> Balance
  Balance --> Staked: stake (≥ 1 COGITA)
  Balance --> Delegated: stake with validator (≥ 1 COGITA,<br/>validator must be active)
  Staked --> Unbonding: unstake
  Delegated --> Unbonding: unstake with validator
  Unbonding --> Balance: 7 days later, at the first<br/>block whose time ≥ releaseAt
```

- `stake { amount, validator? }`: amount ≥ 1 COGITA and ≤ balance. If `validator` is given it must be a registered, active validator.
- `unstake { amount, validator? }`: amount ≥ 1 COGITA and ≤ what is staked there. It creates an **unbonding entry** `{ owner, units, releaseAt = block time + 7 days, source }`.
- At the start of every block's end-of-block work, every entry whose `releaseAt` is at or before the block time is paid back to its owner's balance.
- If a validator exits, its delegators' coins stay delegated (and stop earning points) until each delegator unstakes.

CLI:

```bash
npm run wallet -- stake 100                    # self-stake 100 COGITA
npm run wallet -- delegate cogito.cog 250      # delegate to a validator (address or name)
npm run wallet -- unstake 40
npm run wallet -- undelegate cogito.cog 250
npm run wallet -- staking                      # your stakes, delegations, unbonding and staking points
npm run wallet -- validators                   # validator list with uptime
```

## Becoming a testnet validator

A testnet validator has two parts: an **account** that holds the bond, and a **node** (a follower) that proves uptime.

```mermaid
sequenceDiagram
  autonumber
  participant O as Operator (CLI wallet)
  participant N as Operator's node (follower)
  participant V as Main validator node
  participant C as Chain

  O->>V: validator register "My Node" https://example.org
  V->>C: validator_register: lock 50,000 COGITA bond
  O->>N: install with scripts/validator (Windows, Mac or Linux)
  N->>N: first start: create validator-node-key.json<br/>(a mining-role key) and validator-node-key.txt
  O->>O: copy the public key from validator-node-key.txt
  O->>V: validator link <public key>
  V->>C: key_add role=mining, label "validator node"<br/>(the node key now belongs to the account)
  loop every 60 s the node checks, at most one heartbeat per 30 min
    N->>N: linked? account an active validator?<br/>own tip less than 120 s old?
    N->>V: POST /api/tx heartbeat {height: tip, hash: tipHash}<br/>signed by the node key for the account
    V->>C: valid if the block is one of the last 30 (75 from block 103,596)<br/>and ≥ 25 min since the last heartbeat
  end
```

Why the node key has the **mining** role: a mining key can sign `heartbeat` (and `commit`, `reveal`, removing itself) but can never move coins, so a stolen node key cannot touch the bond.

### Registration rules

- Balance ≥ 50,000 COGITA (`validatorBondUnits`).
- `moniker`: 3–32 characters of letters, digits, spaces, dots, dashes or underscores, no leading or trailing spaces.
- `website` (optional): an `https://` address up to 100 characters.
- An account can register **once**. After `validator_exit` it cannot register again (`this account was a validator before: use a new account to register again`).
- Only the root key may register or exit.

### Heartbeat rules

- The account must be an active validator.
- `height` must be one of the **30 blocks** (75 from block 103,596) before the block that includes the heartbeat (`heartbeatMaxAgeBlocks`), and `hash` must be that block's hash on this chain. A node on another chain, or one that is far behind, cannot produce a valid heartbeat.
- At most one heartbeat every **25 minutes** (`heartbeatMinIntervalMs`); the node aims for one every 30 minutes, so 48 a day gives 100% uptime.
- Heartbeat counts are kept per UTC day for the last 35 days.

### Exiting

`validator exit` (`validator_exit`) marks the validator `exited`, moves the bond into unbonding (released after 7 days), and records `exitedAtHeight`.

### Checking a validator node

On the node itself, `GET /api/node` shows its key, linked account, validator record, last heartbeat and last result, for example `heartbeat sent at height 51234` or `node key not linked to an account yet`. Network-wide, `GET /api/validators` lists every validator with its rules and uptime, and the `/validators` page shows it.

## Daily staking points

At the first block of each new UTC day, `dailyStakingCredits` credits the day that just ended. It is derived state (points only; no balance changes).

```mermaid
flowchart TB
  A["For each staker (sorted by address)"] --> B["parts = self-stake, then delegations sorted by validator"]
  B --> C["eligibleLeft = min(total staked, coins this account has mined)"]
  C --> D["For each part:<br/>eligible = min(part, eligibleLeft)<br/>base = floor(eligible / 100 COGITA) × 1<br/>loyalty = min(50, 10 × full weeks held) %<br/>raw = floor(base × (100 + loyalty) / 100)"]
  D --> E{"Delegation and validator<br/>uptime that day < 80%?"}
  E -- yes --> F["raw = 0"]
  E -- no --> G["points = min(raw, 300 − already credited today)"]
  F --> G
  G --> H["Commission: 10% of a delegator's points<br/>go to the validator (separate pool)"]
  H --> I["Each active validator: +100 if its uptime ≥ 80%,<br/>then its commissions"]
```

Rules worth knowing:

- **Only mined coins count.** `eligible` is limited by the coins the account received as mining rewards (`minedUnits`). Faucet coins and coins received by transfer earn no staking points, so they cannot be farmed.
- **Loyalty** counts full weeks since the stake record's `since` time (set when it went from 0 to non-zero).
- **Cap:** 300 staking points per account per day, across all its stakes.
- **Commission** does not reduce the delegator's points; it comes from a separate pool.
- **Validator points** need ≥ 80% uptime that day (at least 39 heartbeats).

**Example.** An account mined 1,200 COGITA, self-stakes 500 for 3 full weeks, and delegates 800 to a validator with 90% uptime for 1 week:

```text
eligibleLeft = min(1,300, 1,200) = 1,200
self-stake:  eligible 500 → base 5, loyalty 30% → raw floor(5 × 1.3) = 6 → 6 points
delegation:  eligible 700 → base 7, loyalty 10% → raw floor(7 × 1.1) = 7 → 7 points
validator commission from this delegator: floor(7 × 10 / 100) = 0
```

## Silent validators and the limit of 20

From block 103,596:

- **A validator that sends no heartbeat for 21,600 blocks (2 days) is removed.** Counting starts at block 103,596 at the earliest, so nobody is removed for silence before it. It counts blocks, not hours: if the chain pauses, nobody is removed for that.
- **Everyone gets the coins back.** Delegations return to their owners' balances at once. The bond returns to the validator after the usual 7 days.
- **It may come back.** An account removed this way can register again with a new 50,000 COGITA bond. One that left with `validator_exit` still cannot.
- **At most 20 validators are active.** `validator_register` is refused while all places are taken. Validators already registered keep their place.

The code is `removeSilentValidators` in `chain.ts`.

## Parameters

| Parameter | Value |
|---|---|
| `minStakeUnits` | 1 COGITA |
| `validatorBondUnits` | 50,000 COGITA |
| `unbondingMs` | 7 days |
| `heartbeatMinIntervalMs` | 25 minutes |
| `heartbeatsPerDay` | 48 |
| `heartbeatMaxAgeBlocks` | 30; 75 from block 103,596 |
| `upgrade.maxValidators` | 20 active, from block 103,596 |
| `upgrade.validatorMaxSilentBlocks` | 21,600 (2 days of 8 s blocks), from block 103,596 |
| `stakingPointsPer100` | 1 |
| `stakingLoyaltyPercentPerWeek` / `stakingLoyaltyMaxPercent` | 10% / 50% |
| `stakingDailyCap` | 300 |
| `validatorMinUptimePercent` | 80 |
| `validatorDailyPoints` | 100 |
| `validatorCommissionPercent` | 10 |
| `validatorMonikerMax` | 32 |

Installing and running the validator node itself is covered in [Running a node](13-running-a-node.md#testnet-validator-node-windows-macos-linux).
