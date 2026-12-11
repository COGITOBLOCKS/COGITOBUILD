# Cogita Wallet browser extension

The same wallet as `https://cogitachain.com/wallet`, in the browser's side panel. Keys, the AI key
and the mining token are stored only encrypted with your password, in the extension's own storage.

## Build and try it

```bash
npm ci
npm run build:apps        # builds the wallet and writes dist/extension
```

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**
  and pick `dist/extension`. Click the Cogita icon to open the side panel.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, pick
  `dist/extension/manifest.json`. The wallet opens in the sidebar.

## Permissions

- `sidePanel`: to open the wallet next to the page you are on.
- Host access to `cogitachain.com` and the listed AI providers, so the wallet can reach them. A custom
  node or AI server asks for access to that one address when you save it.
- No access to the pages you browse. The extension has no content scripts.

## Publishing

Publishing needs the owner's own developer accounts. Zip the contents of `dist/extension` and upload:

- Chrome Web Store developer account (one-time registration fee), then the Developer Dashboard.
- Microsoft Edge Add-ons (Partner Center account, free).
- Firefox Add-ons (addons.mozilla.org account, free).

Each store asks for a privacy policy link (`https://cogitachain.com/privacy`), screenshots and a short
explanation of the host permissions.
