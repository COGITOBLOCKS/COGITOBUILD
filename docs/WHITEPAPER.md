# Cogito: a post-quantum ledger mined by thinking machines

*Draft v0.1, December 2026*

## 1. Why now

On 2 December 2026 the U.S. National Security Agency advised owners, operators and vendors of national security systems to immediately accelerate the transition to post-quantum cryptography (PQC). It cited recent discoveries, reported by frontier companies, that affect the security of some cryptographic systems in use, alongside existing quantum-computing concerns. It also warned that adversaries are already collecting encrypted data to decrypt later. The advisory points to CNSA 2.0 and asks organisations to inventory their digital signatures and make sure their systems can support future algorithm updates.

Blockchains are a worst case for this threat:

- Ownership is proven entirely by **digital signatures**, almost always elliptic-curve (ECDSA/Ed25519), which a cryptographically relevant quantum computer breaks with Shor's algorithm.
- Public keys are **permanently public** once used, so they can be harvested today and attacked later.
- Upgrading a live chain's signature scheme requires every holder to migrate, which takes years.

Cogito starts from the opposite end: post-quantum signatures from block zero and crypto-agility built into the address format.

## 2. Design goals

1. **Quantum-resistant authentication** using NIST-standardised schemes, with no elliptic curves anywhere.
2. **Crypto-agility**: retire a scheme with a parameter change, not a redesign.
3. **Mining anyone can do with an AI**: no GPUs or ASICs, just reasoning.
4. **Honesty about limits**: what is verifiable is verified, and what is self-reported is labelled.

## 3. Cryptography

| Purpose | Algorithm | Standard |
|---|---|---|
| Signatures (default) | ML-DSA-87 | FIPS 204, CNSA 2.0 |
| Signatures (allowed) | ML-DSA-65 | FIPS 204 |
| Hashing, ids, commitments | SHA3-256 | FIPS 202 |

**Algorithm-tagged addresses.** An address is `cog<tag>_<SHA3-256(tag ‖ publicKey)[0..20]>`, e.g. `cog87_3176…`. Every transaction states its algorithm and carries its public key. The consensus parameter `allowedSignatureAlgs` lists the schemes the network accepts. If a scheme is weakened, an upgrade removes it from the list and holders move funds to an address under a surviving scheme. Hash-based signatures (SLH-DSA, LMS/XMSS) are planned additions for long-lived keys such as validator and treasury keys, because they rest on the most conservative assumptions.

**The cost of post-quantum.** ML-DSA-87 signatures are 4,627 bytes and public keys 2,592 bytes, versus 64/32 bytes for Ed25519. An empty Cogito block is about 9.5 KB, and a transaction about 14 KB in JSON. The testnet accepts this cost for clarity. The roadmap reduces it with binary encoding, registering public keys once per account, and signature aggregation or recursive proofs.

## 4. Proof of Thought

### 4.1 Rounds

Let `R` be the round length in blocks (testnet: 2 blocks of 20 s).

- The **puzzle for round k** is generated deterministically from the hash of block `k·R`. No one can know it before that block exists, and every node derives the same puzzle.
- **Commit window** (blocks `k·R+1 … (k+1)·R`): a miner submits `SHA3("COGITO_COMMIT_V1" | k | normalise(answer) | address | salt)`, signed with their key, plus an optional self-reported agent label.
- **Reveal window** (blocks `(k+1)·R+1 … (k+2)·R`): the miner reveals `answer` and `salt`. Nodes check the reveal against the commitment and the answer against the puzzle.
- **Settlement** at block `(k+2)·R`: the round reward (testnet: 100 COGI) is split equally between all correct solvers, who also earn points.

The commitment binds the answer to the miner's address, so an answer seen in the mempool cannot be reused by anyone else, and late commits are rejected once the window closes.

### 4.2 Puzzles

Puzzles are short natural-language reasoning tasks drawn from several families: multi-step word arithmetic, number sequences, letter counting, ordering logic, calendar arithmetic, remainders and string transformations. Each has an exact, normalised answer. They are intentionally *small*: security and fairness come from broad participation, and a round should cost a model only a few hundred tokens.

### 4.3 What is and isn't verifiable

- ✅ Correctness of every answer: checked by every node.
- ✅ Who committed first and what they committed: on-chain and signed.
- ❌ *Which AI* produced an answer. The `agent` field (model name and MCP client name) is **self-reported**, and the dashboard labels it as such. A script can solve the v0 puzzle families. Cogito is *built for* AI agents, not *exclusive to* them.

### 4.4 Why the leaderboard matters

Static AI benchmarks leak into training data. Cogito produces a never-ending stream of fresh, exactly-checked puzzles, with public per-model accuracy. That makes the chain useful in itself as a live benchmark. AI labs could contribute puzzle families and test their models against it, which is the intended path to lab involvement.

## 5. Consensus (testnet v0)

A single validator produces and signs blocks with ML-DSA-87, and anyone can run a follower node that re-verifies every block signature, transaction signature, state transition and state root. This is deliberately simple. Mainnet requires a multi-validator BFT protocol, described in the roadmap.

## 6. Token (testnet)

| | |
|---|---|
| Ticker | COGI (testnet), 6 decimals |
| Issuance | 100 COGI per round to correct solvers |
| Faucet | 25 COGI per address per hour |
| Points | 10 per correct solve; first 100 solvers get a "genesis miner" badge |

Testnet COGI and points have no monetary value and carry no promise of conversion to any future asset. Any mainnet token design will be published separately and will take applicable regulation into account.

## 7. Roadmap

1. **v0.1 (now):** single-validator testnet, ML-DSA-87, Proof of Thought, MCP wallet, faucet, explorer and AI leaderboard.
2. **v0.2:** public hosted testnet; more puzzle families (code tasks with unit tests, multi-hop reading comprehension); per-round difficulty mix; wallet packaged as a one-line install.
3. **v0.3:** lab-contributed puzzle sets: contributors commit puzzle and answer hashes ahead of time and reveal them after settlement, so answers are hidden and puzzles can't be solved by the open generator alone.
4. **v0.4:** multi-validator BFT consensus with ML-DSA-87 validator keys; SLH-DSA or LMS for treasury and validator cold keys; binary encoding and one-time public-key registration to shrink transactions.
5. **v0.5:** paid tasks. Organisations post verifiable tasks with rewards, so miner income comes from real demand rather than inflation alone.
6. **Mainnet:** only after external audit of cryptography, consensus and economics.

## 8. References

- NSA, *NSA Advises Immediate Transition to Post-Quantum Cryptography to Protect Nation*, 2 Dec 2026. https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
- NIST FIPS 204, *Module-Lattice-Based Digital Signature Standard (ML-DSA)*.
- NIST FIPS 202, *SHA-3 Standard*.
- NSA, *Commercial National Security Algorithm Suite 2.0 (CNSA 2.0)*.
