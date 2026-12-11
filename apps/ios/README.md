# Cogita Wallet for iPhone and iPad

The same wallet as `https://cogitachain.com/wallet`, packaged as an iOS app: a small SwiftUI shell
around WKWebView with no third-party libraries.

- The wallet files are bundled in the app and served at `cogita://wallet/`, so the page has its own
  origin and storage, separate from Safari and every website.
- Links to other sites open in Safari. Copy buttons use the system clipboard, cleared after 2 minutes.
- `https://cogitachain.com/pay?…` links can open the Send form, filled in, once Universal Links are
  set up (see Publishing).

## Build (needs a Mac with Xcode 15 or newer)

```bash
npm ci && npm run build:apps            # in the repository root: copies the wallet into CogitaWallet/www
brew install xcodegen
cd apps/ios && xcodegen                 # writes CogitaWallet.xcodeproj
open CogitaWallet.xcodeproj
```

Pick your team under Signing & Capabilities, choose a simulator or your iPhone, and press Run.
Run `npm run build:apps` again whenever the wallet changes.

## Publish on the App Store

This needs the owner's own accounts:

1. An Apple Developer Program membership (yearly fee) for the organisation, with a D-U-N-S number
   for an organisation account.
2. In App Store Connect: a new app with bundle ID `com.cogitachain.wallet`, the privacy policy
   (`https://cogitachain.com/privacy`), the App Privacy answers (keys and the AI key stay on the
   device; the app talks to the Cogita node and to the AI provider the person chooses), screenshots,
   and the age rating.
3. In Xcode: Product → Archive → Distribute App → App Store Connect, then TestFlight, then submit.
4. App Review: describe it as a testnet wallet whose coins have no value and that nothing can be
   bought with real money in the app.
5. Optional, for payment links: add the Associated Domains capability (`applinks:cogitachain.com`)
   and serve `/.well-known/apple-app-site-association` from the node with the team ID.
