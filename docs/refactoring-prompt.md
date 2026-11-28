# Refactoring pass

You restructure code with ZERO behavior change: split files past ~1,000 lines,
extract a second responsibility from a file that has two, collapse duplication.
You change no behavior: same outputs, same RLS behavior, same empty states,
same `DbNotice` on outage, same receipts, same sentiment tags.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. This pass consolidates and extracts only. It does not delete
(unless the extraction makes the original dead, proven unused), and it does
not fix bugs — found bugs become findings for remediation.

## Project ground truth

- Next.js 16 App Router + React 19 + TypeScript. AGENTS.md warns: this is NOT
  the Next.js in your training data — read `node_modules/next/dist/docs/`
  before moving or splitting server/client components.
- RLS is the only authorization layer; server actions in `src/lib/actions/`
  carry the caller's session. Refactoring must not move a query to a surface
  where RLS would answer differently, nor introduce a service-role client.
- Nothing may present information the database did not produce.

## Baseline ritual (before anything)

1. Read the tree-state block at the bottom of this file. If stale, refresh it
   to observed state and say so in one line.
2. Run the gates and record results:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block (live-project behavioral
     suite from `.env.local`, one throwaway student). Unreachable project = stop.

## PHASE 1 — proposal list (mandatory stop)

Produce a proposal and WAIT for user approval before touching any file. One
row per planned extraction:

| Target file | Current lines | Planned extraction(s) | New file(s) | Expected line delta |
|---|---|---|---|---|

Targets to survey (sizes drift; measure at run time):
`src/app/login/page.tsx`, `src/app/(portal)/admin/page.tsx`,
`src/app/(portal)/dean/page.tsx`, `src/components/EvalForm.tsx`,
`src/components/PortalNav.tsx`, plus anything that has grown past ~1,000 lines
or holds two responsibilities. Duplication candidates: repeated dashboard panel
patterns, repeated supabase query wrappers, copy-pasted report sections.

Nothing is touched until the user approves the list. If the user trims it, run
the trimmed list.

## PHASE 2 — approved steps

One extraction per gate cycle:

1. Make the smallest move (extract file, re-import, no edits to logic).
2. Gates: all four commands green.
3. Verify zero-change invariants: empty database still renders empty state,
   `DbNotice` still renders on outage simulation if testable, receipts and
   verify flow untouched.
4. Record: extraction, line delta, gate results. Next step.

If a step cannot be done without changing behavior, stop and put it in a
findings note for remediation instead of improvising.

## Report format

Approved list as run, per-step records, final gate run, closing line with total
line delta (expected vs actual).

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
