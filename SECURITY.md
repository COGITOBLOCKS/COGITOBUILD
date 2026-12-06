# Security Policy

Cogita is experimental, testnet-only software. Even so, we take security reports seriously, especially anything affecting signatures, consensus or wallet key handling.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Instead, use GitHub's private reporting: **Security → Report a vulnerability** on this repository.

Include:
- a description of the issue and its impact
- steps to reproduce or a proof of concept
- affected version or commit

We aim to acknowledge reports within 72 hours.

## Scope

In scope: `src/core` (cryptography, transactions, consensus, puzzles), `src/node`, `src/wallet`.

Out of scope: testnet COGITA balances (no monetary value), denial-of-service against the public testnet node, and third-party dependencies (please report those upstream).
