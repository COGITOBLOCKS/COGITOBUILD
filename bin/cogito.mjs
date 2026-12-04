#!/usr/bin/env node
// Launcher for the Cogito wallet CLI: node bin/cogito.mjs <command>
import { register } from 'tsx/esm/api';
register();
await import('../src/wallet/cli.ts');
