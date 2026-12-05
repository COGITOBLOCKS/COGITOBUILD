import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// Connector directories (Anthropic, OpenAI) require these on every tool.
test('every MCP tool has a title, safety annotations and a short name', async () => {
  const home = mkdtempSync(join(tmpdir(), 'cogito-ann-'));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['bin/cogito-mcp.mjs'],
    env: { ...process.env, COGITO_HOME: home, COGITO_NODE: 'http://127.0.0.1:9' } as Record<string, string>,
  });
  const c = new Client({ name: 'annotation-test', version: '1' });
  await c.connect(transport);
  try {
    const { tools } = await c.listTools();
    assert.ok(tools.length >= 10);
    for (const t of tools) {
      assert.ok(t.name.length <= 64, `${t.name} is longer than 64 characters`);
      assert.ok(t.title && t.annotations?.title, `${t.name} needs a title`);
      for (const k of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'] as const) {
        assert.equal(typeof t.annotations?.[k], 'boolean', `${t.name} needs ${k}`);
      }
      // No tool can move funds on its own: sends, referrers and names are approval requests.
      assert.equal(t.annotations?.destructiveHint, false, `${t.name} must not be destructive`);
      if (t.annotations?.readOnlyHint) assert.ok(!/request|submit|faucet/.test(t.name), `${t.name} should not be read-only`);
    }
    // Without a wallet, a tool explains what to do instead of failing silently.
    const r: any = await c.callTool({ name: 'cogito_wallet', arguments: {} });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /No Cogito wallet on this computer yet/);
  } finally {
    await c.close();
  }
});
