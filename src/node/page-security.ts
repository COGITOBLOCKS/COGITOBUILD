// Browser protections for everything this node serves (node policy, not consensus).
import { createHash } from 'node:crypto';

/** Sent with every answer: pages, assets and API. */
export const BASE_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  // No other site may show these pages in a frame, where it could trick people into clicking.
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // Browsers ignore this on plain http, so a local node is not affected.
  'strict-transport-security': 'max-age=31536000',
};

const cache = new Map<string, string>();

/**
 * Content-Security-Policy for one page: only scripts from this server, plus the page's own inline
 * scripts by their exact hash. An injected script does not run, and pages can talk only to this node.
 * `anyApi`: the wallet also talks to the AI provider and the node address its owner chose.
 * `analytics`: allows Cloudflare Web Analytics, which Cloudflare adds to pages on its way to the visitor.
 * Never set it for pages that handle secret keys.
 */
export function pagePolicy(html: string, opts: { anyApi?: boolean; analytics?: boolean } = {}): string {
  const key = `${opts.anyApi ? 'any' : 'own'}|${opts.analytics ? 'stats' : ''}|${createHash('sha256').update(html).digest('base64')}`;
  const known = cache.get(key);
  if (known) return known;
  const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`);
  const policy = [
    "default-src 'self'",
    ["script-src 'self'", ...new Set(inline), ...(opts.analytics ? ['https://static.cloudflareinsights.com'] : [])].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${opts.anyApi ? ' https: http://localhost:* http://127.0.0.1:*' : ''}${opts.analytics ? ' https://cloudflareinsights.com' : ''}`,
    "object-src 'none'",
    "base-uri 'self'", // the 404 page sets its own base address
    "form-action 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  if (cache.size > 100) cache.clear();
  cache.set(key, policy);
  return policy;
}
