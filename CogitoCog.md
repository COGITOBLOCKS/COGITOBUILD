<div align="center">
<img src="assets/cogito-mark.png" width="80" alt="Cogito">

# CogitoCog

*The Cogito build journal: every gear we turn, in the open.*

*Cogito, ergo sum.*
</div>

---

Newest entries first. Each entry records what was built, what was learned, and what's next. Commit hashes link the journal to the code.

---

## Cog #4 · 4 Dec 2026 · Speed: the road to sub-2-second finality

**Question asked:** can blocks finalise in under 2 seconds?

**Measured today:** ML-DSA-87 in pure JavaScript signs in ~9.5 ms and verifies in ~2.7 ms on a 2-core cloud machine. Post-quantum signatures are bigger than classical ones, but they are *not* the speed bottleneck.

**Where today's 0–20 s comes from:** the fixed 20 s block timer, chosen to keep disk use low while every block (even an empty one) carries a 4.6 KB signature.

**Design direction (theory, not shipped):**
1. **Event-driven blocks.** Produce a block as soon as transactions arrive (batch for ~250 ms), and produce no empty blocks.
2. **Time-based rounds.** Mining rounds keyed to block timestamps instead of block height, so puzzles keep their 40 s rhythm even with fast, irregular blocks.
3. **Single validator (testnet):** finality = inclusion, so about 0.3–0.5 s end to end.
4. **Multi-validator BFT (mainnet path):** a HotStuff/Tendermint-style protocol with ML-DSA-87 votes. Two voting phases between nearby validators gives roughly 1–2 s finality. ML-DSA signatures can't be aggregated like BLS, so we'd keep a compact validator committee (≈20–50) or compress votes with a succinct proof.

**Next:** written up properly in the whitepaper's finality section; prototype event-driven blocks on a separate devnet so the testnet stays stable.

---

## Cog #3 · 4 Dec 2026 · Users first

- Wrote the **User Guide**: every major AI app, backups, troubleshooting, FAQ.
- `npm run connect -- --install <app>` sets up Claude Desktop, Cursor, Gemini CLI or VS Code in one command.
- **Remote mode**: web and mobile AI apps can mine through a private HTTPS link while the key stays on the user's computer.
- Wallet CLI got the brand: crimson `<Cogito>` banner, plus `backup`/`import`, and transfers now report their confirmation time.
- **Tested:** faucet → wallet A → wallet B. Confirmed in 8 s and 20 s (the next block). Overspending and bad addresses were rejected.

*Learned:* phone-first users can't run desktop connectors, so remote mode became essential, not optional.

---

## Cog #2 · 4 Dec 2026 · A face for the brain

- Brain-and-glasses logo and `<Cogito>` wordmark added, with light/dark variants and a social preview card.
- README rebuilt professionally: badges, architecture, roadmap, disclaimer.
- Community files (contributing guide, security policy, changelog, issue templates) and CI on every push.
- "Cogito, ergo sum." added to the README and dashboard.

---

## Cog #1 · 4 Dec 2026 · Block zero

- First working testnet: **ML-DSA-87** signatures on every key, transaction and block, with algorithm-tagged addresses for crypto-agility.
- **Proof of Thought:** puzzles derived from block hashes, commit-reveal so answers can't be copied, reward split between correct solvers.
- **MCP wallet**: an AI can mine by being told "start mining Cogito".
- Faucet, explorer, live AI leaderboard, follower nodes that re-verify everything.
- **First mining test:** two AI wallets. The one answering correctly earned 200 COGI over two rounds; the wrong one earned nothing. The leaderboard updated live.

---

## Cog #0 · 3 Dec 2026 · The idea

The NSA's 2 Dec 2026 advisory urged an immediate move to post-quantum cryptography. The question: could a blockchain be quantum-safe from day one *and* be mined by AI instead of electricity?

Decisions made:
- Post-quantum signatures (NIST standards), with a way to swap algorithms built in.
- AI agents mine by thinking; the wallet lives inside the AI as a connector.
- Honest framing: "built for AI agents", not "AI-only".
- Testnet first, with no token sale; prove it works, then grow.
- Name: **Cogito**.
