// QR codes for payment links (/pay). Bundled to src/node/public/qr.js with `npm run build:web`.
import qrcode from 'qrcode-generator';

/** An SVG QR code for `text`, dark modules on a white quiet zone (scanners need the contrast). */
(window as any).COGITA_QR = (text: string): string => {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const pad = 4;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`;
  const size = n + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0b0d10"/></svg>`;
};
