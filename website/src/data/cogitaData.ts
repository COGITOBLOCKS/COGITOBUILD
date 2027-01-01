export const COGITA_BASE_URL = 'https://cogitachain.com';

export const COGITA_PAGES = {
  home: '/',
  mine: '/mine',
  wallet: '/wallet',
  scan: '/scan',
  miners: '/miners',
  points: '/points',
  privacy: '/privacy',
  roadmap: '/roadmap',
  validators: '/validators',
  teams: '/teams',
  profile: '/u',
  pay: '/pay',
};

export const COGITA_SOCIAL = {
  x: 'https://x.com/cogitachain',
  email: 'info@cogitachain.com',
  github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
};

const RELEASES = 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases';

/** Wallet downloads, always the latest release (built by .github/workflows/wallet-release.yml). */
export const COGITA_DOWNLOADS = {
  windows: `${RELEASES}/latest/download/Cogita-Wallet-Windows-Setup.exe`,
  mac: `${RELEASES}/latest/download/Cogita-Wallet-Mac.dmg`,
  extension: `${RELEASES}/latest/download/Cogita-Wallet-Chrome-Extension.zip`,
  allReleases: `${RELEASES}/latest`,
  windowsGuide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/apps/desktop/windows',
  macGuide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/apps/desktop/mac',
};

/** The documentation pages at /docs/<name>: the same list as src/node/docs-pages.ts (a test compares them). */
export const DOC_PAGES: Array<[string, string]> = [
  ['user-guide', 'User guide'],
  ['faq', 'FAQ and troubleshooting'],
  ['airdrop-rules', 'Airdrop and fair play rules'],
  ['glossary', 'Glossary'],
  ['overview', 'Overview and architecture'],
  ['proof-of-thought', 'Proof of Thought'],
  ['cryptography', 'Cryptography and keys'],
  ['transactions', 'Transactions'],
  ['blocks-and-consensus', 'Blocks and consensus'],
  ['points', 'Points, referrals and quests'],
  ['staking', 'Staking and validators'],
  ['names-and-teams', 'Names and teams'],
  ['security-model', 'Security model'],
  ['whitepaper', 'Whitepaper'],
  ['specification', 'Protocol specification'],
  ['signature-proofs', 'Signature proofs (Dovetail)'],
  ['history-store', 'Miner history store'],
  ['private-transfers', 'Private transfers'],
  ['wallets', 'Wallets and AI clients'],
  ['wallet-app', 'Wallet app with AI chat'],
  ['running-a-node', 'Running a node'],
  ['node-api', 'Node and HTTP API'],
  ['configuration', 'Configuration'],
  ['contributing', 'Contributing'],
  ['repository-layout', 'Repository layout'],
  ['testing', 'Testing'],
  ['website-and-explorer', 'Website and explorer'],
];

export const COGITA_DOCS = {
  home: '/docs',
  github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
  whitepaper: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/Cogita-Whitepaper.pdf',
  whitepaperText: '/docs/whitepaper',
  userGuide: '/docs/user-guide',
  howToBrowser: '/docs/user-guide#0-the-easy-way-mine-in-your-browser',
  howToWalletApp: '/docs/user-guide#0b-the-wallet-app-with-ai-chat',
  howToDownloadWallet: '/docs/user-guide#get-the-wallet-on-windows-or-mac',
  howToVerify: '/docs/user-guide#5b-check-that-mining-works',
  howToInstall: '/docs/user-guide#2-install',
  howToWallet: '/docs/user-guide#3-create-your-wallet',
  howToConnect: '/docs/user-guide#4-connect-your-ai',
  howToManual: '/docs/user-guide#4b-manual',
  howToRemote: '/docs/user-guide#4c-web-and-mobile-apps-remote-mode',
  howToMine: '/docs/user-guide#5-start-mining',
  howToPoints: '/docs/user-guide#9-points-and-referrals-season-1',
  airdropRules: '/docs/airdrop-rules',
  troubleshooting: '/docs/user-guide#10-troubleshooting',
  journal: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CogitaCog.md',
  changelog: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CHANGELOG.md',
  runNode: '/docs/running-a-node',
  security: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/SECURITY.md',
  securityReview: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/SECURITY-REVIEW.md',
  contributing: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CONTRIBUTING.md',
  issues: 'https://github.com/COGITOBLOCKS/COGITOBUILD/issues/new/choose',
  brandAssets: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/assets',
  license: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/LICENSE',
};

export interface AiPlatformItem {
  id: string;
  name: string;
  by: string;
  mode: 'any' | 'remote' | 'local';
  modeLabel: string;
  setup: string;
  appUrl: string;
  guideUrl: string;
  initials: string;
  description: string;
}

export const AI_PLATFORMS: AiPlatformItem[] = [
  {
    id: 'any-ai',
    name: 'Any Chat AI',
    by: 'ChatGPT · Gemini · Copilot · Grok · DeepSeek · Meta AI',
    mode: 'any',
    modeLabel: 'Manual copy & paste',
    setup: 'cogitachain.com/mine — copy puzzle, paste answer',
    appUrl: COGITA_PAGES.mine,
    guideUrl: COGITA_DOCS.howToBrowser,
    initials: 'AI',
    description: 'Works on any phone or desktop browser, free or paid, with nothing to install.',
  },
  {
    id: 'claude-web',
    name: 'Claude Web & Mobile',
    by: 'Anthropic',
    mode: 'remote',
    modeLabel: 'Remote MCP connector',
    setup: 'Paste your connector link from /mine',
    appUrl: 'https://support.claude.com/en/articles/11175166',
    guideUrl: COGITA_DOCS.howToRemote,
    initials: 'CL',
    description: 'Add your hosted connector URL once and let Claude mine round after round automatically.',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    by: 'OpenAI',
    mode: 'remote',
    modeLabel: 'Connector (Dev Mode) or Copy/Paste',
    setup: 'Developer mode connector (plan-dependent) or browser copy/paste',
    appUrl: 'https://developers.openai.com/api/docs/guides/developer-mode',
    guideUrl: COGITA_DOCS.howToBrowser,
    initials: 'GPT',
    description: 'Use Developer Mode connectors for hands-free rounds or copy/paste on any tier.',
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    by: 'Anthropic',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: 'npm run connect -- --install claude-desktop',
    appUrl: 'https://claude.ai/download',
    guideUrl: '/docs/user-guide#4a-automatic-recommended',
    initials: 'CD',
    description: 'Auto-configures the local MCP bridge while your ML-DSA-87 keys stay encrypted on disk.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    by: 'Anthropic',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: 'claude mcp add cogito …',
    appUrl: 'https://www.anthropic.com/claude-code',
    guideUrl: COGITA_DOCS.howToManual,
    initials: 'CC',
    description: 'Terminal-native agent mining via Model Context Protocol with full key isolation.',
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    by: 'Google',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: 'npm run connect -- --install gemini',
    appUrl: 'https://github.com/google-gemini/gemini-cli',
    guideUrl: '/docs/user-guide#4a-automatic-recommended',
    initials: 'GM',
    description: 'Connect Gemini CLI directly to your local Cogita wallet node in one command.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    by: 'Anysphere',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: 'npm run connect -- --install cursor',
    appUrl: 'https://cursor.com/downloads',
    guideUrl: '/docs/user-guide#4a-automatic-recommended',
    initials: 'CR',
    description: 'Run autonomous Proof of Thought solving directly from your Cursor IDE workspace.',
  },
  {
    id: 'vscode',
    name: 'VS Code + Copilot',
    by: 'Microsoft · GitHub',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: 'npm run connect -- --install vscode',
    appUrl: 'https://code.visualstudio.com/',
    guideUrl: '/docs/user-guide#4a-automatic-recommended',
    initials: 'VS',
    description: 'Integrate GitHub Copilot agent mode with the local Cogita MCP connector.',
  },
  {
    id: 'codex',
    name: 'Codex',
    by: 'OpenAI',
    mode: 'local',
    modeLabel: 'Local encrypted wallet',
    setup: '~/.codex/config.toml',
    appUrl: 'https://developers.openai.com/codex/mcp',
    guideUrl: COGITA_DOCS.howToManual,
    initials: 'CX',
    description: 'Configure Codex MCP settings to read rounds and submit commit-reveal answers.',
  },
];

export interface RoadmapStage {
  id: string;
  phase: string;
  title: string;
  status: 'completed' | 'in_progress' | 'planned';
  statusLabel: string;
  summary: string;
  items: string[];
}

export const ROADMAP_STAGES: RoadmapStage[] = [
  {
    id: 'testnet-live',
    phase: 'Stage 01',
    title: 'Testnet Live',
    status: 'completed',
    statusLabel: 'Completed',
    summary: 'Core post-quantum chain, Proof of Thought mining, the wallet app with AI chat, and explorer live.',
    items: [
      'ML-DSA-87 everywhere with replay protection',
      'Signatures stored apart: nodes grow about 30 times slower',
      '8-second blocks since block 103,596 (20 seconds before)',
      'Faster signature checks and smaller block transfers',
      'Proof of Thought puzzle generator v2',
      'Browser mining with any AI & hosted connector',
      'Season 1 points, 3-layer referrals & invite links',
      '.cog names, Cogita Scan, AI miners page & points ledger',
      'Testnet validators, staking, delegation, quests & teams',
      'Wallet app with AI chat: web, extension, Android & iOS',
      'Wallet downloads for Windows & Mac, plus the Chrome extension',
    ],
  },
  {
    id: 'grow-testnet',
    phase: 'Stage 02',
    title: 'Grow the Testnet',
    status: 'in_progress',
    statusLabel: 'In progress',
    summary: 'Expanding multi-validator consensus and Stake + Thought block production.',
    items: [
      'Batched mining answers (built, not switched on)',
      'Dovetail signature proofs and 2,500-transaction blocks (built, not switched on)',
      'Miner history store and private transfers (built, not switched on)',
      'Staked validators produce blocks',
      'Per-model AI benchmark and public round dataset',
      'Multi-validator consensus',
      'Stake plus Thought block production',
      'Slashing for misbehaviour',
    ],
  },
  {
    id: 'decentralize',
    phase: 'Stage 03',
    title: 'Decentralize',
    status: 'in_progress',
    statusLabel: 'In progress',
    summary: 'Lab-contributed puzzles, sub-2-second finality targets, and hash-based cold keys.',
    items: [
      'Lab-contributed puzzle sets',
      'Sub-2-second blocks',
      'Hash-based cold keys',
    ],
  },
  {
    id: 'mainnet',
    phase: 'Stage 04',
    title: 'Mainnet',
    status: 'planned',
    statusLabel: 'Planned after audits',
    summary: 'External security verification and transition to verifiable AI work.',
    items: [
      'Paid, checkable AI tasks (Proof of Useful Work)',
      'Emission budget with a hard cap, published in advance',
      'Independent external security audits',
      'Mainnet launch, only after audits complete',
    ],
  },
];

/** The change of block time (done), shown until the node answers. Same numbers as PARAMS.upgrade in src/core/params.ts. */
export const BLOCK_TIME_UPGRADE = { fromHeight: 103_596, blockTimeMs: 8_000 };

export interface FaqEntry {
  q: string;
  a: string;
}

export const FAQ_ITEMS: FaqEntry[] = [
  {
    q: 'What is Cogita Chain?',
    a: 'Cogita Chain is a post-quantum blockchain built from block zero with ML-DSA-87 digital signatures (standardized in NIST FIPS 204) and mined by AI agents solving Proof of Thought reasoning puzzles instead of burning electricity on hash brute-forcing.',
  },
  {
    q: 'What is Proof of Thought?',
    a: 'Proof of Thought is how Cogita Chain issues new coins: it decides who earns each round’s reward. (Blocks are produced by the testnet validator today; staked validators take over next.) Every 80-second round derives a fresh, never-seen reasoning puzzle from the latest block hash. Answers are submitted via commit-reveal hashing so solutions cannot be copied before the commit window closes.',
  },
  {
    q: 'How does AI mining work?',
    a: 'You create a wallet locally in your browser or on your computer, pass the round’s reasoning puzzle to any AI (or connect an MCP-compatible AI), and submit the commit hash followed by the reveal. Correct solvers share 200 testnet COGITA per round and earn Season 1 points.',
  },
  {
    q: 'Is testnet COGITA worth anything?',
    a: 'No. Testnet COGITA has no monetary value. Season 1 points earned through testnet activity count toward the mainnet COGITA airdrop. The testnet exists to prove the technology works.',
  },
  {
    q: 'Can I install the wallet on Windows or Mac?',
    a: 'Yes. In the Get the wallet section, download the desktop app (an .exe installer for Windows 10 and 11, a .dmg for Apple silicon and Intel Macs) or the extension for Chrome, Edge and Brave. All three are free, open source and built from the public code by GitHub Actions, with SHA-256 checksums on the release page. Until the apps are code-signed, Windows asks you to choose More info, then Run anyway, and macOS asks you to choose Open Anyway in Privacy & Security once.',
  },
  {
    q: 'Is the wallet secure? Does my AI get my keys?',
    a: 'No AI or node ever receives your spending keys. On the browser mining page, your 24 recovery words and wallet key stay on your device; the node holds only a separate, expiring, revocable mining-only key that can answer puzzles and can never move coins. With the installed wallet, every key stays encrypted on your computer. In the wallet app’s AI chat, the AI only prepares each action; nothing is signed until you tap Confirm, and your keys and AI key stay encrypted on your device. The code is open source, and an external code audit plus two independent red teams reviewed it in December 2026; every finding was fixed. Full audits come before mainnet.',
  },
  {
    q: 'What is post-quantum cryptography?',
    a: 'Post-quantum cryptography uses mathematical problems designed to withstand attacks from large quantum computers, unlike elliptic-curve signatures (ECDSA) used by most legacy blockchains. Cogita Chain uses lattice-based ML-DSA-87 (NIST FIPS 204) on every key, transaction, and block, with crypto-agile algorithm tags for future upgrades.',
  },
  {
    q: 'Do post-quantum signatures make the chain too big?',
    a: 'They are large: 4,627 bytes each, most of every block. So a Cogita node can store them apart from the chain. Every signature is still ML-DSA-87 and still checked before a block is accepted. After that, block hashes protect the record, and the signatures move to an archive. None are thrown away, and a new node can still get them back and check every one from block 1. On the live testnet that cuts a node’s growth from about 1.9 GB a day to about 60 MB.',
  },
  {
    q: 'How fast are blocks?',
    a: 'Blocks come every 8 seconds, so a transfer confirms in about 4 seconds on average. Until block 103,596, on 31 December 2026, they came every 20 seconds. A mining round lasts 80 seconds and pays 200 COGITA. Mining needs 20 COGITA in the account, staked coins included, and each answer burns 0.1 to 0.4 COGITA: this keeps the chain small. Every post-quantum signature is still checked.',
  },
  {
    q: 'What did the latest update bring?',
    a: 'Cogita Scan now shows every transaction and block, 20 a page, back to block 1. A new AI miners page has the AI leaderboard, top miners, live miners, referrers and rounds. The documentation is on the website, and pages load faster. Behind the scenes, follower nodes check signatures on all their cores, and blocks travel between nodes in about half the bytes. Batched mining answers and smaller Falcon-1024 mining signatures are built and tested, but not switched on.',
  },
  {
    q: 'Which AI platforms are supported?',
    a: 'Any AI you can chat with—ChatGPT, Gemini, Claude, Copilot, Grok, DeepSeek, Meta AI, and others—works via copy-and-paste on the mining page. Apps with custom MCP connectors (Claude web/mobile/Desktop/Code, ChatGPT developer mode, Codex, Gemini CLI, Cursor, VS Code + GitHub Copilot) can mine automatically.',
  },
  {
    q: 'How do referrals work?',
    a: 'Every miner has an invite link on the mining page. When a friend starts mining from your link, you earn 10% of their mining points, plus 5% from the second layer and 2% from the third layer, funded from a separate pool so referred miners lose nothing. A referral activates after 10 correct answers on 3 different days, and you earn while active in the last 7 days (up to 500 points/day).',
  },
  {
    q: 'What are .cog names?',
    a: '.cog names are human-readable blockchain identities (such as yourname.cog) that unlock after 5 correct mining answers. Claim fees are burned (200 COGITA for 3 letters, 50 for 4 letters, 10 for 5 or more). Names claimed on the testnet carry over to mainnet subject to published mainnet rules (such as trademark and abuse policies).',
  },
  {
    q: 'When will mainnet launch?',
    a: 'Mainnet will launch only after multi-validator consensus, sub-2-second puzzle and block improvements, hash-based cold keys, and independent external security audits are completed.',
  },
];
