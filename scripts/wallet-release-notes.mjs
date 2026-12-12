// Writes the notes for a wallet release (used by .github/workflows/wallet-release.yml):
//   node scripts/wallet-release-notes.mjs <version> <SHA256SUMS.txt>
import { readFileSync } from 'node:fs';

const [version, sumsFile] = process.argv.slice(2);
if (!version || !sumsFile) throw new Error('usage: wallet-release-notes.mjs <version> <SHA256SUMS.txt>');
const sums = readFileSync(sumsFile, 'utf8').trim();
const guide = 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/USER_GUIDE.md#0b-the-wallet-app-with-ai-chat';
const dl = (f) => `https://github.com/COGITOBLOCKS/COGITOBUILD/releases/download/wallet-v${version}/${f}`;

process.stdout.write(`The Cogita Wallet ${version}: the non-custodial Cogita Chain testnet wallet with an AI chat. Send, receive, stake, buy .cog names and mine with your own AI. Your 24 words and keys stay encrypted on your computer, and nothing moves until you tap Confirm.

Testnet only: COGITA has no monetary value.

## 🪟 Windows

| Download | What it is |
|---|---|
| [**Cogita-Wallet-Windows-Setup.exe**](${dl('Cogita-Wallet-Windows-Setup.exe')}) | Desktop app for Windows 10 and 11 |
| [**Cogita-Wallet-Chrome-Extension.zip**](${dl('Cogita-Wallet-Chrome-Extension.zip')}) | Extension for Chrome, Edge and Brave |

Run the installer. If Windows shows "Windows protected your PC", choose **More info**, then **Run anyway**.

## 🍎 Mac

| Download | What it is |
|---|---|
| [**Cogita-Wallet-Mac.dmg**](${dl('Cogita-Wallet-Mac.dmg')}) | Desktop app for Apple silicon and Intel Macs (macOS 10.15 or newer) |
| [**Cogita-Wallet-Chrome-Extension.zip**](${dl('Cogita-Wallet-Chrome-Extension.zip')}) | Extension for Chrome, Edge and Brave |

Open the .dmg and drag **Cogita Wallet** to Applications. The first time, if macOS says it can't check the app, open **System Settings → Privacy & Security** and choose **Open Anyway**.

## 🧩 Chrome extension (Windows and Mac)

Unzip the file, open \`chrome://extensions\` (or \`edge://extensions\`), turn on **Developer mode**, choose **Load unpacked** and pick the unzipped folder. Click the Cogita icon to open the wallet in the side panel.

Step-by-step guide: [The wallet app with AI chat](${guide})

## Checksums (SHA-256)

\`\`\`
${sums}
\`\`\`

Check a download: \`certutil -hashfile Cogita-Wallet-Windows-Setup.exe SHA256\` on Windows, \`shasum -a 256 Cogita-Wallet-Mac.dmg\` on Mac. Every file is built from this repository's source by GitHub Actions.
`);
