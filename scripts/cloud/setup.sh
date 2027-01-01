#!/usr/bin/env bash
# Cogita testnet on a Linux cloud server (made for a Google Cloud VM with Ubuntu 24.04; any Ubuntu or
# Debian server works). Run it again at any time to update: it keeps your data, keys and settings.
#
#   curl -fsSL https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/cloud/setup.sh | sudo bash
#
# What it does:
#   1. installs Node.js 24 (its OpenSSL signs with hardened ML-DSA), Git and cloudflared
#   2. puts the code in /opt/cogito and builds the home page; the chain lives in /var/lib/cogito. An update is
#      built and tried in /opt/cogito.next while the node keeps running, and takes its place only when it works
#   3. writes /etc/cogito/cogito.env with a random password that encrypts the node keys at rest
#   4. installs systemd services: cogito-node, cogito-bots (traffic bots), cogito-mining (remote mining)
#      and the `cogito` command (status, import, tunnel, bots, mining, backup, update)
#
# It never starts a new chain by itself: the node only starts once the data folder holds a chain
# (`sudo cogito import <file>`), or after `sudo cogito new-chain` if you really want a fresh testnet.
# Options (environment): COGITO_BRANCH=<git branch> (default main), COGITO_REPO=<git url>.
set -euo pipefail

REPO="${COGITO_REPO:-https://github.com/COGITOBLOCKS/COGITOBUILD}"
BRANCH="${COGITO_BRANCH:-main}"
APP=/opt/cogito
NEXT=$APP.next         # an update is built here, beside the running version
PREVIOUS=$APP.previous # the version before the last update
DATA=/var/lib/cogito
WALLET=/var/lib/cogito-wallet
ETC=/etc/cogito
SVC_USER=cogito
NODE_URL=http://127.0.0.1:7777
TRIAL_PORT=7790

say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo: curl -fsSL <url> | sudo bash"; exit 1; }
command -v apt-get >/dev/null || { echo "This script needs Ubuntu or Debian (apt-get)."; exit 1; }
export DEBIAN_FRONTEND=noninteractive
# Ubuntu's needrestart restarts services after a package was installed. Only an update may restart these: a
# restart reloads the whole chain, and in the middle of an update it would start a version that is not ready.
export NEEDRESTART_SUSPEND=1
install -d -m 0755 /etc/needrestart/conf.d
echo '$nrconf{override_rc}{qr(^cogito-)} = 0;' > /etc/needrestart/conf.d/cogito.conf

say "1/5 System packages"
apt-get update -qq
apt-get install -y -qq ca-certificates curl git gnupg tar gzip jq >/dev/null
node_major=$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/' || echo 0)
if [ "${node_major:-0}" -lt 24 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
if ! command -v cloudflared >/dev/null; then
  install -d -m 0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq && apt-get install -y -qq cloudflared >/dev/null
fi
echo "node $(node -v), $(cloudflared --version 2>&1 | head -1)"

say "2/5 Service account and folders"
id "$SVC_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/$SVC_USER --shell /usr/sbin/nologin "$SVC_USER"
install -d -m 0700 -o "$SVC_USER" -g "$SVC_USER" "$DATA" "$WALLET"
install -d -m 0755 "$ETC"

# The node keeps the whole chain in memory: a swap file absorbs peaks on small machines.
mem_total_mb=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)
if [ "$mem_total_mb" -lt 8000 ] && [ -z "$(swapon --show=NAME --noheadings)" ] && [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile \
    && echo '/swapfile none swap sw 0 0' >> /etc/fstab && echo "added a 2 GB swap file"
fi

say "3/5 Code ($BRANCH) and the home page"
as_svc() { runuser -u "$SVC_USER" -- env HOME=/home/$SVC_USER "$@"; }
# The code belongs to the service account; git runs as that account too (git refuses repos owned by others).
# The last versions of the two programs are copied along, so cargo builds only what changed.
NODE_PARTS="src/core src/node native package.json package-lock.json website"
DOVETAIL=native/dovetail/target/release/cogita-dovetail
PRIVATE=native/private/target/release/cogita-private
code_changed=1
rm -rf "$NEXT"
if [ -d "$APP/.git" ]; then
  chown -R "$SVC_USER:$SVC_USER" "$APP"
  as_svc git -C "$APP" fetch -q --depth 1 origin "$BRANCH"
  # A version that does not know blocks.slim would find no chain and start a new one.
  if [ -f "$DATA/blocks.slim" ] && ! as_svc git -C "$APP" cat-file -e FETCH_HEAD:src/node/slim-file.ts 2>/dev/null; then
    echo "That version cannot read blocks.slim. Nothing was changed. Convert back first: docs/CLOUD.md, \"Keep the disk small\"."; exit 1
  fi
  if [ "$(head -c 7 "$DATA/blocks.slim" 2>/dev/null)" = COGSLM2 ] && ! as_svc git -C "$APP" cat-file -e FETCH_HEAD:src/node/intern.ts 2>/dev/null; then
    echo "That version cannot read this blocks.slim. Nothing was changed. Put blocks.slim.original back, or convert back first: docs/CLOUD.md, \"Keep the disk small\"."; exit 1
  fi
  # Restarting the node means reloading and re-checking the whole chain (many minutes on a big chain), so an
  # update restarts it only when something it runs has changed. Tools (traffic bots, reports, key tools) are
  # separate programs. COGITO_RESTART=1 forces a restart.
  if as_svc git -C "$APP" diff --quiet HEAD FETCH_HEAD -- $NODE_PARTS && [ -f "$APP/website/dist/index.html" ] && [ -x "$APP/$DOVETAIL" ] && [ -x "$APP/$PRIVATE" ]; then
    code_changed=0
    as_svc git -C "$APP" reset -q --hard FETCH_HEAD
  else
    install -d -m 0755 -o "$SVC_USER" -g "$SVC_USER" "$NEXT"
    as_svc cp -a "$APP/.git" "$NEXT/.git"
    as_svc git -C "$NEXT" reset -q --hard FETCH_HEAD
    for p in dovetail private; do
      if [ -d "$APP/native/$p/target" ] && [ -d "$NEXT/native/$p" ]; then as_svc cp -a "$APP/native/$p/target" "$NEXT/native/$p/target"; fi
    done
  fi
else
  install -d -m 0755 -o "$SVC_USER" -g "$SVC_USER" "$NEXT"
  as_svc git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$NEXT"
fi

if [ "$code_changed" = 1 ]; then
  ( cd "$NEXT" && as_svc npm ci --no-audit --no-fund --loglevel=error )
  # The Dovetail and private-pool programs: from version 0.7.0 the node does not start without them.
  command -v cc >/dev/null || apt-get install -y -qq build-essential >/dev/null
  if ! as_svc bash -lc 'command -v cargo >/dev/null || [ -x "$HOME/.cargo/bin/cargo" ]'; then
    as_svc bash -lc "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal"
  fi
  echo "building the Dovetail and private-pool programs (30 minutes or more the first time; the node keeps running)"
  ( cd "$NEXT" && as_svc nice -n 15 bash -lc 'export PATH="$HOME/.cargo/bin:$PATH"; cargo build -q --release --manifest-path native/dovetail/Cargo.toml && cargo build -q --release --manifest-path native/private/Cargo.toml' )
  ( cd "$NEXT/website" && as_svc npm ci --no-audit --no-fund --loglevel=error && as_svc npm run build --silent )

  # Try the new version before it replaces the old one: a second node with an empty data folder of its own
  # follows the running one. It must come up and answer. Skipped when no node is running here to follow.
  if curl -fs -m 10 "$NODE_URL/api/status" >/dev/null; then
    echo "trying the new version beside the running one"
    trial=$(as_svc mktemp -d)
    ( cd "$NEXT" && exec runuser -u "$SVC_USER" -- env HOME=/home/$SVC_USER COGITO_DATA="$trial" COGITO_PEER="$NODE_URL" COGITO_HOST=127.0.0.1 COGITO_PORT="$TRIAL_PORT" \
        timeout -k 5 180 node node_modules/tsx/dist/cli.mjs src/node/server.ts ) > "$trial.log" 2>&1 &
    trial_pid=$!
    works=0
    for _ in $(seq 1 60); do
      if curl -fs -m 5 "http://127.0.0.1:$TRIAL_PORT/api/status" >/dev/null; then works=1; break; fi
      kill -0 "$trial_pid" 2>/dev/null || break
      sleep 2
    done
    kill "$trial_pid" 2>/dev/null || true
    wait "$trial_pid" 2>/dev/null || true
    if [ "$works" = 0 ]; then
      echo "The new version does not start, so nothing was changed: the old one keeps running. Its last words:"; tail -n 15 "$trial.log"
      rm -rf "$trial" "$trial.log"; exit 1
    fi
    rm -rf "$trial" "$trial.log"
  fi
fi

config_before=$({ cat "$ETC/cogito.env" /etc/systemd/system/cogito-*.service 2>/dev/null || true; } | sha256sum)

say "4/5 Settings ($ETC/cogito.env)"
mem_mb=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)
heap_mb=$(( mem_mb * 70 / 100 ))   # the whole chain is held in memory
if [ ! -f "$ETC/cogito.env" ]; then
  umask 077
  cat > "$ETC/cogito.env" <<ENV
# Cogita node settings. Read by the systemd services (root-only file).
COGITO_DATA=$DATA
COGITO_HOST=127.0.0.1
COGITO_PORT=7777
# Encrypts the validator and faucet keys at rest (keys.protected.json). Keep a copy in a password manager:
# without it, keys.protected.json cannot be opened (your offline keys backup still can).
COGITO_KEYS_PASSWORD=$(openssl rand -hex 24)
NODE_OPTIONS=--max-old-space-size=$heap_mb
ENV
  umask 022
  echo "new settings written; the keys password is in $ETC/cogito.env"
else
  sed -i -E "s/^NODE_OPTIONS=--max-old-space-size=[0-9]+$/NODE_OPTIONS=--max-old-space-size=$heap_mb/" "$ETC/cogito.env"
  echo "kept existing settings"
fi
chmod 600 "$ETC/cogito.env"

say "5/5 Services"
common="User=$SVC_USER
Group=$SVC_USER
WorkingDirectory=$APP
EnvironmentFile=$ETC/cogito.env
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full"

cat > /etc/systemd/system/cogito-node.service <<UNIT
[Unit]
Description=Cogita testnet node (validator, API and website on 127.0.0.1:7777)
After=network-online.target
Wants=network-online.target
# Never start on an empty data folder: that would create a brand-new chain.
ConditionPathExists=|$DATA/genesis.json
ConditionPathExists=|$DATA/allow-new-chain

[Service]
$common
ExecStart=/usr/bin/node node_modules/tsx/dist/cli.mjs src/node/server.ts
Restart=always
RestartSec=5
TimeoutStopSec=30
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/cogito-bots.service <<UNIT
[Unit]
Description=Cogita traffic bots (daily transfers between 5 bots + 3 stress bursts a day)
After=cogito-node.service
Requires=cogito-node.service

[Service]
$common
ExecStart=/usr/bin/node node_modules/tsx/dist/cli.mjs src/tools/traffic-bots.ts
Restart=always
RestartSec=60

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/cogito-mining.service <<UNIT
[Unit]
Description=Cogita remote mining connector (MCP wallet on 127.0.0.1:8787)
After=cogito-node.service

[Service]
$common
Environment=COGITO_HOME=$WALLET
Environment=COGITO_NODE=http://127.0.0.1:7777
ExecStart=/usr/bin/node bin/cogito-mcp.mjs --http
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/cogito-mining-tunnel.service <<UNIT
[Unit]
Description=Cloudflare quick tunnel for the remote mining connector
After=cogito-mining.service
BindsTo=cogito-mining.service

[Service]
User=$SVC_USER
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate --metrics 127.0.0.1:47778 --url http://127.0.0.1:8787
Restart=always
RestartSec=10

[Install]
WantedBy=cogito-mining.service
UNIT

# Everything is ready: the new version takes the place of the old one.
if [ "$code_changed" = 1 ]; then
  rm -rf "$PREVIOUS"
  if [ -d "$APP" ]; then mv "$APP" "$PREVIOUS"; fi
  mv "$NEXT" "$APP"
fi
echo "code at $(as_svc git -C "$APP" log -1 --format='%h %s')"
ln -sf "$APP/scripts/cloud/cogito.sh" /usr/local/bin/cogito
chmod +x "$APP/scripts/cloud/cogito.sh"
systemctl daemon-reload
systemctl enable -q cogito-node.service

config_after=$({ cat "$ETC/cogito.env" /etc/systemd/system/cogito-*.service 2>/dev/null || true; } | sha256sum)
if [ -f "$DATA/genesis.json" ]; then
  if [ "$code_changed" = 1 ] || [ "$config_before" != "$config_after" ] || [ "${COGITO_RESTART:-0}" = 1 ] || ! systemctl is-active --quiet cogito-node; then
    systemctl restart cogito-node.service
    for s in cogito-bots cogito-mining; do systemctl is-enabled -q "$s" 2>/dev/null && systemctl restart "$s" || true; done
    say "Updated and restarted. The site is back once the node has reloaded the chain. Check with: sudo cogito status"
  else
    # The bots and remote mining restart in seconds and may run changed tools.
    for s in cogito-bots cogito-mining; do systemctl is-enabled -q "$s" 2>/dev/null && systemctl restart "$s" || true; done
    say "Updated. The node's code and settings are unchanged, so it keeps running (no downtime)."
  fi
else
  say "Installed. The node waits for a chain."
  echo "  Move your current chain here:  sudo cogito import ~/cogito-cloud-export.tgz"
  echo "  (or, only for a brand-new testnet: sudo cogito new-chain)"
  echo "  Guide: $APP/docs/CLOUD.md"
fi
