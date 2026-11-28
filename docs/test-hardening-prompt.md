# Test hardening pass

Additive tests only. Source stays READ-ONLY in this pass. A test that needs a
source change becomes a finding for the remediation pass instead — you do not
edit source to make a test possible.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. This pass only adds tests.

## Project ground truth

- Suite: `node --test --test-concurrency=1 scripts/tests/*.test.mjs` (node:test,
  ESM). Files: `flows.test.mjs` (draft → submit → dedupe → persistence),
  `rls.test.mjs` (policy behavior), `sentiment.test.mjs` (pure lexicon).
- The suite is behavioral against the LIVE Supabase project read from
  `.env.local`. It creates and removes one throwaway student
  (`createTestStudent`/`cleanupTestStudent` in `helpers.mjs`); new DB tests
  follow that pattern and clean up after themselves. A paused free-tier project
  reports as unreachable: platform state, stop and ask the operator.
- RLS is the authorization layer; tests assert policy outcomes through real
  client sessions, not by reading SQL.
- Sentiment tests are pure and need no database.

## Baseline ritual (before anything)

1. Read the tree-state block at the bottom of this file. If stale, refresh it
   to observed state and say so in one line.
2. Run the gates and record results:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block.

## Test-gap intake

If an audit report exists, execute its **test gaps** category verbatim. If not,
derive gaps from these known uncovered surfaces (past register items):

- `/verify/[id]` receipt path (no test has ever covered it).
- `rpc_history` branch order (faculty-vs-subject detailed reports).
- Eval-window edges: opens_at/closes_at boundaries and manual override.
- Comment-attribution forging attempt (insert with mismatched
  section_subject_id/semester_id must fail).
- Cache invalidation behavior after admin writes.
- Draft hash chain persistence.

Also sweep for: closed findings that shipped no regression test, crash paths in
the throwaway-student cleanup (a crashed run must not leak the test student),
and RLS tables with no policy test.

## Rules

- Additive only: new `test()` blocks and, if needed, new helper functions.
  Existing assertions are never weakened; existing tests are never deleted.
- Source is read-only. If coverage requires a change (an export, a hook, a
  refactor), write the finding for remediation instead and skip that test.
- Each new test states in a comment what bug it would have caught.
- Never leave the throwaway student behind: cleanup in `finally`, and on a
  crash the next run must still be able to clean up (the helpers' cleanup
  pattern is idempotent — verify, do not assume).

## Report format

Tests added (file, test name, what it covers, what bug it would catch), new
suite count (old → new), gate results.

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
