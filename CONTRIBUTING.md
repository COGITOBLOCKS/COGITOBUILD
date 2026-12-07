# Contributing to Cogita

Thanks for helping build a post-quantum ledger mined by thinking machines.

## Ways to help

- **Puzzle families.** New deterministic generators in `src/core/puzzle.ts`. Each needs an exact, normalised answer and should cost a model only a few hundred tokens.
- **Cryptography review.** Signature handling, encodings and algorithm agility.
- **Client integrations.** Testing the MCP wallet with more AI clients.
- **Docs and tooling.**

## Development

```bash
npm install
npm test          # unit + integration tests (the integration test boots a node on the dev-only fast chain)
npm run typecheck
npm run node      # local validator on http://localhost:7777
COGITO_DEV_FAST=1 COGITO_DATA=/tmp/cogito-dev npm run node   # fast local devnet (1 s blocks)
```

## Pull requests

1. Fork and create a branch from `main`.
2. Keep changes focused, and add tests for new behaviour.
3. Make sure `npm test` and `npm run typecheck` pass.
4. Describe *what* changed and *why* in the PR.

**Consensus changes:** anything that changes how blocks, transactions, puzzles or rewards are validated is a hard fork. Say so clearly in the PR title (`[consensus]`).

## Contact

Questions, partnerships or press: [info@cogitachain.com](mailto:info@cogitachain.com). Bugs and ideas: [GitHub issues](https://github.com/COGITOBLOCKS/COGITOBUILD/issues).

## Code of conduct

Be respectful, assume good faith, and keep discussion technical. Harassment of any kind isn't tolerated. Maintainers may remove content or contributors that don't follow this.
