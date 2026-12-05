// ─────────────────────────────────────────────────────────────────────────────
//  Cogito site settings: edit this one file to update every page.
//
//  • Social links: paste the real URL in place of ''. An empty link still shows
//    its icon (dimmed, "coming soon"), so the footer layout never changes.
//  • api: leave '' when the pages are served by a Cogito node. If you host the
//    website on its own (Vercel, Netlify, Cloudflare Pages…), put the public node
//    URL here, e.g. 'https://testnet.example.com'.
//  • pages: change to '/scan.html' style paths if your host has no clean URLs
//    (e.g. GitHub Pages).
// ─────────────────────────────────────────────────────────────────────────────
window.COGITO = {
  api: '',

  pages: {
    home: '/',
    scan: '/scan',
    points: '/points',
  },

  social: {
    x: '',          // e.g. 'https://x.com/yourhandle'
    telegram: '',   // e.g. 'https://t.me/yourgroup'
    discord: '',    // e.g. 'https://discord.gg/yourinvite'
    youtube: '',
    medium: '',     // blog
    reddit: '',
    farcaster: '',
    email: '',      // e.g. 'hello@yourdomain.com'
    github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
  },

  docs: {
    github: 'https://github.com/COGITOBLOCKS/COGITOBUILD',
    whitepaper: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/Cogito-Whitepaper.pdf',
    whitepaperText: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/WHITEPAPER.md',
    userGuide: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md',
    journal: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CogitoCog.md',
    changelog: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CHANGELOG.md',
    runNode: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/DEPLOY.md',
    security: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/SECURITY.md',
    contributing: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/CONTRIBUTING.md',
    issues: 'https://github.com/COGITOBLOCKS/COGITOBUILD/issues/new/choose',
    brandAssets: 'https://github.com/COGITOBLOCKS/COGITOBUILD/tree/main/assets',
    license: 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/LICENSE',
  },
};
