// Who is this request from? Used as the key for rate limits and the faucet cooldown (node policy).
//
// Rules (fixes from the Dec 2026 red-team review):
//   - Proxy headers are trusted only when the request itself arrives from a trusted proxy: loopback
//     (the Cloudflare tunnel, or Caddy, on the same machine) or an address in COGITO_TRUSTED_PROXIES.
//     A client talking to the node directly can't fake its address with a header.
//   - From a trusted proxy, CF-Connecting-IP wins (Cloudflare overwrites any client value). Otherwise
//     the LAST X-Forwarded-For entry is used: that's the one the proxy itself appended.
//   - IPv6 clients are grouped by their /64: one machine can easily have 2^64 addresses.

export interface ClientIpConfig {
  /** Trust proxy headers at all. Default: on, but only for requests from trusted proxies. */
  trustProxy: boolean;
  /** Extra proxy addresses (e.g. follower nodes) besides loopback. */
  trustedProxies: Set<string>;
}

export function clientIpConfig(env: Record<string, string | undefined> = process.env): ClientIpConfig {
  return {
    trustProxy: env.COGITO_TRUST_PROXY !== '0',
    trustedProxies: new Set((env.COGITO_TRUSTED_PROXIES ?? '').split(',').map((s) => normalizeIp(s.trim())).filter(Boolean)),
  };
}

/** Strip IPv4-mapped prefixes and zone ids; lowercase. */
export function normalizeIp(ip: string): string {
  let s = ip.trim().toLowerCase();
  if (s.startsWith('[') && s.includes(']')) s = s.slice(1, s.indexOf(']'));
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (s.startsWith('::ffff:') && s.includes('.')) s = s.slice(7);
  return s;
}

export function isLoopback(ip: string): boolean {
  const s = normalizeIp(ip);
  return s === '::1' || s.startsWith('127.');
}

/** Rate-limit key: IPv4 as is, IPv6 as its /64 prefix. */
export function rateKey(ip: string): string {
  const s = normalizeIp(ip);
  if (!s.includes(':') || s.endsWith('::/64')) return s; // IPv4, or already a /64 key (forwarded by a follower)
  // Expand "::" so the first four groups are exact.
  const [head, tail = ''] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = s.includes('::') && tail ? tail.split(':') : [];
  const groups = s.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : s.split(':');
  return `${groups.slice(0, 4).map((g) => (g || '0').replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export function clientIpFrom(remote: string | undefined, headers: Record<string, string | string[] | undefined>, cfg: ClientIpConfig): string {
  const sock = normalizeIp(remote ?? 'unknown');
  const fromProxy = cfg.trustProxy && (isLoopback(sock) || cfg.trustedProxies.has(sock));
  if (fromProxy) {
    const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const cf = first(headers['cf-connecting-ip'])?.trim();
    if (cf) return rateKey(cf);
    const xff = first(headers['x-forwarded-for']);
    const last = xff?.split(',').map((x) => x.trim()).filter(Boolean).pop();
    if (last) return rateKey(last);
  }
  return rateKey(sock);
}
