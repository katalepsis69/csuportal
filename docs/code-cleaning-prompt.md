# Code cleaning pass

Subtraction only: dead code, stray files, rot. This pass deletes proven-unused
things and nothing else. No restructuring (that is refactoring), no bug fixes
(that is remediation), no behavior changes at all.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. If the work in front of you belongs to another pass, stop and
route it there.

## Project ground truth

- Next.js 16 App Router + React 19 + TypeScript; Supabase migrations
  `0000-0007`; ESM scripts; behavioral suite in `scripts/tests/`.
- This project's history matters: the espresso theme, the Drizzle layer, the
  cron jobs, and the fabricated demo data were all already deleted. Do not
  hunt for them as if they exist; do verify no new debris of the same kind
  (invented constants, unused fallbacks, copied-once-then-abandoned files).

## Baseline ritual (before anything)

1. Read the tree-state block at the bottom of this file. If stale, refresh it
   to observed state and say so in one line.
2. Run the gates and record results:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block (live-project behavioral
     suite from `.env.local`, one throwaway student). Unreachable project = stop.

## Proof rule

Prove a thing is unused BEFORE deleting it, and show the proof in the report:

1. **References**: zero imports/calls/JSX usages (grep by symbol and by file
   name), zero dynamic reachability (`import(`, route files, `next/dynamic`).
2. **Build**: `npm run build` and `npx tsc --noEmit` stay green after removal.
3. **Tests**: suite stays green after removal.

Apply per item, one deletion per gate cycle. Anything you cannot prove is not
deleted.

## TRAPS — looks dead, is deliberately unwired. Ask before touching.

- `scripts/seed.ts` / `npm run db:seed` — unused in production; it is the
  documented optional seeder and `scripts/tests/helpers.mjs` assumes seeded
  open classes exist.
- Legacy class contract (`text-cream-*`, `border-subtle`, `.btn/.card/.table`)
  — transitional markup contract documented in `design-system/cetc-lsc/MASTER.md`.
  Not dead; rewrite is a per-page decision, not a cleaning deletion.
- `StaffScaffold` `trend`/`sparkline` props — supported today, no page passes
  them; documented as deliberately not fixed
  (`docs/revision-2026-10-18-production-hardening.md`).
- `npm run db:push` (apply-mgmt-api.mjs) vs `npm run db:apply` — two migration
  paths, both documented; the mgmt-API path is how a paused/free-tier project
  is reached when the direct URL is not.
- `status-sage`/`status-crimson`/`status-gold`/`panel2`/`muted0`/
  `shadow-beautiful-sm` in `globals.css` — look exotic, are defined aliases
  used at ~140 sites.
- `.env.example` entries — mirror of required Vercel envs, consumed by
  documentation and the operator, not by app code.
- `docs/thesis/`, `docs/superpowers/` — content directories, not code.

## Stray files

Untracked debris, build artifacts committed by accident, duplicate configs,
editor droppings. `docs/thesis/` is untracked user content — never touch it
without asking.

## Report format

One line per deletion: what, where, proof, gate result. Closing gate run.

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
