# Security Policy

Cogita is experimental, testnet-only software. Even so, we take security reports seriously, especially anything affecting signatures, consensus or wallet key handling.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Instead, use GitHub's private reporting: **Security → Report a vulnerability** on this repository, or email **[info@cogitachain.com](mailto:info@cogitachain.com)** with "Security" in the subject.

Include:
- a description of the issue and its impact
- steps to reproduce or a proof of concept
- affected version or commit

We aim to acknowledge reports within 72 hours.

## Past reviews

- [28 December 2026 code and chain audit](docs/AUDIT-2026-12-28.md): open and fixed findings, the upgrade path and the mainnet plan.
- [December 2026 security review](docs/SECURITY-REVIEW.md): external code audit plus two independent red teams. Coins, signatures and blocks held up; the availability and fairness findings are all fixed (v0.5.0, v0.5.1).

## Scope

In scope: `src/core` (cryptography, transactions, consensus, puzzles), `src/node`, `src/wallet`.

Out of scope: testnet COGITA balances (no monetary value), denial-of-service against the public testnet node, and third-party dependencies (please report those upstream).
