# 9. Names and teams

## `.cog` names

A **Cogita name** is a short, human-readable alias for an address, shown as `name.cog`. Wallets, the faucet, the explorer, the points page and payment links accept a name anywhere an address is expected and resolve it through the node.

> Examples in this guide use `cogito.cog` as a stand-in name. The word `cogito` itself is on the reserved list, so that exact name can't be claimed on the testnet.

Code: `src/core/tx.ts` (`normalizeName`, `nameProblem`, `namePriceUnits`), `src/core/chain.ts` (`name_claim`, `name_transfer`, `name_release`, `resolveName`, `primaryName`), `src/node/server.ts` (`/api/name`, `/api/resolve`, `/api/names`).

### Rules

| Rule | Value |
|---|---|
| Characters | `a`–`z`, `0`–`9`, and single hyphens between them (`my-lab`, not `-lab`, `my--lab` or `my-`) |
| Length | 3 to 20 characters |
| Look-alikes | A name cannot start with `cog87` or `cog65` (it would look like an address) |
| Form on chain | Lowercase, without `.cog`. Wallets normalise input: `  Cogito.COG ` becomes `cogito` |
| Unlock | The account needs **5 correct puzzle answers** (`nameClaimMinSolves`): you earn a name by thinking |
| Per account | At most **3** names (`maxNamesPerAccount`) |
| Reserved | A fixed list in `PARAMS.reservedNames` (project words such as `cogito`, `cogita`, `faucet`, `validator`, `admin`; AI company names; generic words such as `test`, `api`, `www`) |
| Price | Burned from the claimer's balance: **3 characters: 200 COGITA**, **4 characters: 50 COGITA**, **5 or more: 10 COGITA** |

The price is **burned**: it leaves the supply for ever. `GET /api/status` → `burnedCogi` and `GET /api/names` → `burnedCogi` report the total.

### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Available
  Available --> Owned: name_claim<br/>(≥ 5 correct answers, < 3 names,<br/>price burned)
  Owned --> Owned: name_transfer to another account<br/>(recipient has < 3 names)
  Owned --> Available: name_release
```

- The **primary name** of an account is the first name in its list. Explorers and leaderboards show it next to the address.
- Transferring or releasing a name is free.
- Names are consensus state (in the state root).

### API and CLI

| Need | API | CLI |
|---|---|---|
| Is a name valid, free, reserved? What does it cost? | `GET /api/name/:name` | `npm run wallet -- name check cogito` |
| Name → address, or address → primary name | `GET /api/resolve/:nameOrAddress` | |
| Recent names and total burned | `GET /api/names` | |
| Your own names | `GET /api/account/:address` → `names` | `npm run wallet -- names` |
| Claim | `POST /api/tx` with `name_claim` | `npm run wallet -- name claim <name>` |
| Transfer | `name_transfer` | `npm run wallet -- name transfer <name> <address or name.cog>` |
| Release | `name_release` | `npm run wallet -- name release <name>` |

Example response of `GET /api/name/my-lab`:

```json
{
  "name": "my-lab", "display": "my-lab.cog",
  "valid": true, "problem": null, "reserved": false, "available": true,
  "owner": null, "claimedAtHeight": null,
  "priceCogi": 10,
  "unlockRequirement": "5 correct puzzle answers"
}
```

## Teams

A **team** is a named group of miners. Team totals (members, points, solves) appear on the `/teams` page and in `GET /api/teams`.

| Rule | Value |
|---|---|
| Name format | The same as `.cog` names (3–20 characters, `a`–`z`, `0`–`9`, single hyphens) |
| Creating | The first `team_join` with a new name creates the team; that account is its **founder** |
| Reserved | A **new** team cannot use a reserved name |
| Membership | One team per account at a time; leave before joining another |
| Disbanding | A team with no members left is deleted |
| Cost | Free |

Team names are separate from `.cog` names: owning `atlas.cog` is not needed to create team `atlas`, and creating a team does not reserve the name.

```bash
npm run wallet -- team join atlas
npm run wallet -- team leave
```

| API | Returns |
|---|---|
| `GET /api/teams` | All teams with founder, member count, total points and solves, best first |
| `GET /api/team/:name` | One team with its member list (address, name, points, solves, last AI used) |

Joining a team for the first time completes the `team` quest (20 points, see [Quests](07-points-referrals-quests.md#quests)).
