# 🍎 Cogita Wallet for Mac

**Download:** [Cogita-Wallet-Mac.dmg](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg)
(Apple silicon and Intel, macOS 10.15 or newer) · [Chrome extension](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip)
· [checksums](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest)

## Install

1. Open `Cogita-Wallet-Mac.dmg` and drag **Cogita Wallet** to **Applications**.
2. Open it from Applications. Until the app is signed and notarized, macOS says it can't check the
   app for malicious software. Click **Done**, open **System Settings → Privacy & Security**, scroll
   down and choose **Open Anyway** next to Cogita Wallet, then confirm. You only do this once.
3. Create a wallet or restore yours with your 24 words or an encrypted backup.

To remove it, drag the app to the Trash. Your encrypted wallet stays in
`~/Library/WebKit/com.cogitachain.wallet`; delete that folder too, after making sure you have your
24 words.

## Check the download

```bash
shasum -a 256 Cogita-Wallet-Mac.dmg
```

Compare the result with `SHA256SUMS.txt` on the release page.

## Build

On a Mac, with Node.js 22, [Rust](https://rustup.rs) and Xcode's command line tools
(`xcode-select --install`):

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm ci && npm run build:apps          # in the repository root
cd apps/desktop && npm ci
npm run build:mac                     # src-tauri/target/universal-apple-darwin/release/bundle/dmg/*.dmg
```

The app settings are in [`tauri.macos.conf.json`](tauri.macos.conf.json): one universal app for Apple
silicon and Intel, the hardened runtime, and ad-hoc signing (`"signingIdentity": "-"`) so it runs on
Apple silicon without a certificate.

## Signing and notarization (owner only)

Signing with a Developer ID and notarizing with Apple removes the "can't check the app" step. It
needs a paid Apple Developer Program membership for the project's organisation, a **Developer ID
Application** certificate, and an app-specific password for the Apple account. Then add these
repository secrets in **Settings → Secrets and variables → Actions**, and the release workflow
signs and notarizes the app:

| Secret | Value |
|---|---|
| `APPLE_CERTIFICATE` | the Developer ID certificate exported as `.p12`, base64-encoded |
| `APPLE_CERTIFICATE_PASSWORD` | the `.p12` password |
| `APPLE_SIGNING_IDENTITY` | for example `Developer ID Application: Cogita Chain (TEAMID)` |
| `APPLE_ID` | the Apple account email |
| `APPLE_PASSWORD` | an app-specific password for that account |
| `APPLE_TEAM_ID` | the 10-character team ID |

More detail: [Tauri's macOS signing guide](https://tauri.app/distribute/sign/macos/).
