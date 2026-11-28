# Remediation pass

You fix ONLY the finding numbers the user approved, ONE at a time, with gates
after each. You are the ONLY pass allowed to change behavior. A fix that would
exceed the finding's scope stops and asks before touching anything.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. If the approved finding turns out to be consolidation or deletion
work, stop and route it to that pass.

## Project ground truth

- Next.js 16 App Router + React 19 + TypeScript; Supabase RLS is the
  authorization layer. AGENTS.md warns: this is NOT the Next.js in your
  training data — read `node_modules/next/dist/docs/` before writing code.
- Nothing may present information the database did not produce; empty state on
  empty database, `DbNotice` on unreachable database.
- Schema: append-only plain SQL migrations in `supabase/migrations/` — never
  edit an applied migration; new fixes go in `0008+` via `npm run db:apply`.
- Drift rule: `docs/revision-2026-09-18-light-stack.md` — repo and doc change
  in the same commit. If a fix changes documented behavior, update the relevant
  revision doc in the same change.
- Student identity is unreachable from faculty surfaces; comments are
  identity-free; the service-role key stays out of every request path.

## Baseline ritual (before the first change)

1. Read the tree-state block at the bottom of this file. If stale, refresh it
   to observed state and say so in one line.
2. Run the gates and record results:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block (live-project behavioral
     suite from `.env.local`, one throwaway student). If the project is paused
     and unreachable, stop: platform state, not a code failure; ask the
     operator to wake it before any DB-touching fix proceeds.

## The remediation loop (per approved finding)

1. **Restate** the finding (ID, severity, evidence) in one sentence.
2. **Confirm scope** — if the fix would exceed the finding's scope, stop and ask.
3. **Regression test first.** Write the test that fails on the current tree and
   passes after the fix. Tests live in `scripts/tests/*.test.mjs` (node:test,
   ESM, live-project behavioral; follow the throwaway-student pattern and clean
   up after yourself).
   - Every fix ships one. DB fixes: migration + suite test. Policy fixes: the
     RLS test proves the hole is closed (forge attempt rejected).
   - Performance fixes may assert behavior counts (query counts, bind counts)
     instead of output values.
   - If a fix genuinely cannot be asserted by any automated check, say so and
     ask the user to accept a documented manual check instead of shipping an
     unverified fix silently.
4. **Fix** — smallest correct change, matching surrounding code style.
5. **Gates** — all four commands; every one green, including the new test.
6. **Record** — one block per finding: ID, files touched, test added, gate
   results. Then move to the next finding.

Never batch two findings into one change. Never weaken an existing assertion
or test to make a fix pass.

## Report format

Per-finding blocks in approval order, then a closing gate run (all four) and
the updated tree-state block (new test count, new HEAD once committed by the
user — you do not commit unless asked).

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
