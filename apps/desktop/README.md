# Cogita Wallet for Windows and Mac

The same wallet as `https://cogitachain.com/wallet`, as a desktop app. It is built with
[Tauri](https://tauri.app): a small Rust program that shows the wallet in the computer's own web view
(WebView2 on Windows, WebKit on Mac), so the download is about 10 MB instead of shipping a whole browser.

| | Folder | Download |
|---|---|---|
| 🪟 Windows 10 and 11 | [`windows/`](windows/) | [Cogita-Wallet-Windows-Setup.exe](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe) |
| 🍎 Mac (Apple silicon and Intel) | [`mac/`](mac/) | [Cogita-Wallet-Mac.dmg](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg) |

The Chrome extension for both is [`apps/extension`](../extension/), downloadable as
[Cogita-Wallet-Chrome-Extension.zip](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip).
All downloads, with SHA-256 checksums, are on the [Releases page](https://github.com/COGITOBLOCKS/COGITOBUILD/releases).

## How it keeps the wallet safe

- The wallet files are bundled into the app and served from the app's own origin (`tauri://localhost`
  on Mac, `https://tauri.localhost` on Windows). The encrypted wallet is stored there, separate from
  every browser and from the web wallet.
- The page gets **no access to the computer**: no Tauri commands or plugins are exposed to it (there is
  no capabilities file), and a strict Content Security Policy allows only the app's own scripts.
- Links to other sites open in the default browser, never inside the app (`src-tauri/src/main.rs`,
  with tests).
- Everything else is the wallet app's own safety design: see
  [docs/guide/20-wallet-app.md](../../docs/guide/20-wallet-app.md).

## Layout

```
apps/desktop/
├── package.json            Tauri CLI and the build:windows / build:mac scripts
├── src-tauri/              the app (shared by Windows and Mac)
│   ├── src/main.rs         opens the wallet window; link rules
│   ├── tauri.conf.json     name, version (from the root package.json), CSP, icons
│   └── icons/              made from build/icon.png with `npx tauri icon`
├── windows/                Windows installer settings and signing notes
├── mac/                    Mac app settings and signing notes
└── www/                    the wallet, copied in by `npm run build:apps` (not committed)
```

## Build it yourself

You need Node.js 22, [Rust](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system.

```bash
npm ci && npm run build:apps          # in the repository root: builds the wallet into apps/desktop/www
cd apps/desktop && npm ci
npm run dev                           # try it in a window
npm run build:windows                 # on Windows: src-tauri/target/release/bundle/nsis/*-setup.exe
npm run build:mac                     # on a Mac: src-tauri/target/universal-apple-darwin/release/bundle/dmg/*.dmg
```

## Releases

`.github/workflows/wallet-release.yml` builds the Windows installer, the Mac app and the extension zip
on GitHub's own Windows, Mac and Linux machines, and publishes them with a `SHA256SUMS.txt` file as the
release `wallet-v<version>` whenever a change to the wallet reaches `main`. Pull requests only build
and test. The website's download buttons always point to the latest release.
