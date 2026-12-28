#!/usr/bin/env bash
# `cogito`: everyday commands for the Cogita testnet on a cloud server (installed by scripts/cloud/setup.sh).
# Guide: docs/CLOUD.md
set -euo pipefail

APP=${COGITO_APP:-/opt/cogito}
DATA=${COGITO_DATA_DIR:-/var/lib/cogito}
WALLET=${COGITO_WALLET_DIR:-/var/lib/cogito-wallet}
ETC=${COGITO_ETC:-/etc/cogito}
SVC_USER=cogito
NODE_URL=http://127.0.0.1:7777

usage() {
  cat <<'TXT'
Usage: sudo cogito <command>

  status                 is everything running? height, signing, bots, tunnel
  logs [node|bots|mining|tunnel]   follow a service's log (Ctrl+C to stop)
  import <file.tgz> [--replace]    load the chain exported from the Windows server, then start the node
  tunnel <token>         connect this server to your named Cloudflare tunnel (cogitachain.com)
  bots on|off|burst      traffic bots: switch on, switch off, or run one 60-second stress burst now
  mining on|off|url      remote mining connector for claude.ai web and phone, and its private URL
  backup [folder]        plain keys backup + full chain archive (default: your home folder)
  sybil-report           group point earners that look like one operator (for airdrop review)
  rotate-password        new random keys password; re-encrypts the node keys (no restart, no downtime)
  update                 latest code from GitHub, rebuild, restart (keeps data, keys and settings)
  new-chain              start a BRAND-NEW testnet here (only when you are not moving an existing one)
TXT
}

need_root() { [ "$(id -u)" -eq 0 ] || { echo "Run it with sudo: sudo cogito $*"; exit 1; }; }
as_svc() { runuser -u "$SVC_USER" -- env HOME=/home/$SVC_USER "$@"; }
# Run a repo tool as the service user with the node's settings (keys password, data folder).
# The keys password reaches the tool through its environment only: never on a command line, where `ps`
# shows it to anyone logged in.
tool() { ( set -a; . "$ETC/cogito.env"; COGITO_DATA="$DATA"; set +a; cd "$APP"; as_svc node node_modules/tsx/dist/cli.mjs "$@" ); }
# For tools that only read the chain: no keys password at all.
tool_public() { ( cd "$APP"; export COGITO_DATA="$DATA"; as_svc node node_modules/tsx/dist/cli.mjs "$@" ); }
active() { systemctl is-active --quiet "$1" && echo running || echo stopped; }

wait_for_node() {
  local limit=${1:-1800} t=0
  echo -n "waiting for the node to load and verify the chain"
  until curl -fs "$NODE_URL/api/status" >/dev/null 2>&1; do
    if ! systemctl is-active --quiet cogito-node && [ "$(systemctl show -p NRestarts --value cogito-node)" -gt 3 ]; then
      echo; echo "The node keeps failing. Last log lines:"; journalctl -u cogito-node -n 30 --no-pager; exit 1
    fi
    sleep 5; t=$((t + 5)); echo -n "."
    [ $t -ge "$limit" ] && { echo; echo "Still not up after ${limit}s; watch it with: sudo cogito logs node"; exit 1; }
  done
  echo " up"
}

cmd_status() {
  echo "node:     $(active cogito-node)   bots: $(active cogito-bots)   mining: $(active cogito-mining)   tunnel: $(active cloudflared)"
  if s=$(curl -fs "$NODE_URL/api/status" 2>/dev/null); then
    echo "$s" | jq -r '"chain:    \(.chainId)  height #\(.height)  round \(.mining.commitRound)\nsigning:  \(.signing)\nminers:   \(.liveMiners) this round, \(.totalMiners) all time\ntip:      \(.tipHash)"'
  else
    [ -f "$DATA/genesis.json" ] && echo "API:      not answering yet (sudo cogito logs node)" || echo "API:      no chain here yet (sudo cogito import <file>)"
  fi
  if [ -f "$DATA/bots/traffic.log" ]; then
    echo "bots:     $(grep -c "^$(date -u +%F).*sent" "$DATA/bots/traffic.log" 2>/dev/null || true) transfers logged today; last: $(tail -1 "$DATA/bots/traffic.log" | cut -c1-110)"
  fi
  [ -f "$DATA/bots/bursts.jsonl" ] && echo "burst:    $(tail -1 "$DATA/bots/bursts.jsonl" | cut -c1-160)"
  df -h "$DATA" | awk 'NR==2 { print "disk:     " $3 " used of " $2 " (" $5 ")" }'
  free -m | awk '/Mem:/ { print "memory:   " $3 " MB used of " $2 " MB" }'
}

cmd_logs() {
  case "${1:-node}" in
    node) journalctl -u cogito-node -f -n 50 ;;
    bots) journalctl -u cogito-bots -f -n 50 ;;
    mining) journalctl -u cogito-mining -u cogito-mining-tunnel -f -n 50 ;;
    tunnel) journalctl -u cloudflared -f -n 50 ;;
    *) usage; exit 1 ;;
  esac
}

cmd_import() {
  local file=${1:-} replace=${2:-}
  [ -n "$file" ] && [ -f "$file" ] || { echo "usage: sudo cogito import <file.tgz> [--replace]"; exit 1; }
  if [ -f "$DATA/genesis.json" ] && [ "$replace" != "--replace" ]; then
    echo "$DATA already holds a chain. To overwrite it with the file, add --replace (the current data is moved aside, not deleted)."; exit 1
  fi
  echo "checking $file ($(du -h "$file" | cut -f1), sha256 $(sha256sum "$file" | cut -c1-16)...)"
  local tmp; tmp=$(mktemp -d "$(dirname "$DATA")/cogito-import.XXXXXX")
  tar -xzf "$file" -C "$tmp"
  for f in genesis.json blocks.jsonl; do [ -f "$tmp/$f" ] || { echo "The file has no $f: is it the Cogita export?"; rm -rf "$tmp"; exit 1; }; done
  [ -f "$tmp/keys.json" ] || { echo "The file has no keys.json (validator and faucet keys). Export again on Windows."; rm -rf "$tmp"; exit 1; }
  rm -f "$tmp/keys.protected.json" "$tmp/server-settings.json" "$tmp/traffic-bots.on"

  systemctl stop cogito-bots cogito-mining cogito-node 2>/dev/null || true
  if [ -f "$DATA/genesis.json" ]; then
    local aside; aside="$DATA.before-import-$(date -u +%Y%m%d-%H%M%S)"
    mv "$DATA" "$aside"; install -d -m 0700 -o "$SVC_USER" -g "$SVC_USER" "$DATA"
    echo "previous data kept in $aside"
  fi
  if [ -d "$tmp/.cogito" ]; then
    if [ -z "$(ls -A "$WALLET" 2>/dev/null)" ]; then cp -a "$tmp/.cogito/." "$WALLET/"; echo "mining wallet moved to $WALLET"; fi
    rm -rf "$tmp/.cogito"
  fi
  cp -a "$tmp/." "$DATA/"; rm -rf "$tmp"
  chown -R "$SVC_USER:$SVC_USER" "$DATA" "$WALLET"; chmod 700 "$DATA" "$WALLET"; chmod 600 "$DATA/keys.json"

  echo "the chain: $(wc -l < "$DATA/blocks.jsonl") blocks, $(du -h "$DATA/blocks.jsonl" | cut -f1)"
  systemctl reset-failed cogito-node 2>/dev/null || true
  systemctl start cogito-node
  wait_for_node 3600
  sleep 2
  if [ -f "$DATA/keys.json" ]; then
    echo "WARNING: keys.json is still plain text. Check COGITO_KEYS_PASSWORD in $ETC/cogito.env."
  else
    echo "node keys are encrypted at rest (keys.protected.json)"
  fi
  tool src/tools/node-keys.ts status | grep -E 'Validator|Faucet' || true
  cmd_status
  echo
  echo "Next: compare the Validator address above with the one the Windows export printed,"
  echo "then connect the public address: sudo cogito tunnel <token>   (docs/CLOUD.md, step 8)"
}

cmd_tunnel() {
  local token=${1:-}
  [ -n "$token" ] || { echo "usage: sudo cogito tunnel <token>   (Cloudflare dashboard > Zero Trust > Networks > Tunnels > your tunnel > Configure)"; exit 1; }
  systemctl is-active --quiet cloudflared && cloudflared service uninstall >/dev/null 2>&1 || true
  cloudflared service install "$token"
  systemctl enable -q --now cloudflared
  sleep 5
  echo "tunnel: $(active cloudflared). In the Cloudflare dashboard the tunnel should show this server as a healthy connector."
  echo "The public hostnames (cogitachain.com -> http://127.0.0.1:7777) stay as they are."
}

cmd_bots() {
  case "${1:-}" in
    on) systemctl enable -q --now cogito-bots; echo "traffic bots on: $(active cogito-bots) (log: sudo cogito logs bots)" ;;
    off) systemctl disable -q --now cogito-bots; echo "traffic bots off" ;;
    burst) tool src/tools/traffic-bots.ts --burst-now ;;
    *) echo "usage: sudo cogito bots on|off|burst"; exit 1 ;;
  esac
}

cmd_mining() {
  case "${1:-}" in
    on)
      if [ ! -f "$WALLET/keystore.json" ]; then
        echo "No mining wallet in $WALLET yet. Create one (you choose a password and get 24 words to write down):"
        ( cd "$APP" && as_svc env COGITO_HOME="$WALLET" COGITO_NODE="$NODE_URL" node bin/cogito.mjs create )
        chmod 700 "$WALLET"
      fi
      systemctl enable -q --now cogito-mining cogito-mining-tunnel
      cmd_mining url ;;
    off) systemctl disable -q --now cogito-mining-tunnel cogito-mining; echo "remote mining off" ;;
    url)
      local host="" i
      for i in $(seq 1 30); do host=$(curl -fs http://127.0.0.1:47778/quicktunnel 2>/dev/null | jq -r '.hostname // empty' || true); [ -n "$host" ] && break; sleep 2; done
      if [ -n "$host" ] && [ -f "$WALLET/mcp-token" ]; then
        echo "Connector URL (keep it private; it controls your mining wallet):"
        echo "  https://$host/mcp/$(cat "$WALLET/mcp-token")"
        echo "Add it in claude.ai: Settings > Connectors > Add custom connector. It changes when the server restarts."
      else
        echo "No connector URL yet. Is remote mining on? (sudo cogito mining on; sudo cogito logs mining)"
      fi ;;
    *) echo "usage: sudo cogito mining on|off|url"; exit 1 ;;
  esac
}

cmd_backup() {
  local dir=${1:-${SUDO_USER:+/home/$SUDO_USER}}; dir=${dir:-/root}
  local stamp; stamp=$(date -u +%Y%m%d-%H%M%S)
  local keys="$dir/cogito-node-keys-$stamp.json" chain="$dir/cogito-chain-$stamp.tgz"
  tool src/tools/node-keys.ts export "/tmp/cogito-keys-$stamp.json" >/dev/null
  mv "/tmp/cogito-keys-$stamp.json" "$keys" 2>/dev/null || cp "/tmp/cogito-keys-$stamp.json" "$keys"
  tar -czf "$chain" -C "$DATA" --exclude '*.log' .
  chown "${SUDO_USER:-root}" "$keys" "$chain" 2>/dev/null || true; chmod 600 "$keys" "$chain"
  echo "keys (PLAIN, keep offline): $keys"
  echo "chain archive:              $chain ($(du -h "$chain" | cut -f1))"
  echo "Download both (SSH window > gear > Download file), then delete them here: rm $keys $chain"
}

cmd_sybil_report() {
  # Replays the chain in a second process: needs about as much free memory as the node itself.
  local out=/var/lib/cogito/reports
  tool_public src/tools/sybil-report.ts --out "$out"
  local dest=${SUDO_USER:+/home/$SUDO_USER}; dest=${dest:-/root}
  cp "$out"/sybil-"$(date -u +%F)".* "$dest"/ && chown "${SUDO_USER:-root}" "$dest"/sybil-"$(date -u +%F)".*
  echo "Copied to $dest: download the .md (SSH window > gear > Download file) and review each cluster by hand."
}

cmd_rotate_password() {
  # The node reads its keys only at start-up, so re-encrypting the file while it runs is safe.
  local prot="$DATA/keys.protected.json" bak; bak="$DATA/keys.protected.json.before-rotate"
  [ -f "$prot" ] || { echo "No $prot to re-encrypt."; exit 1; }
  cp -p "$prot" "$bak"
  local new; new=$(openssl rand -hex 24)
  if ! COGITO_NEW_KEYS_PASSWORD="$new" tool src/tools/node-keys.ts rekey; then
    cp -p "$bak" "$prot"; rm -f "$bak"; echo "Nothing changed."; exit 1
  fi
  cp -p "$ETC/cogito.env" "$ETC/cogito.env.before-rotate"
  sed -i -E "s/^COGITO_KEYS_PASSWORD=.*/COGITO_KEYS_PASSWORD=$new/" "$ETC/cogito.env"
  if grep -q '^Validator:' <<<"$(tool src/tools/node-keys.ts status)"; then
    rm -f "$bak" "$ETC/cogito.env.before-rotate"
    echo "Done. The node keeps running; it uses the new password from its next start."
    echo "Save the new password in your password manager:  sudo grep COGITO_KEYS_PASSWORD $ETC/cogito.env"
  else
    cp -p "$bak" "$prot"; mv "$ETC/cogito.env.before-rotate" "$ETC/cogito.env"; rm -f "$bak"
    echo "Check failed: put the old password and key file back. Nothing changed."; exit 1
  fi
}

cmd_new_chain() {
  [ -f "$DATA/genesis.json" ] && { echo "$DATA already holds a chain; refusing."; exit 1; }
  echo "This starts a BRAND-NEW testnet: new genesis, new validator and faucet keys, empty balances."
  read -r -p "Type NEW to continue: " ok; [ "$ok" = "NEW" ] || { echo "Nothing changed."; exit 0; }
  touch "$DATA/allow-new-chain"; chown "$SVC_USER:$SVC_USER" "$DATA/allow-new-chain"
  systemctl start cogito-node; wait_for_node 300
  rm -f "$DATA/allow-new-chain"
  cmd_status
}

cmd_update() {
  local branch; branch=$(as_svc git -C "$APP" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)
  [ "$branch" = "HEAD" ] && branch=main
  curl -fsSL "https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/$branch/scripts/cloud/setup.sh" | COGITO_BRANCH="${COGITO_BRANCH:-$branch}" bash
}

case "${1:-}" in
  status) need_root status; cmd_status ;;
  logs) need_root logs; shift; cmd_logs "$@" ;;
  import) need_root import; shift; cmd_import "$@" ;;
  tunnel) need_root tunnel; shift; cmd_tunnel "$@" ;;
  bots) need_root bots; shift; cmd_bots "$@" ;;
  mining) need_root mining; shift; cmd_mining "$@" ;;
  backup) need_root backup; shift; cmd_backup "$@" ;;
  update) need_root update; cmd_update ;;
  sybil-report) need_root sybil-report; cmd_sybil_report ;;
  rotate-password) need_root rotate-password; cmd_rotate_password ;;
  new-chain) need_root new-chain; cmd_new_chain ;;
  *) usage ;;
esac
