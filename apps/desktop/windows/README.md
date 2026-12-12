# 🪟 Cogita Wallet for Windows

**Download:** [Cogita-Wallet-Windows-Setup.exe](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe)
(Windows 10 and 11, 64-bit) · [Chrome extension](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip)
· [checksums](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest)

## Install

1. Run `Cogita-Wallet-Windows-Setup.exe`. It installs for your Windows account only, so it doesn't
   need administrator rights.
2. Until the installer is code-signed, Windows may show **"Windows protected your PC"**. Choose
   **More info**, then **Run anyway**.
3. Open **Cogita Wallet** from the Start menu and create a wallet or restore yours with your 24 words
   or an encrypted backup.

The app uses Microsoft Edge WebView2, which Windows 10 and 11 already have. If it's missing, the
installer downloads it. Uninstall from **Settings → Apps**. Your encrypted wallet stays in
`%LOCALAPPDATA%\com.cogitachain.wallet`; delete that folder too to remove it, after making sure you
have your 24 words.

## Check the download

```powershell
certutil -hashfile Cogita-Wallet-Windows-Setup.exe SHA256
```

Compare the result with `SHA256SUMS.txt` on the release page.

## Build

On Windows, with Node.js 22, [Rust](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) (Microsoft C++ Build Tools):

```powershell
npm ci; npm run build:apps            # in the repository root
cd apps/desktop; npm ci
npm run build:windows                 # src-tauri\target\release\bundle\nsis\Cogita Wallet_<version>_x64-setup.exe
```

The installer settings are in [`tauri.windows.conf.json`](tauri.windows.conf.json): an NSIS installer,
per-user install, WebView2 downloaded only if missing, SHA-256 file digests.

## Code signing (owner only)

Signing removes the "Windows protected your PC" warning over time. It needs a code-signing
certificate from a certificate authority, issued to the project's organisation (an OV or EV
certificate, a yearly cost; EV gets SmartScreen trust fastest). Then add these repository secrets
in **Settings → Secrets and variables → Actions**, and the release workflow signs the app and the
installer:

| Secret | Value |
|---|---|
| `WINDOWS_CERTIFICATE` | the `.pfx` file, base64-encoded |
| `WINDOWS_CERTIFICATE_PASSWORD` | the `.pfx` password |
| `WINDOWS_CERTIFICATE_THUMBPRINT` | the certificate's thumbprint |

Certificates kept on a hardware token or a cloud signing service (for example Azure Trusted Signing)
need a small change to the workflow instead: see
[Tauri's Windows signing guide](https://tauri.app/distribute/sign/windows/).
