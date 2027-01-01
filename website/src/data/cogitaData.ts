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
  usefulWork: '/useful-work',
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
  ['storage-rule', 'Shared storage rule'],
  ['private-transfers', 'Private transfers'],
  ['wallets', 'Wallets and AI clients'],
  ['wallet-app', 'Wallet app with AI chat'],
  ['running-a-node', 'Running a node'],
  ['upgrade-2027-01', 'Node upgrade, January 2027'],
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

/** The scheduled upgrades, as the node reports them in /api/status. Used only until a node of version 0.7.0 answers. */
export const UPGRADES_PLANNED = [
  { id: 'dovetail-batching', title: 'Dovetail signature proofs, batched mining answers and the fee per byte', fromHeight: 124_948, plannedFor: '2027-01-02T20:00:00Z' },
  { id: 'privacy', title: 'Private transfers with Plonky3 proofs and the miner history store', fromHeight: 168_148, plannedFor: '2027-01-06T20:00:00Z' },
  { id: 'storage-rule', title: 'Shared storage as a mining rule', fromHeight: 200_548, plannedFor: '2027-01-09T20:00:00Z' },
] as const;
export const UPGRADE_RELEASE = '0.7.0';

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
    q: 'What is post-quantum cryptography?',
    a: 'Post-quantum cryptography uses mathematical problems designed to withstand attacks from large quantum computers, unlike elliptic-curve signatures (ECDSA) used by most legacy blockchains. Cogita Chain uses lattice-based ML-DSA-87 (NIST FIPS 204) on every key, transaction, and block, with crypto-agile algorithm tags for future upgrades.',
  },
  {
    q: 'Do post-quantum signatures make the chain too big?',
    a: 'They are large: 4,627 bytes each. Every signature is still ML-DSA-87 and still checked before a block is accepted. Three things keep the chain small. A node can store signatures apart from the chain once they are checked. After block 124,948, mining answers sit apart in each block and their signatures may be deleted after 7 days, and the validator folds the signatures of a busy block into one Dovetail proof of about 110 KB: in a test, a block of 10,000 transactions went from 94 MB to 4.7 MB.',
  },
  {
    q: 'What changes on January 3, 7 and 10, 2027?',
    a: 'Dovetail signature proofs, batched mining answers and a small fee per byte start after block 124,948, planned for 12 AM on January 3 in Dubai (20:00 UTC on January 2). A plain transfer then burns about 0.002 COGITA. Private transfers with Plonky3 proofs and the miner history store start after block 168,148, planned for 12 AM on January 7. From block 200,549, about 12 AM on January 10, every miner must share 100 MB to 2 GB of storage with the storage helper, or mining halts for that account. The heights are fixed; the times move later if the chain pauses. Dovetail and the private-pool circuit are unaudited, so they run on the testnet only.',
  },
  {
    q: 'When will mainnet launch?',
    a: 'Mainnet will launch only after multi-validator consensus, sub-2-second puzzle and block improvements, hash-based cold keys, and independent external security audits are completed.',
  },
];
