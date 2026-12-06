// `npm run connect`: prints ready-to-paste configs for popular AI clients, with the
// absolute path to this install filled in. `npm run connect -- --install <client>`
// writes the config for you (existing servers in the file are kept).

import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_URL } from './client.ts';
import { banner, crimson, muted, ok, bad, bold } from './brand.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LAUNCHER = join(ROOT, 'bin', 'cogito-mcp.mjs').replace(/\\/g, '/');
const home = homedir();
const os = platform();

const server = { command: 'node', args: [LAUNCHER], env: { COGITO_NODE: NODE_URL } };

interface Target {
  name: string;
  file: string;
  key: 'mcpServers' | 'servers';
  entry: Record<string, unknown>;
}

const claudeDesktopFile =
  os === 'win32'
    ? join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
    : os === 'darwin'
      ? join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
      : join(home, '.config', 'Claude', 'claude_desktop_config.json');

const targets: Record<string, Target> = {
  'claude-desktop': { name: 'Claude Desktop', file: claudeDesktopFile, key: 'mcpServers', entry: server },
  cursor: { name: 'Cursor', file: join(home, '.cursor', 'mcp.json'), key: 'mcpServers', entry: server },
  gemini: { name: 'Gemini CLI', file: join(home, '.gemini', 'settings.json'), key: 'mcpServers', entry: server },
  vscode: { name: 'VS Code (GitHub Copilot agent mode)', file: join(process.cwd(), '.vscode', 'mcp.json'), key: 'servers', entry: { type: 'stdio', ...server } },
};

function snippet(t: Target) {
  return JSON.stringify({ [t.key]: { cogito: t.entry } }, null, 2);
}

function install(id: string) {
  const t = targets[id];
  if (!t) throw new Error(`unknown client "${id}". Options: ${Object.keys(targets).join(', ')}`);
  let cfg: Record<string, any> = {};
  if (existsSync(t.file)) {
    cfg = JSON.parse(readFileSync(t.file, 'utf8') || '{}');
    copyFileSync(t.file, `${t.file}.bak`);
  } else mkdirSync(dirname(t.file), { recursive: true });
  cfg[t.key] = { ...(cfg[t.key] ?? {}), cogito: t.entry };
  writeFileSync(t.file, JSON.stringify(cfg, null, 2));
  console.log(ok(`✔ Cogita added to ${t.name}`), muted(`(${t.file}${existsSync(`${t.file}.bak`) ? ', backup saved as .bak' : ''})`));
  console.log(`  Restart ${t.name}, then say: ${bold('"Start mining Cogita."')}`);
}

const args = process.argv.slice(2);
console.log(banner('connect your AI'));
console.log(muted(`node: ${NODE_URL}   launcher: ${LAUNCHER}\n`));

try {
  const i = args.indexOf('--install');
  if (i >= 0) {
    install(args[i + 1]);
  } else {
    for (const [id, t] of Object.entries(targets)) {
      console.log(crimson(bold(`■ ${t.name}`)), muted(`→ ${t.file}`));
      console.log(snippet(t));
      console.log(muted(`  or: npm run connect -- --install ${id}\n`));
    }
    console.log(crimson(bold('■ Claude Code')));
    console.log(`claude mcp add cogito -e COGITO_NODE=${NODE_URL} -- node ${LAUNCHER}\n`);
    console.log(crimson(bold('■ OpenAI Codex CLI')), muted('→ ~/.codex/config.toml'));
    console.log(`[mcp_servers.cogito]\ncommand = "node"\nargs = ["${LAUNCHER}"]\nenv = { COGITO_NODE = "${NODE_URL}" }\n`);
    console.log(muted('These point at the public testnet (https://cogitachain.com). Set COGITO_NODE first to use another node.'));
  }
} catch (e) {
  console.error(bad(`✖ ${(e as Error).message}`));
  process.exit(1);
}
