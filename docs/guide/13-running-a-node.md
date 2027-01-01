# 13. Running a node

This chapter shows every way to run Cogita Chain software that keeps a copy of the chain: a local
development chain, the main testnet node (the block producer), a follower, and a testnet validator node.
For the wallet and AI connectors, which do **not** keep a copy of the chain, see
[Wallets and clients](10-wallets-and-clients.md).

## Which setup do you need?

```mermaid
flowchart TD
  Q1{What do you want to do?}
  Q1 -->|Change the code and try it| DEV[Local devnet<br/>COGITO_DEV_FAST=1]
  Q1 -->|Help run the testnet and earn validator points| VAL[Testnet validator node<br/>one-command installer]
  Q1 -->|Serve your own copy of the API and pages| FOL[Follower node<br/>COGITO_PEER=https://cogitachain.com]
  Q1 -->|Run a whole separate test chain| MAIN[Main node / block producer<br/>Windows server, VPS or Docker]
```

| Setup | Produces blocks? | Holds the genesis keys? | Typical machine |
| --- | --- | --- | --- |
| Local devnet | Yes, every second | Yes (throwaway) | Your development machine |
| Main node | Yes, every 8 s | **Yes: the validator and faucet keys** | The Cogita server, a VPS or a container |
| Follower | No, checks and stores every block | No | Anything with Node.js 20+ |
| Validator node | No; it is a follower that also sends signed heartbeats | No; only a heartbeat-only node key | Any desktop or server that stays on |

## Prerequisites

| Need | Version | Why |
| --- | --- | --- |
| Node.js | 20 or newer (24 or newer recommended) | The code runs TypeScript directly with `tsx`. Node 24+ with OpenSSL 3.5+ signs with OpenSSL instead of pure JavaScript ([Cryptography](03-cryptography-and-keys.md)). |
| Git | any recent | To clone and update the code. |
| npm | ships with Node.js | To install packages. |
| Disk | about 40 MB per day of normal chain growth | Stress bursts fill blocks and add more. |
| Memory | about 200 MB | For the node process. |
| Rust | 1.99.1 or newer | To build the Dovetail and private-pool programs. From version 0.7.0 every node needs both: see [the January 2027 upgrade](../UPGRADE-2027-01.md). |

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD
cd COGITOBUILD
npm install
```

## 1. Local devnet (for development)

```bash
COGITO_DEV_FAST=1 COGITO_DATA=/tmp/cogito-dev npm run node
```

Windows PowerShell:

```powershell
$env:COGITO_DEV_FAST = '1'; $env:COGITO_DATA = "$env:TEMP\cogito-dev"; npm run node
```

What you get:

- A brand-new chain called `cogito-devnet` with **1-second blocks**, so a mining round takes about 4 seconds
  instead of 80.
- A 2-second faucet cooldown and puzzle v2 from round 0.
- A fresh genesis with throwaway validator and faucet keys in the data folder.
- The website and explorer at `http://localhost:7777`.

Use the same variable for the wallet so it signs for the devnet and talks to `http://localhost:7777`:

```bash
COGITO_DEV_FAST=1 COGITO_HOME=/tmp/cogito-dev-wallet npm run wallet -- create
COGITO_DEV_FAST=1 COGITO_HOME=/tmp/cogito-dev-wallet npm run wallet -- faucet
```

The devnet has its own chain id, so devnet transactions are rejected by the testnet and the other way
round, and a devnet node refuses to start on a testnet data folder. **Never set `COGITO_DEV_FAST` on a
public node.**

## 2. The main testnet node (block producer)

The node with no `COGITO_PEER` creates the genesis on first start and becomes the one validator that
produces blocks. The public testnet at `https://cogitachain.com` is such a node, running on the Cogita
server behind a named Cloudflare tunnel.

```mermaid
flowchart LR
  U[Users, browsers, AI connectors] -->|HTTPS| CF[Cloudflare<br/>cogitachain.com]
  CF -->|named tunnel cogito-testnet| T[cloudflared on the Cogita server]
  T -->|HTTP 127.0.0.1:7777| N[Cogita node<br/>COGITO_HOST=127.0.0.1]
  N --> D[(cogito-data<br/>chain, keys, hub)]
  F[Follower and validator nodes] -->|HTTPS, /api/*| CF
```

### Option A: Windows server (one command)

Open PowerShell (no administrator rights needed for most steps) and run:

```powershell
irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1 | iex
```

`scripts/windows/setup.ps1` does five things:

```mermaid
sequenceDiagram
  autonumber
  participant S as setup.ps1
  participant W as winget
  participant G as GitHub
  participant TS as Task Scheduler
  participant N as Node (start.ps1)
  S->>W: install Node.js LTS, Git, cloudflared (skip what exists)
  S->>G: clone or update the code in %USERPROFILE%\cogito, npm install
  S->>S: build the website (website/: npm ci, npm run build)
  S->>S: create %USERPROFILE%\cogito-data, save server-settings.json
  S->>S: powercfg: never sleep on mains power, lid close does nothing
  S->>TS: register task "Cogito Testnet" (at log-in), start it
  TS->>N: start.ps1 runs the node and the tunnel, restarts them if they stop
  S->>N: wait up to 60 s for /api/status and the public address
```

Getting a permanent address (otherwise you get a free `https://<random>.trycloudflare.com` address that
changes on every restart):

1. Cloudflare dashboard, **Zero Trust → Networks → Tunnels → Create a tunnel** (type *Cloudflared*).
2. Copy the tunnel token (treat it as a password).
3. Add public hostnames pointing to service type **HTTP**, URL `127.0.0.1:7777`.
4. Either install the tunnel as a Windows service with the command the dashboard shows and run setup with
   `-PublicUrl`, or let setup run the tunnel itself with `-TunnelToken`:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1))) -PublicUrl https://yourdomain
```

Both settings are remembered in `server-settings.json`, so running setup again later (which is also how
you update) keeps them.

Day-to-day commands, all in `%USERPROFILE%\cogito`:

| What | How |
| --- | --- |
| Status: height, live miners, mempool, signing backend, public address, recent log lines | `powershell -ExecutionPolicy Bypass -File scripts\windows\status.ps1` |
| Stop the node, the tunnel, traffic bots and remote mining (never touches Cloudflare's own service) | `powershell -ExecutionPolicy Bypass -File scripts\windows\stop.ps1` |
| Update | run the setup command again |
| Offline key backup | double-click `Backup Node Keys.cmd` and save the file to a USB stick |
| Mine from claude.ai on the web or phone through this server | double-click `Start Remote Mining.cmd` (writes the private connector URL to `cogito-data\connector-url.txt`) |
| Traffic bots on / off | `Start Traffic Bots.cmd` / `Stop Traffic Bots.cmd` |
| One stress burst now | `Run Stress Test Now.cmd` |

Log files in `%USERPROFILE%\cogito-data`: `node.log`, `node.err.log`, `tunnel.log`, `supervisor.log`,
`public-url.txt`, and `bots\traffic.log` while the bots run.

### Option B: a VPS with pm2

Any Ubuntu VPS with 1 GB of RAM works:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs git
git clone https://github.com/COGITOBLOCKS/COGITOBUILD cogito && cd cogito && npm install
sudo npm i -g pm2
COGITO_KEYS_PASSWORD='choose-a-long-password' pm2 start "npm run node" --name cogito && pm2 save && pm2 startup
```

Put Caddy or Cloudflare in front for HTTPS. Set `COGITO_KEYS_PASSWORD` so the validator and faucet keys are
encrypted at rest ([Configuration](12-configuration.md#node-key-protection)); without it they are stored
in plain text on Linux.

### Option C: Docker

```bash
docker build -t cogito .
docker run -d -p 7777:7777 -v cogito-data:/app/data --name cogito cogito
```

The image is `node:22-alpine`, runs `npx tsx src/node/server.ts`, and keeps the chain in the `/app/data`
volume. Add `-e COGITO_KEYS_PASSWORD=...` to encrypt the node keys.

### Protecting the main node's keys

The data folder holds the **validator key** (it signs every block) and the **faucet key** (it holds the
1,000,000 COGITA genesis allocation). Anyone with those seeds can produce blocks and drain the faucet.

- Keep the data folder outside the code folder (the setup scripts do this; `data/` is in `.gitignore`).
- Make an offline backup: `COGITO_DATA=<data> npx tsx src/tools/node-keys.ts export <file>`.
- On Windows the keys open only for the same user on the same computer, so the backup is what lets you
  move the node or survive a reinstall.

## 3. A follower node

A follower keeps a full, checked copy of the chain and serves the same API and pages, but never produces
blocks. Transactions and faucet requests it receives are forwarded to the peer.

```bash
COGITO_PEER=https://cogitachain.com COGITO_DATA=./follower-data COGITO_PORT=7787 npm run node
```

How it works (details in [Blocks and consensus](05-blocks-and-consensus.md)):

```mermaid
sequenceDiagram
  autonumber
  participant F as Follower
  participant P as Peer (cogitachain.com)
  F->>P: GET /api/genesis (first start only)
  F->>F: save genesis.json, check its hash
  loop every 3 seconds (pages of 200 until caught up)
    F->>P: GET /api/blocks/from/{height+1}?limit=200
    P-->>F: next blocks
    F->>F: applyBlock: check every rule, signature and state root
  end
  Note over F: A user sends a tx to the follower
  F->>P: POST /api/tx with x-forwarded-for: user's IP
  P-->>F: result, passed back to the user
```

If you forward users' IPs from a follower to your own main node, add the follower's IP to
`COGITO_TRUSTED_PROXIES` on the main node so it believes the forwarded address.

## Testnet validator node (Windows, macOS, Linux)

A testnet validator node is a follower plus a **node key** that can only sign heartbeats. Linked to your
validator account, it proves every 30 minutes that your validator is online, which is what earns
validator and delegation points ([Staking and validators](08-staking-and-validators.md)). Your 24 words
are never needed on the node.

### Step 1: install the node

| System | How |
| --- | --- |
| Windows | Download and double-click `https://cogitachain.com/downloads/cogita-validator-windows.cmd`. It runs `scripts/validator/setup-windows.ps1` from GitHub. |
| macOS and Linux | `curl -fsSL https://cogitachain.com/downloads/cogita-validator.sh \| bash` (this is `scripts/validator/setup.sh`) |

Both installers do the same steps, and running them again updates the node:

```mermaid
flowchart TD
  A[Check Node.js 20+ and Git<br/>Windows: install with winget<br/>macOS: install with Homebrew if missing] --> B[Clone or update the code<br/>~/cogita-validator]
  B --> C[npm install]
  C --> D[Create the data folder<br/>~/cogita-validator-data]
  D --> E{System}
  E -->|Windows| W[Task Scheduler task<br/>Cogita Validator Node, at log-in]
  E -->|macOS| M[launchd agent<br/>com.cogitachain.validator]
  E -->|Linux with systemd| L[systemd user service<br/>cogita-validator, linger enabled]
  E -->|neither| X[Background process now<br/>start-validator.sh for later]
  W --> R[Node runs: COGITO_PEER=https://cogitachain.com<br/>COGITO_HOST=127.0.0.1, COGITO_PORT=7787]
  M --> R
  L --> R
  X --> R
  R --> K[Wait for /api/node<br/>show the node key and save it in validator-node-key.txt]
```

The installer prints the **node key** (a long hex public key) and saves it in
`<data folder>/validator-node-key.txt`. The node key is safe to share: it can sign heartbeats and nothing
else.

On macOS, keep the computer awake (System Settings > Battery or Energy > prevent sleeping when the display
is off).

### Step 2: register and link

On `https://cogitachain.com/mine`, Validator tab, or with the wallet CLI:

```bash
npm run wallet -- validator register "My Validator" https://example.org   # locks 50,000 testnet COGITA
npm run wallet -- validator link <node key from validator-node-key.txt>
```

`validator link` adds the node key to your account as a key with role `mining`, label `validator node` and
no expiry. From then on the node sends a heartbeat whenever it is linked, your validator is active, its
copy of the chain is fresh (newest block under 2 minutes old) and at least 30 minutes have passed since the
last one.

```mermaid
sequenceDiagram
  autonumber
  participant N as Validator node
  participant P as cogitachain.com
  loop every 60 s
    N->>N: linked? validator active? tip < 120 s old? 30 min since last?
    alt all yes
      N->>N: sign validator_heartbeat (recent block height, node key)
      N->>P: POST /api/tx
      P-->>N: accepted, included in the next block
    end
  end
```

### Step 3: check it

```bash
curl http://127.0.0.1:7787/api/node
```

Look at `linkedAccount`, `validator` and `status` (for example `heartbeat sent at height 51234`). The
`/validators` page shows each validator's uptime for the day; 80% (39 of 48 heartbeats) is needed for
points.

Logs: `<data folder>/node.log`.

## Scheduled upgrades (no reset needed)

Some rule changes switch on at a fixed future round or block, so existing chain data keeps working. Update **before**
it:

```bash
git pull && npm install
cd website && npm ci && npm run build && cd ..   # the React home page
# restart the node (Windows server: run setup again)
```

| Change | Switches on | How to check |
| --- | --- | --- |
| Puzzle generator v2 | testnet round 25,000 | `curl <node>/api/status` and read `mining.commitRound` |
| 8-second blocks, 80-second rounds, mining fee, 20 COGITA to mine, validator limits, new state root | block 103,596 (reached 31 December 2026, 20:12 UTC) | `curl <node>/api/status` and read `height` and `upgrade` |

A node that keeps old code past that round grades new rounds with the old puzzles and computes a different
state, so after updating it cannot load that stretch of chain and must be reset.

For the 8-second blocks, a node on old code refuses the first new block (103,597) and stops following. Nothing is damaged:
update it and it continues from where it stopped.

### Dovetail and private transfers: two programs every node needs

Version 0.7.0 switches on Dovetail signature proofs, batched answers and the fee per byte after block 124,948 and private transfers after block 168,148 ([the January 2027 upgrade](../UPGRADE-2027-01.md)). Each needs a program built next to the node, from the pinned commit, or the node refuses to start. The validator installers build both. By hand:

```bash
cargo build --release --manifest-path native/dovetail/Cargo.toml   # signature proofs
cargo build --release --manifest-path native/private/Cargo.toml    # private transfers
```

Before a switch to signature proofs, `npx tsx src/tools/verify-proofs.ts` checks every proof in the saved chain again. Every miner runs the storage helper, `src/tools/storage-miner.ts`, before block 200,548 ([Shared storage rule](../STORAGE-RULE.md)).

The newest version checks incoming signatures on all cores (with OpenSSL on Node.js 24 or newer) and downloads blocks in about
half the bytes from a node that offers it. Neither changes a rule, so a node can update for them at any time.

## Repairing a damaged chain

If the node says it cannot load the saved chain, do not delete the data folder. Stop the node, copy the folder,
then rebuild the bad blocks from any node that has them:

```bash
npx tsx src/tools/repair-chain.ts --from https://<another node>
```

It keeps your good blocks, fetches the missing ones, checks every block, and leaves the old file next to the new
one. If anything does not check out it changes nothing. On the validator, always use `--from` when a follower
exists: a follower may hold newer blocks that must not be built a second time.

## Storing the chain in half the space

Optional. Stop the node, then:

```bash
npx tsx src/tools/compact-chain.ts          # blocks.jsonl -> blocks.cog
npx tsx src/tools/compact-chain.ts --undo   # and back
```

Nothing is lost: the tool compares every block with the original before it switches over, and keeps the original
as `blocks.jsonl.original` until you delete it. You need free space for the new file, about half the size of the
old one. Older versions of the node read only `blocks.jsonl`, so undo this before going back to one.

## Storing signatures apart

This makes the chain file about 30 times smaller. On a cloud server use `sudo cogito shrink`
([CLOUD.md](../CLOUD.md#keep-the-disk-small)). Elsewhere, stop the node, then:

```bash
npx tsx src/tools/compact-chain.ts --slim   # -> blocks.slim and signatures/
npx tsx src/tools/compact-chain.ts --undo   # and back (needs every signature file)
```

You can move older files out of `signatures/` to other storage. Always leave the newest two, and check each copy before
deleting a file: this node may hold the only one. Without them everything but the old signatures still works. To put
them back, copy the files into `signatures/`; no restart is needed.

Security is unchanged: every signature is checked before it is stored.
[How it works](05-blocks-and-consensus.md#storing-signatures-apart).

Versions before this one do not know `blocks.slim` and would start an empty chain, so run `--undo` before going back.
The repair tool does not work on `blocks.slim`: keep backups or disk snapshots.

## Resetting after a consensus change

When the rules change (pull requests and commits marked `[consensus]`), old chain data no longer loads and
the node says so on start-up. To reset:

```bash
# 1. stop the node (Ctrl+C, pm2 stop cogito, or stop.ps1 on Windows)
git pull && npm install
mv data data-old-$(date +%F)     # keep the old chain as a backup (Windows: ren data data-old)
npm run node                      # creates a new genesis, validator and faucet keys
```

```mermaid
flowchart LR
  A[Consensus change merged] --> B[Main node: stop, update,<br/>move old data away, start]
  B --> C[New genesis hash]
  C --> D[Followers and validator nodes:<br/>same steps, their genesis.json is from the old chain]
  C --> E[Users: update the wallet,<br/>run authorize-mining again]
  E --> F[Same 24 words and addresses,<br/>balances, names and points start over]
```

## Traffic bots (load testing)

`src/tools/traffic-bots.ts` runs on the **main node's own machine**. Five bots send random transfers to
each other all day, and three times a day they and their helper accounts push as many transfers as the
node accepts for 60 seconds, writing a report for each burst.

```bash
COGITO_DATA=./data npx tsx src/tools/traffic-bots.ts             # run forever
COGITO_DATA=./data npx tsx src/tools/traffic-bots.ts --burst-now # one burst, then exit
```

They fund themselves from the faucet key and use the node's operator token (`<data>/admin-token`) to skip
the per-IP limit; every other rule still applies. Output goes to `<data>/bots/`: `keys.json`,
`state.json`, `traffic.log` and `bursts.jsonl`. Never point them at somebody else's node. Tuning
variables are in [Configuration](12-configuration.md#traffic-bots).
