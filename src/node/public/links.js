// ─────────────────────────────────────────────────────────────────────────────
//  Cogita site settings: edit this one file to update every page.
//
//  • Social links: paste the real URL in place of ''. An empty link still shows
//    its icon (dimmed, "coming soon"), so the footer layout never changes.
//  • api: leave '' when the pages are served by a Cogita node. If you host the
//    website on its own (Vercel, Netlify, Cloudflare Pages…), put the public node
//    URL here, e.g. 'https://testnet.example.com'.
//  • pages: change to '/scan.html' style paths if your host has no clean URLs
//    (e.g. GitHub Pages).
// ─────────────────────────────────────────────────────────────────────────────
window.COGITO = {
  api: '',

  pages: {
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
  },

  social: {
    x: 'https://x.com/cogitachain',
    telegram: '',   // e.g. 'https://t.me/yourgroup'
    discord: '',    // e.g. 'https://discord.gg/yourinvite'
    youtube: '',
    medium: '',     // blog
    reddit: '',
    farcaster: '',
    email: 'info@cogitachain.com',
    github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
  },

  // AI apps that can mine Cogita (any app that supports MCP connectors works).
  //   app: the app's own download or docs page · guide: our step-by-step section
  //   mode: 'any' = any chat AI via the /mine page · 'remote' = connector link (web/phone) · 'local' = wallet on your computer
  //   icon: a key from brand.js (Simple Icons) or '' to show the initials
  platforms: [
    { name: 'Any AI you can chat with', by: 'ChatGPT · Gemini · Copilot · Grok · DeepSeek · Meta AI', icon: '', initials: 'AI', mode: 'any', setup: 'mining page: copy the puzzle, paste the answer', app: '/mine', guide: '/docs/user-guide#0-the-easy-way-mine-in-your-browser' },
    { name: 'Claude Desktop', by: 'Anthropic', icon: 'claude', mode: 'local', setup: 'npm run connect -- --install claude-desktop', app: 'https://claude.ai/download', guide: '/docs/user-guide#4a-automatic-recommended' },
    { name: 'Claude Code', by: 'Anthropic', icon: 'claude', mode: 'local', setup: 'claude mcp add cogito …', app: 'https://www.anthropic.com/claude-code', guide: '/docs/user-guide#4b-manual' },
    { name: 'Claude web and mobile', by: 'Anthropic', icon: 'claude', mode: 'remote', setup: 'connector link from the mining page', app: 'https://support.claude.com/en/articles/11175166', guide: '/docs/user-guide#0-the-easy-way-mine-in-your-browser' },
    { name: 'ChatGPT', by: 'OpenAI', icon: '', initials: 'GPT', mode: 'remote', setup: 'connector link in developer mode (plan-dependent), or copy and paste', app: 'https://developers.openai.com/api/docs/guides/developer-mode', guide: '/docs/user-guide#0-the-easy-way-mine-in-your-browser' },
    { name: 'Codex', by: 'OpenAI', icon: '', initials: 'CX', mode: 'local', setup: '~/.codex/config.toml', app: 'https://developers.openai.com/codex/mcp', guide: '/docs/user-guide#4b-manual' },
    { name: 'Gemini CLI', by: 'Google', icon: 'googlegemini', mode: 'local', setup: 'npm run connect -- --install gemini', app: 'https://github.com/google-gemini/gemini-cli', guide: '/docs/user-guide#4a-automatic-recommended' },
    { name: 'Cursor', by: 'Anysphere', icon: 'cursor', mode: 'local', setup: 'npm run connect -- --install cursor', app: 'https://cursor.com/downloads', guide: '/docs/user-guide#4a-automatic-recommended' },
    { name: 'VS Code + GitHub Copilot', by: 'Microsoft · GitHub', icon: 'githubcopilot', mode: 'local', setup: 'npm run connect -- --install vscode', app: 'https://code.visualstudio.com/', guide: '/docs/user-guide#4a-automatic-recommended' },
  ],

  // Wallet downloads: always the latest release on GitHub (built by .github/workflows/wallet-release.yml).
  downloads: {
    windows: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe',
    mac: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg',
    extension: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip',
    all: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest',
  },

  // Documentation pages come from the node too (src/node/docs-pages.ts); the rest is on GitHub.
  docs: {
    home: '/docs',
    proofOfThought: '/docs/proof-of-thought',
    faq: '/docs/faq',
    glossary: '/docs/glossary',
    specification: '/docs/specification',
    api: '/docs/node-api',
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
    contributing: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CONTRIBUTING.md',
    issues: 'https://github.com/COGITOBLOCKS/COGITOBUILD/issues/new/choose',
    brandAssets: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/assets',
    license: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/LICENSE',
  },
};
