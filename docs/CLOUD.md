# Moving the Cogita testnet to Google Cloud

This guide moves the public testnet (cogitachain.com) from the Windows server to a Linux virtual machine on Google Cloud. The chain carries on where it is: blocks, balances, names, points, the faucet and the validator stay the same. Miners don't need to do anything.

On the new server, four things run as services that start by themselves after a reboot or a crash:

| Service | What it does |
|---|---|
| `cogito-node` | the validator: produces blocks, serves the API, the website, `/mine`, `/scan` and the hosted connector on `127.0.0.1:7777` |
| `cogito-bots` | the traffic bots: 5 bots, each making 40 random transfers a day, plus 3 stress bursts a day (see [DEPLOY.md](DEPLOY.md#traffic-bots-and-stress-tests-optional)) |
| `cogito-mining` | optional: your remote mining connector for claude.ai on the web and phone |
| `cloudflared` | your existing Cloudflare tunnel, which carries cogitachain.com to the node |

The server opens **no ports to the internet**. Visitors reach it only through the Cloudflare tunnel, the same way as today. You manage it through Google's browser SSH window, with one command: `sudo cogito …`.

**Time:** about 45 minutes. The public site is down only between step 5 and step 8, usually 15 to 30 minutes.
**Cost:** about US$25 to $35 a month for an e2-medium machine with a 50 GB disk (Google shows the price as you choose).

---

## Step 1. Create the virtual machine

1. Open https://console.cloud.google.com and choose your project at the top. If you don't have one, create one; billing must be on.
2. Menu ☰ → **Compute Engine** → **VM instances**. The first time, click **Enable** and wait a minute.
3. Click **Create instance**, then fill in:

| Setting | Choose |
|---|---|
| Name | `cogito` |
| Region | the one nearest your miners, e.g. `europe-west2` (London) or `us-central1` (Iowa). Any zone. |
| Machine configuration | **E2** → **e2-medium** (2 vCPU, 4 GB memory). If the export in step 5 says the chain is large, use **e2-standard-2** (8 GB). You can change it later. |
| OS and storage → **Change** | Operating system **Ubuntu**, version **Ubuntu 24.04 LTS (x86/64)**, boot disk type **Balanced persistent disk**, size **50 GB**. Click **Select**. |
| Data protection | tick **Back up your data** with a daily snapshot schedule (recommended: it backs up the whole disk, chain and keys included). |
| Networking → Firewall | leave **Allow HTTP traffic** and **Allow HTTPS traffic** **unticked**. The tunnel doesn't need them. |

4. Click **Create**. After about a minute the VM has a green tick.

## Step 2. Open a terminal on it

In the VM list, click **SSH** next to `cogito`. A browser window opens with a terminal (click **Authorize** if asked). Everything below marked *VM* is typed or pasted there; paste with Ctrl+V or right-click.

## Step 3. Install Cogita on the VM

*VM:*
```bash
curl -fsSL https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/cloud/setup.sh | sudo bash
```

It takes 3 to 5 minutes. It installs Node.js 24 (hardened signing), Git and cloudflared, puts the code in `/opt/cogito`, builds the home page, and sets up the services. It ends with **"Installed. The node waits for a chain."** The node does not start a chain of its own; it waits for yours.

It also creates `/etc/cogito/cogito.env` with a random password that encrypts the validator and faucet keys on this server. Save that password now in your password manager:

*VM:*
```bash
sudo grep COGITO_KEYS_PASSWORD /etc/cogito/cogito.env
```

## Step 4. Find your Cloudflare tunnel token

On a computer with a browser:

1. Open https://one.dash.cloudflare.com → **Networks** → **Tunnels**.
2. Click your tunnel (e.g. `cogito-testnet`) → **Edit** / **Configure**.
3. Under **Install and run a connector**, pick any operating system. Copy only the long token after `--token` in the command shown. Treat it as a password.
4. Leave the **Public Hostname** tab as it is (`cogitachain.com` and `www.cogitachain.com` → `HTTP` `127.0.0.1:7777`). The new server uses the same address.

## Step 5. Export the testnet from the Windows server

On the **Windows server**:

1. Get the export tool: open PowerShell and run the update command, which also restarts the testnet with the latest code:
   ```powershell
   irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1 | iex
   ```
2. In the `cogito` folder (`%USERPROFILE%\cogito`), **right-click `Export For Cloud.cmd` → Run as administrator**, then type `YES`. The downtime starts here. The export then:
   - stops the node, bots and remote mining, and switches off their start at log-in, so two validators never run at once;
   - stops and disables Cloudflare's tunnel service on Windows, so the tunnel sends no one to this computer any more;
   - packs the chain, the browser miners' hosted keys, the bots, your mining wallet and a plain copy of the validator and faucet keys into **`Desktop\cogito-cloud-export.tgz`**.
3. Note the **Validator** address it prints (`cog…`) and the recommended machine type.

> The `.tgz` file holds the plain validator and faucet keys. Anyone who has it can produce blocks and empty the faucet. Upload it only to your VM and delete it afterwards (step 9).

## Step 6. Upload the export to the VM

**Up to about 500 MB:** in the SSH window, click **⚙ (or ⋮) → Upload file**, choose `cogito-cloud-export.tgz` and wait for the upload to finish. It lands in your home folder.

**Larger, or if the upload stalls:** go through a private Cloud Storage bucket.
1. In the Google Cloud console: ☰ → **Cloud Storage** → **Buckets** → **Create**. Give it a name, e.g. `cogito-move-<something>`, pick the same region as the VM, keep **Enforce public access prevention** on, and click **Create**.
2. Open the bucket → **Upload** → **Upload files** → choose the `.tgz` file.
3. *VM:* `gcloud storage cp gs://cogito-move-<something>/cogito-cloud-export.tgz ~/`

Check the file arrived whole. *VM:* `sha256sum ~/cogito-cloud-export.tgz` must match the SHA-256 the export printed.

## Step 7. Load the chain and start the node

*VM:*
```bash
sudo cogito import ~/cogito-cloud-export.tgz
```

It unpacks the archive, starts the node, waits while the node loads and re-checks every block (a minute for a small chain, longer for a big one), and encrypts the keys with the password from step 3. Check:
- **Validator** must be the same address the Windows export printed;
- `chain: cogito-testnet-1 height #…` must show the height the Windows server had reached;
- `node keys are encrypted at rest (keys.protected.json)`.

If the addresses differ, stop here: `sudo systemctl stop cogito-node`, and ask for help before you connect the tunnel.

## Step 8. Connect cogitachain.com to the VM

*VM* (paste your token from step 4):
```bash
sudo cogito tunnel <token>
```

Within a minute, the tunnel's page in Cloudflare shows the new connector as **Healthy**. Check that only the VM is listed as a connector; if the Windows server still appears, stop its service there (`sc stop cloudflared` in an Administrator Command Prompt). Then open https://cogitachain.com/scan and watch the height go up every 8 seconds. **The site is back up.**

## Step 9. Switch the bots on and tidy up

*VM:*
```bash
sudo cogito bots on          # the traffic bots: daily transfers + 3 bursts a day
sudo cogito status           # everything at a glance
rm ~/cogito-cloud-export.tgz # the plain keys are now encrypted on the VM
```

Then:
- delete `cogito-cloud-export.tgz` from the Windows desktop and empty the Recycle Bin;
- delete the bucket from step 6, if you used one;
- **make an offline backup of the keys and chain**: *VM* `sudo cogito backup`, then **⚙ → Download file** for both paths it prints. Keep the keys file offline (USB stick or password manager), then delete both from the VM as it says.

Leave the Windows server's chain folder untouched for a week or two as a fallback, but **never start the testnet there again** while the VM runs: two validators with the same key would fork the chain.

## Step 10 (optional). Remote mining for claude.ai

*VM:*
```bash
sudo cogito mining on
```

If your Windows mining wallet came across in the export, it is reused. Otherwise it creates one: you choose a password and get 24 words to write down. It prints a private **connector URL**; add it in claude.ai → **Settings → Connectors → Add custom connector**. The URL changes when the VM restarts; `sudo cogito mining url` shows the current one.

---

## Everyday commands

| What | *VM:* command |
|---|---|
| Is everything running? Height, bots, disk, memory | `sudo cogito status` |
| Watch the logs live (Ctrl+C to leave) | `sudo cogito logs node`, `… logs bots`, `… logs tunnel`, `… logs mining` |
| Traffic bots on / off | `sudo cogito bots on`, `sudo cogito bots off` |
| One 60-second stress burst now, with a report | `sudo cogito bots burst` |
| Bot results | `/var/lib/cogito/bots/traffic.log` and `bursts.jsonl` (`sudo tail …`) |
| Update to the latest code (keeps the chain, keys and settings) | `sudo cogito update` |
| Offline backup of keys and chain | `sudo cogito backup` |
| Restart the node | `sudo systemctl restart cogito-node` |

Bot and node settings (`BOT_DAILY_TX`, `BOT_BURSTS`, `BURST_SECONDS`, `BURST_HELPERS`, and the spam limits in [DEPLOY.md](DEPLOY.md#spam-protection-node-settings)) go in `/etc/cogito/cogito.env`, one `NAME=value` per line: `sudo nano /etc/cogito/cogito.env`, then `sudo systemctl restart cogito-node cogito-bots`.

**What an update does.** It builds the new version in `/opt/cogito.next` while the node keeps running, starts it once beside the running node with an empty data folder, and only then puts it in place and restarts the node. If a build fails or the new version does not start, nothing is changed. The restart reloads the whole chain, so the site is down for about ten minutes; a change only to documents or tools needs no restart. The first build of the Dovetail and private-pool programs can take 30 minutes or more. Ubuntu is told not to restart the Cogita services by itself (`/etc/needrestart/conf.d/cogito.conf`).

## Where things are on the VM

| Path | What |
|---|---|
| `/opt/cogito` | the code (replaced by `cogito update`) |
| `/opt/cogito.next`, `/opt/cogito.previous` | a new version while it is built and tried, and the version before the last update (not needed by the node) |
| `/var/lib/cogito` | the chain (`blocks.jsonl`, or `blocks.slim` and `signatures/`), `genesis.json`, the encrypted keys `keys.protected.json`, `hub.json` (browser miners' hosted keys), `admin-token`, `bots/` |
| `/var/lib/cogito-wallet` | the remote mining wallet |
| `/etc/cogito/cogito.env` | settings and the keys password (readable by root only) |

Only the `cogito` system account and root can read the data folders.

## Disk and machine size

At December 2026 traffic the chain grows by about 1.9 GB a day as full blocks, or about 60 MB a day after the steps in [Keep the disk small](#keep-the-disk-small). Old blocks are read from the disk, not kept in memory. If `sudo cogito status` shows memory or disk getting full:

- **More memory:** stop the VM in the console, **Edit → Machine type** (e.g. e2-standard-2), start it. The setup gives Node 70% of memory; run `sudo cogito update` once after resizing so it picks up the new size.
- **More disk:** **Compute Engine → Disks → cogito → Edit**, raise the size, save. Ubuntu grows the file system by itself at the next reboot (`sudo reboot`).

## Keep the disk small

Signatures are most of the chain. This stores them apart and moves old ones to cheap storage. Every signature is still checked, and none are lost: [how it works](guide/05-blocks-and-consensus.md#storing-signatures-apart).

**1. Split the chain** (*VM*). The site is down for a few minutes. The original is kept.

```bash
sudo cogito shrink
```

When the site works again, free the space of the original: `sudo rm /var/lib/cogito/blocks.jsonl.original`.

**2. Make a private bucket** (*Cloud Shell*), in the same region as the VM. Pick your own bucket name.

```bash
gcloud storage buckets create gs://cogito-signatures-<something> --location us-central1 --default-storage-class STANDARD --uniform-bucket-level-access --public-access-prevention --retention-period 10y --soft-delete-duration 30d
```

With the retention period, Google refuses to delete or replace a file for ten years, whoever asks. You can still remove that rule as the project owner; files deleted after that can be brought back for 30 days.

**3. Let the VM add and read files there, but not change or delete them** (*Cloud Shell*).

```bash
SA=$(gcloud compute instances describe cogito --zone us-central1-a --format='value(serviceAccounts[0].email)')
for role in roles/storage.objectCreator roles/storage.objectViewer; do gcloud storage buckets add-iam-policy-binding gs://cogito-signatures-<something> --member "serviceAccount:$SA" --role $role; done
```

New VMs may only read storage until you change their access scope, which needs a stop:

```bash
gcloud compute instances stop cogito --zone us-central1-a
gcloud compute instances set-service-account cogito --zone us-central1-a --scopes storage-rw,logging-write,monitoring-write
gcloud compute instances start cogito --zone us-central1-a
```

**4. Switch the archive on** (*VM*). It then runs every day.

```bash
sudo cogito archive set gs://cogito-signatures-<something>
sudo cogito archive run 0
sudo cogito archive status
```

The `0` moves everything but the newest two files now, instead of waiting two days. A file is deleted from the VM only after its copy has the same checksum. The newest two files always stay, as does anything younger than two days. When a new validator needs old blocks, the node fetches the files it needs and keeps at most six of them.

**What if the archive is lost?** Balances, history and mining carry on: none of them need it. What would be gone is the proof, for a newcomer, that the oldest transactions were signed. The rules above stop accidents and a hacked VM. They do not help if the Google project itself is closed (for example over unpaid bills), so also keep a copy somewhere else, such as your own computer or another account:

```bash
gcloud storage rsync gs://cogito-signatures-<something>/signatures ./cogito-signatures
```

Every signature in a copy can be checked against the chain, so it does not matter where the copy was kept.

**To go back:** `sudo cogito archive restore`, then stop the node and run `compact-chain.ts --undo` ([guide](guide/13-running-a-node.md#storing-signatures-apart)). It needs disk space for the full chain. `cogito update` refuses a version that cannot read `blocks.slim`.

## If something goes wrong

| Symptom | Fix |
|---|---|
| `cogito-node` keeps restarting | `sudo cogito logs node`. "cannot decrypt" means the keys password in `/etc/cogito/cogito.env` doesn't match `keys.protected.json`: put the right password back (step 3). |
| cogitachain.com shows a Cloudflare 502/1033 error | the tunnel or the node is down: `sudo cogito status`, then `sudo cogito logs tunnel`. Check in Cloudflare that the connector is Healthy. |
| You need to go back to the Windows server | *VM:* `sudo systemctl disable --now cogito-node cogito-bots cloudflared`. On Windows: enable the "Cogito Testnet" task and the cloudflared service again, and run the setup command. Blocks made on the VM since the move are lost unless you copy the chain back (from `blocks.slim`, run `compact-chain.ts --undo` first). |
| You want a brand-new testnet instead | only if you are not moving one: `sudo cogito new-chain` |
