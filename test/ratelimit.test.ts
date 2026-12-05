import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../src/node/ratelimit.ts';

test('rate limiter: burst, refill and per-client buckets', () => {
  const rl = new RateLimiter({ perMinute: 60, burst: 3 }); // 1 token per second
  const t = 1_000_000;
  assert.equal(rl.take('a', t), 0);
  assert.equal(rl.take('a', t), 0);
  assert.equal(rl.take('a', t), 0);
  const wait = rl.take('a', t);
  assert.ok(wait > 0 && wait <= 1000, `wait ${wait}`);
  assert.equal(rl.take('b', t), 0, 'another client has its own bucket');
  assert.equal(rl.take('a', t + 1000), 0, 'one token back after a second');
  assert.ok(rl.take('a', t + 1000) > 0);
  assert.equal(rl.take('a', t + 60_000), 0, 'refills, but never above burst');
  assert.equal(rl.take('a', t + 60_000), 0);
  assert.equal(rl.take('a', t + 60_000), 0);
  assert.ok(rl.take('a', t + 60_000) > 0);
});

test('rate limiter: memory stays bounded', () => {
  const rl = new RateLimiter({ perMinute: 10, burst: 1, maxClients: 100, idleMs: 1000 });
  for (let i = 0; i < 1000; i++) rl.take(`ip${i}`, 5000 + i);
  assert.ok(rl.size <= 101, `size ${rl.size}`);
  assert.throws(() => new RateLimiter({ perMinute: 0, burst: 1 }));
});
