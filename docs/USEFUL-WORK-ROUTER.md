# Useful-work router

Switched off, and shadow accounting only. `src/useful-work/router.ts` picks which worker solves a paid AI task and which
other worker checks it, for a future Proof of Useful Work market (whitepaper §16.3). Nothing calls it yet. It changes no
block, transaction type, fee, reward or issuance, and Proof of Thought is untouched. It runs only with
`COGITO_USEFUL_WORK=1`, or when a test builds a `Router` with `enabled: true`.

## What it does

One `Router` serves one cohort: one task, model capability, privacy class and token-size class. The coordinator passes it
the workers that could take the job, with latency and accuracy it measured itself (`profile`: the last 100 attempts per
role, at least 30, failed or missing attempts counted as infinitely slow).

- **Who qualifies.** Online, qualified, compatible, at least 95% valid work and a finite p95 in both roles. A worker is
  fast when both role p95s are at most `fastMs` (5 s).
- **Lanes.** *Standard* uses fast workers only, at the full price (10,000 basis points). *Overflow* lets a standard job go
  to slower workers when every fast one is busy, at 60%. *Economy* takes any qualified worker, at 60%.
- **Pair rules.** The solver and the verifier must have different operators and different model providers. The pair's
  estimate, the solver's solve p95 plus the verifier's review p95, must fit the deadline left after queueing and a margin.
- **Order.** Fewest solves first; then the last honest verifier, if it ties; then fewest reviews for the verifier; then
  the verifier's solves; then the shortest estimate.
- **Shadow ledger.** `settle` records one line per job in `ledger`. Nothing is paid.

## The rules that differ from the first prototype

1. **New workers.** A worker seen for the first time starts 3 jobs (`CATCH_UP`) below the lowest count of the workers the
   router already knows in that pool, in each role, and never below zero. So it gets a short head start, not every job.
2. **Independent review.** Solver and verifier must differ by operator and by model provider, not only by worker id. A
   worker without an operator or a provider is left out.
3. **Overflow is the caller's choice.** `overflow` must be `true` or `false`; anything else is refused. It is never on by
   default, and it never extends the deadline.
4. **Economy and fast workers.** Economy picks the pair with the fewest fast workers first, so slow workers take economy
   jobs and fast ones stay free. Fairness counts are kept apart for standard work (standard and overflow) and economy work,
   and so is the verifier's turn, so economy work never lowers a fast worker's place for standard jobs. Its accepted work
   still shows in `counts`.
5. **Leases.** `propose` reserves both workers until `settle`, `release` or the end of `leaseMs` (60 s), and a reserved
   worker counts as busy for every other job. `quote` picks without reserving. A lease that ran out cannot be settled, and
   settling the same lease twice counts once.
6. **Deadline.** The estimate must be at most `deadlineMs − queueMs − marginMs`, with `queueMs` the wait still ahead and
   `marginMs` 1 s by default. Both must be zero or more.
7. **How strong the handoff is.** The last honest verifier solves next only when it ties for the fewest solves among the
   free workers. It is a tie-breaker, not a promise. In a test of 600 jobs with a random 3 to 5 of 6 workers free each
   time, it took the turn in all 296 cases where it tied, and was passed over in the 89 where it had solved more.

## Before it can be used

Durable leases and reservations across restarts, signed receipts, idempotent settlement against a funded account, timeout
recovery, several concurrent cohorts, and token-weighted balance of earnings. Candidate pairing is quadratic in the pool
size, so a large pool needs a bounded shortlist first. Any payout needs its own design, funding and review.

## Tests

`test/useful-work-router.test.ts`: the first prototype's checks, ported (even rotation over 300 jobs, economy price, busy
overflow, opt-out, deadlines, quality, two-worker rotation, missing yes, slow solve), one test for each rule above, and the
prototype's check of the chain's schedule on the testnet and on a devnet with every switch on.
