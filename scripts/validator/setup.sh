#!/usr/bin/env bash
# Cogita Chain testnet validator node: one-command setup for Mac and Linux.
#
#   curl -fsSL https://cogitachain.com/downloads/cogita-validator.sh | bash
#
# What it does (run it again any time to update):
#   1. Checks for Node.js 20+ and Git (installs them with Homebrew on a Mac if needed).
#   2. Downloads the open-source Cogita code to ~/cogita-validator.
#   3. Runs a full copy of the chain that follows https://cogitachain.com and checks every block.
#   4. Creates this node's key (it can only sign heartbeats, never move coins) and shows it.
#   5. Starts the node now and at every log-in (launchd on Mac, a systemd user service on Linux).
# Your wallet's recovery words are never needed here.
set -euo pipefail

PEER="${COGITA_PEER:-https://cogitachain.com}"
DIR="${COGITA_DIR:-$HOME/cogita-validator}"
DATA="${COGITA_DATA_DIR:-$HOME/cogita-validator-data}"
PORT="${COGITA_PORT:-7787}"

say() { printf '\n\033[35m<Cogita validator> %s\033[0m\n' "$*"; }
ok() { printf '  \033[32mOK\033[0m  %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m   %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

say 'Setting up a Cogita Chain testnet validator node'
OS="$(uname -s)"

# ---- 1. tools ----
if ! have node || ! have git; then
  if [ "$OS" = Darwin ] && have brew; then
    have node || { say 'Installing Node.js...'; brew install node; }
    have git || { say 'Installing Git...'; brew install git; }
  else
    have node || warn 'Node.js 20 or newer is needed: https://nodejs.org (or your package manager), then run this again.'
    have git || warn 'Git is needed: install it with your package manager (for example: sudo apt install git), then run this again.'
    exit 1
  fi
fi
NODE_MAJOR="$(node --version | sed 's/^v//; s/\..*//')"
if [ "$NODE_MAJOR" -lt 20 ]; then echo "Node.js $NODE_MAJOR is too old; Cogita needs 20 or newer." >&2; exit 1; fi
ok "Node.js $(node --version) and Git ready"

# ---- 2. code ----
if [ -d "$DIR/.git" ]; then
  say "Updating the code in $DIR"
  git -C "$DIR" pull --ff-only
else
  say "Downloading the code to $DIR"
  git clone https://github.com/COGITOBLOCKS/COGITOBUILD "$DIR"
fi
(cd "$DIR" && npm install --no-fund --no-audit)
ok 'Code ready'
mkdir -p "$DATA"

# ---- 3. start now and at every log-in ----
NPM="$(command -v npm)"
NODE_BIN_DIR="$(dirname "$(command -v node)")"
if [ "$OS" = Darwin ]; then
  PLIST="$HOME/Library/LaunchAgents/com.cogitachain.validator.plist"
  mkdir -p "$(dirname "$PLIST")"
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.cogitachain.validator</string>
  <key>ProgramArguments</key><array><string>$NPM</string><string>run</string><string>node</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$NODE_BIN_DIR:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>COGITO_PEER</key><string>$PEER</string>
    <key>COGITO_DATA</key><string>$DATA</string>
    <key>COGITO_PORT</key><string>$PORT</string>
    <key>COGITO_HOST</key><string>127.0.0.1</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DATA/node.log</string>
  <key>StandardErrorPath</key><string>$DATA/node.log</string>
</dict></plist>
EOF
  launchctl unload "$PLIST" 2>/dev/null || true
  launchctl load "$PLIST"
  ok 'Starts automatically at log-in (launchd: com.cogitachain.validator)'
  warn 'Keep this Mac awake: System Settings > Battery (or Energy) > prevent sleeping when the display is off.'
elif have systemctl; then
  UNIT="$HOME/.config/systemd/user/cogita-validator.service"
  mkdir -p "$(dirname "$UNIT")"
  cat > "$UNIT" <<EOF
[Unit]
Description=Cogita Chain testnet validator node
After=network-online.target

[Service]
WorkingDirectory=$DIR
Environment=PATH=$NODE_BIN_DIR:/usr/bin:/bin
Environment=COGITO_PEER=$PEER
Environment=COGITO_DATA=$DATA
Environment=COGITO_PORT=$PORT
Environment=COGITO_HOST=127.0.0.1
ExecStart=$NPM run node
Restart=always
RestartSec=10
StandardOutput=append:$DATA/node.log
StandardError=append:$DATA/node.log

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now cogita-validator.service
  systemctl --user restart cogita-validator.service
  ok 'Runs as a systemd user service: cogita-validator'
  have loginctl && loginctl enable-linger "$USER" 2>/dev/null && ok 'Keeps running after you log out' || warn "To keep it running after log-out: sudo loginctl enable-linger $USER"
else
  warn 'No launchd or systemd found: starting it in the background for now.'
  (cd "$DIR" && COGITO_PEER="$PEER" COGITO_DATA="$DATA" COGITO_PORT="$PORT" COGITO_HOST=127.0.0.1 nohup "$NPM" run node >> "$DATA/node.log" 2>&1 &)
fi

# ---- 4. wait for the node, show the node key ----
say 'Starting the node and syncing the chain (the first sync can take a few minutes)...'
N=""
for _ in $(seq 1 60); do
  N="$(curl -fsS "http://127.0.0.1:$PORT/api/node" 2>/dev/null || true)"
  [ -n "$N" ] && break
  sleep 2
done
if [ -z "$N" ]; then warn "The node did not answer yet. Check $DATA/node.log and run this setup again."; exit 1; fi
ok "Node running, following $PEER"
KEYFILE="$DATA/validator-node-key.txt"
if printf '%s' "$N" | grep -q '"linkedAccount":"'; then
  ok 'Linked to your account.'
else
  printf '\n  \033[36mYOUR NODE KEY (safe to share: it can only sign heartbeats, never move coins):\033[0m\n\n'
  cat "$KEYFILE"
  if have pbcopy; then pbcopy < "$KEYFILE" && ok 'Copied to your clipboard.'; fi
  printf '\n  Also saved in: %s\n\n' "$KEYFILE"
  printf '  Next: open https://cogitachain.com/mine -> Validator tab.\n'
  printf '    1. Register as a validator (locks 50,000 testnet COGITA).\n'
  printf '    2. Paste this node key and press "Link node".\n'
  printf '  Your node then sends a heartbeat every 30 minutes and shows as online at https://cogitachain.com/validators\n'
fi
printf '\n  Check on it any time: http://127.0.0.1:%s/api/node\n' "$PORT"
