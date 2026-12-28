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
    { name: 'Any AI you can chat with', by: 'ChatGPT · Gemini · Copilot · Grok · DeepSeek · Meta AI', icon: '', initials: 'AI', mode: 'any', setup: 'mining page: copy the puzzle, paste the answer', app: '/mine', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser' },
    { name: 'Claude Desktop', by: 'Anthropic', icon: 'claude', mode: 'local', setup: 'npm run connect -- --install claude-desktop', app: 'https://claude.ai/download', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4a-automatic-recommended' },
    { name: 'Claude Code', by: 'Anthropic', icon: 'claude', mode: 'local', setup: 'claude mcp add cogito …', app: 'https://www.anthropic.com/claude-code', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4b-manual' },
    { name: 'Claude web and mobile', by: 'Anthropic', icon: 'claude', mode: 'remote', setup: 'connector link from the mining page', app: 'https://support.claude.com/en/articles/11175166', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser' },
    { name: 'ChatGPT', by: 'OpenAI', icon: '', initials: 'GPT', mode: 'remote', setup: 'connector link in developer mode (plan-dependent), or copy and paste', app: 'https://developers.openai.com/api/docs/guides/developer-mode', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser' },
    { name: 'Codex', by: 'OpenAI', icon: '', initials: 'CX', mode: 'local', setup: '~/.codex/config.toml', app: 'https://developers.openai.com/codex/mcp', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4b-manual' },
    { name: 'Gemini CLI', by: 'Google', icon: 'googlegemini', mode: 'local', setup: 'npm run connect -- --install gemini', app: 'https://github.com/google-gemini/gemini-cli', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4a-automatic-recommended' },
    { name: 'Cursor', by: 'Anysphere', icon: 'cursor', mode: 'local', setup: 'npm run connect -- --install cursor', app: 'https://cursor.com/downloads', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4a-automatic-recommended' },
    { name: 'VS Code + GitHub Copilot', by: 'Microsoft · GitHub', icon: 'githubcopilot', mode: 'local', setup: 'npm run connect -- --install vscode', app: 'https://code.visualstudio.com/', guide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4a-automatic-recommended' },
  ],

  // Wallet downloads: always the latest release on GitHub (built by .github/workflows/wallet-release.yml).
  downloads: {
    windows: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe',
    mac: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg',
    extension: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip',
    all: 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest',
  },

  docs: {
    github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
    whitepaper: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/Cogita-Whitepaper.pdf',
    whitepaperText: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/WHITEPAPER.md',
    userGuide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md',
    howToBrowser: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser',
    howToWalletApp: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0b-the-wallet-app-with-ai-chat',
    howToDownloadWallet: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#get-the-wallet-on-windows-or-mac',
    howToVerify: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#5b-check-that-mining-works',
    howToInstall: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#2-install',
    howToWallet: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#3-create-your-wallet',
    howToConnect: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4-connect-your-ai',
    howToManual: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4b-manual',
    howToRemote: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#4c-web-and-mobile-apps-remote-mode',
    howToMine: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#5-start-mining',
    howToPoints: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#9-points-and-referrals-season-1',
    airdropRules: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/AIRDROP-RULES.md',
    troubleshooting: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#10-troubleshooting',
    journal: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CogitaCog.md',
    changelog: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CHANGELOG.md',
    runNode: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/DEPLOY.md',
    security: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/SECURITY.md',
    contributing: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CONTRIBUTING.md',
    issues: 'https://github.com/COGITOBLOCKS/COGITOBUILD/issues/new/choose',
    brandAssets: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/assets',
    license: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/LICENSE',
  },
};
