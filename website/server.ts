import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Where the Cogita node lives. Override with COGITA_NODE_URL, e.g.
 *   COGITA_NODE_URL=http://127.0.0.1:7777
 * Best setup: serve dist/ from the node itself (it already exposes /api/*),
 * then this proxy is not needed at all. See AI_INTEGRATION_GUIDE.md.
 */
const UPSTREAM_BASE = (process.env.COGITA_NODE_URL || 'https://cogitachain.com').replace(/\/+$/, '');
const PORT = Number(process.env.PORT || 3000);
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.argv.includes('--production');

/** Only trust X-Forwarded-For when this server itself sits behind a known proxy. */
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

const SAFE_ID = /^[a-zA-Z0-9._-]+$/;

interface CacheEntry {
  expiresAt: number;
  status: number;
  body: unknown;
}

const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 2000;

function clientIp(req: Request): string {
  const cf = req.header('cf-connecting-ip');
  if (cf) return cf.trim();
  return (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

/** Tiny in-memory fixed-window rate limiter (no extra dependency). */
function rateLimit(windowMs: number, max: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = clientIp(req);
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 10000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment.' });
      return;
    }
    next();
  };
}

async function fetchUpstream(
  upstreamPath: string,
  init: RequestInit = {},
  timeoutMs = 7000,
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${UPSTREAM_BASE}${upstreamPath}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init.headers || {}) },
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: 'Invalid response from testnet node' };
    }
    return { status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUpstreamCached(upstreamPath: string, ttlMs: number) {
  const now = Date.now();
  const cached = cache.get(upstreamPath);
  if (cached && cached.expiresAt > now) {
    return { status: cached.status, data: cached.body };
  }
  const result = await fetchUpstream(upstreamPath);
  if (result.status >= 200 && result.status < 300) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k);
      if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
    }
    cache.set(upstreamPath, { expiresAt: now + ttlMs, status: result.status, body: result.data });
  }
  return result;
}

const offline = (res: Response, error = 'Public testnet node is currently unreachable.') =>
  res.status(503).json({ ok: false, offline: true, error });

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  if (TRUST_PROXY) app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use('/api', rateLimit(60_000, 240));

  const proxyGet = (route: string, upstreamPath: string, ttlMs: number) => {
    app.get(route, async (_req: Request, res: Response) => {
      try {
        const { status, data } = await fetchUpstreamCached(upstreamPath, ttlMs);
        res.status(status).json(data);
      } catch {
        offline(res);
      }
    });
  };

  // The same short lists that useCogitaNetwork.ts asks for.
  proxyGet('/api/status', '/api/status', 2000);
  proxyGet('/api/blocks', '/api/blocks?limit=8', 3000);
  proxyGet('/api/rounds', '/api/rounds?limit=8&summary=1', 3000);
  proxyGet('/api/leaderboard', '/api/leaderboard?limit=10', 5000);
  proxyGet('/api/miners/live', '/api/miners/live?limit=12', 3000);

  const proxyParam = (
    route: string,
    param: string,
    pattern: RegExp,
    maxLen: number,
    build: (v: string) => string,
    ttlMs: number,
    invalidMsg: string,
  ) => {
    app.get(route, async (req: Request, res: Response) => {
      const value = String(req.params[param] || '').trim();
      if (!value || value.length > maxLen || !pattern.test(value)) {
        res.status(400).json({ ok: false, valid: false, error: invalidMsg, problem: invalidMsg });
        return;
      }
      try {
        const { status, data } = await fetchUpstreamCached(build(value), ttlMs);
        res.status(status).json(data);
      } catch {
        offline(res, "Can't reach the testnet node right now.");
      }
    });
  };

  proxyParam('/api/block/:height', 'height', /^\d{1,12}$/, 12, (v) => `/api/block/${v}`, 10000, 'Invalid block height.');
  proxyParam('/api/round/:round', 'round', /^\d{1,12}$/, 12, (v) => `/api/round/${v}`, 5000, 'Invalid round number.');
  proxyParam('/api/account/:address', 'address', SAFE_ID, 160, (v) => `/api/account/${encodeURIComponent(v)}`, 4000, 'Invalid cog87_ address or .cog name.');
  proxyParam('/api/name/:name', 'name', SAFE_ID, 64, (v) => `/api/name/${encodeURIComponent(v)}`, 2000, 'Use letters, numbers, dots, hyphens or underscores.');

  // Faucet: strict local limit, and pass the visitor's address on so the node's
  // own per-client limits apply to the visitor rather than to this server.
  app.post('/api/faucet', rateLimit(60 * 60 * 1000, 3), async (req: Request, res: Response) => {
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    if (!address || address.length > 160 || !SAFE_ID.test(address)) {
      res.status(400).json({ ok: false, error: 'Enter a valid cog87_ address or name.cog.' });
      return;
    }
    try {
      const { status, data } = await fetchUpstream(
        '/api/faucet',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': clientIp(req) },
          body: JSON.stringify({ address }),
        },
        8000,
      );
      res.status(status).json(data);
    } catch {
      offline(res, "Can't reach the testnet node right now.");
    }
  });

  // Pages that live on the node itself (mining, explorer, points...). When this site runs on its own,
  // send visitors to the node's copy.
  const NODE_PAGES = ['/mine', '/wallet', '/scan', '/miners', '/points', '/validators', '/roadmap', '/privacy', '/teams', '/pay', '/u', '/classic', '/docs', '/docs/*'];
  app.get(NODE_PAGES, (req: Request, res: Response) => {
    res.redirect(302, `${UPSTREAM_BASE}${req.originalUrl}`);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Unknown endpoint.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), { maxAge: '1y', immutable: true }),
    );
    app.use(express.static(distDir, { maxAge: '1h', index: false }));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Cogita Chain web server on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'}) → node ${UPSTREAM_BASE}`,
    );
  });
}

startServer();
