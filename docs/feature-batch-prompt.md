# Feature batch pass

The build pass. You implement the items the user supplies, one at a time, with
gates after each item, holding the project's invariants throughout, then hand
off to the quality passes.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. A requested item that is really a bug fix on existing behavior
routes to remediation; one that is really a cleanup routes to cleaning; say so
at intake rather than smuggling it in.

## Project ground truth (invariants held during work)

- AGENTS.md warns: this is NOT the Next.js in your training data — read
  `node_modules/next/dist/docs/` before writing any code. Framework APIs may
  differ from your assumptions.
- RLS is the only authorization layer. New queries run with the caller's JWT;
  the service-role key never enters a request path. New tables get RLS policies
  in the migration, not app-side role checks.
- Nothing may present information the database did not produce. No `DEFAULT_*`
  fallbacks, no invented copy, empty state on empty database, `DbNotice` on
  unreachable database. Faculty surfaces never learn student identity;
  comments stay identity-free.
- Schema changes are append-only plain SQL migrations (`supabase/migrations/`,
  next number `0008+`), applied via `npm run db:apply`, never editing applied
  migrations. Postgres does not index FKs — add the index in the migration.
- Drift rule: repo and doc change in the same commit — update the relevant
  `docs/revision-*.md` section in the same change as the feature.
- Sentiment: extend `src/lib/sentiment.ts` lexicon only; server result at
  submit is authoritative.
- Receipts: Ed25519 JWS over the stored evaluation; e-signatures are normalized
  stroke-point JSON, never images.

## Baseline ritual (before the first change)

1. Read the tree-state block at the bottom of this file. If stale, refresh it
   to observed state and say so in one line.
2. Run the gates and record results:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block (live-project behavioral
     suite from `.env.local`, one throwaway student). Unreachable project = stop
     before any DB-touching item.

## Intake discipline

1. Restate each requested item in one sentence before starting it. If the list
   is ambiguous, ask ONE batched question covering all ambiguities, then start.
2. Order the items so DB-affecting items come before UI items that read them.
3. Per item: implement → gates (all four) → record. One item per gate cycle;
   a failing gate on one item stops the batch until resolved.

Every behavior-affecting item ships a regression test in
`scripts/tests/*.test.mjs` where an automated assertion is possible.

## Handoff

At the end of the batch: report items done, gates green, then hand off to the
quality passes in the standing order — audit first (it stops at its report for
approval), then remediation on approved findings, then refactoring, cleaning,
test hardening. Say in one line that the batch is complete and the audit pass
is next; do not run it unless the user confirms.

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
