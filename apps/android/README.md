# Cogita Wallet for Android

The same wallet as `https://cogitachain.com/wallet`, packaged as an Android app. It is a small Java
shell around Android's WebView and has no libraries of its own; the only build dependency is the
Android Gradle Plugin.

- The wallet files are served from the app at `https://appassets.androidplatform.net/assets/www/`,
  a secure origin only this app uses. The encrypted wallet is kept in the app's private storage and
  is excluded from cloud backup and device transfer (restore with the 24 words or an encrypted backup).
- Screenshots and the recent-apps preview are blocked (`FLAG_SECURE`), so the 24 words can't leak there.
- Links to other sites open in the browser. `https://cogitachain.com/pay?…` links can open the app's
  Send form, filled in, for you to confirm.

## Build

1. In the repository root: `npm ci && npm run build:apps` (copies the wallet into `app/src/main/assets/www`).
2. Open `apps/android` in Android Studio (Ladybug or newer, with Android SDK 35) and press Run, or:

```bash
cd apps/android
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
```

Run `npm run build:apps` again whenever the wallet changes.

## Publish on Google Play

This needs the owner's own accounts and keys:

1. A Google Play Console developer account (one-time registration fee; identity verification).
2. An upload key: Android Studio → Build → Generate Signed App Bundle → create a keystore. Keep it
   and its password safe and out of the repository.
3. `./gradlew bundleRelease` with that key, then upload the `.aab` in Play Console.
4. Store listing: name, screenshots, the privacy policy (`https://cogitachain.com/privacy`), the
   Data safety form (keys and the AI key stay on the device; the app talks to the Cogita node and to
   the AI provider the person chooses), and the content rating questionnaire.
5. Play's policy on blockchain apps: describe it as a testnet wallet whose coins have no value.
