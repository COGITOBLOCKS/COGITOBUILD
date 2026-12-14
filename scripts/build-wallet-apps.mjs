// Copies the built wallet (src/node/public/wallet.*) into the browser extension, the Windows and Mac
// desktop app, and the Android and iOS app projects. Run with `npm run build:apps` (it runs `npm run build:web` first).
//
//   dist/extension/                              load unpacked in Chrome, Edge or Brave; zip for the stores
//   apps/desktop/www/                            bundled into the Windows and Mac app (Tauri)
//   apps/android/app/src/main/assets/www/        bundled into the Android app
//   apps/ios/CogitaWallet/www/                   bundled into the iOS app
//
// The copies are generated, so they are not committed (see .gitignore).
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'src/node/public');
const FILES = ['wallet.html', 'wallet.js', 'wallet.css', 'logo-160.png', 'logo.png', 'favicon.png', 'fonts'];
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

for (const f of ['wallet.js', 'wallet.html']) {
  if (!existsSync(join(PUB, f))) throw new Error(`${f} is missing: run npm run build:web first`);
}

function copyWallet(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of FILES) cpSync(join(PUB, f), join(dir, f), { recursive: true });
  return dir;
}

// Browser extension: the wallet in the browser's side panel (Chrome, Edge, Brave) or sidebar (Firefox).
const ext = copyWallet(join(ROOT, 'dist/extension'));
for (const f of ['background.js']) cpSync(join(ROOT, 'apps/extension', f), join(ext, f));
mkdirSync(join(ext, 'icons'), { recursive: true });
for (const s of [16, 32, 48, 128]) cpSync(join(ROOT, 'apps/extension/icons', `icon-${s}.png`), join(ext, 'icons', `icon-${s}.png`));
const manifest = JSON.parse(readFileSync(join(ROOT, 'apps/extension/manifest.json'), 'utf8'));
manifest.version = version.replace(/[^0-9.]/g, '');
writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));

copyWallet(join(ROOT, 'apps/desktop/www'));
copyWallet(join(ROOT, 'apps/android/app/src/main/assets/www'));
copyWallet(join(ROOT, 'apps/ios/CogitaWallet/www'));

console.log(`Wallet ${version} copied to:
  dist/extension                         (chrome://extensions → Developer mode → Load unpacked)
  apps/desktop/www                       (cd apps/desktop && npm ci && npm run build:windows or build:mac)
  apps/android/app/src/main/assets/www   (open apps/android in Android Studio)
  apps/ios/CogitaWallet/www              (cd apps/ios && xcodegen, then open in Xcode)`);
