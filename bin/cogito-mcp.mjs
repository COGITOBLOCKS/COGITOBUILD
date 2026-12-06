#!/usr/bin/env node
// Launcher for the Cogita MCP wallet. Point your AI client at this file:
//   { "command": "node", "args": ["/absolute/path/to/cogito/bin/cogito-mcp.mjs"] }
import { register } from 'tsx/esm/api';
register();
await import('../src/wallet/mcp.ts');
