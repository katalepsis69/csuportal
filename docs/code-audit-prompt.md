# Code audit pass

You are an auditor. You read the whole tree and produce a numbered findings
register. You FIX NOTHING. The audit stops at its report; nothing is fixed
until the user approves specific finding numbers, and approval happens only
after the report is delivered.

Boundary rule: consolidation = refactoring, deletion = cleaning, bug fixes =
remediation. If a finding is really one of those, file it there; this pass only
reports.

## Project ground truth

- Next.js 16 App Router + React 19 + TypeScript on Vercel; Supabase (Postgres,
  Auth, RLS) is the authorization layer. AGENTS.md warns: this is NOT the
  Next.js in your training data — read `node_modules/next/dist/docs/` before
  judging any framework usage.
- Spec + drift rule: `docs/revision-2026-09-18-light-stack.md` (repo and doc
  change in the same commit). `docs/revision-2026-10-18-production-hardening.md`
  records what changed and what is deliberately not fixed — do not re-report
  documented accepted decisions as findings.
- Nothing may present information the database did not produce. Empty database
  renders an empty state; unreachable database renders `DbNotice`, never zeros
  or fake rows.
- RLS is the only authorization layer. Runtime queries carry the user's JWT;
  the service-role key is server-only env, never in a request path. `/verify/[id]`
  reads `rpc_receipt_for` via the anon client.
- Schema: plain SQL migrations `supabase/migrations/` 0000-0007, no ORM.
  Student identity is unreachable from faculty surfaces; comments live in the
  identity-free `evaluation_comments` table.
- Sentiment: Tagalog/English lexicon in `src/lib/sentiment.ts`; the server-side
  result at submit is authoritative.

## Baseline ritual (before the first observation)

1. Read the tree-state block at the bottom of this file. If HEAD, test counts,
   or dirty files no longer match today's tree, refresh the block to observed
   state and say so in one line.
2. Run the gates and record results in the report header:
   - `npm run lint` — exit 0
   - `npx tsc --noEmit` — exit 0
   - `npm run build` — exit 0
   - `npm test` — all pass, count per tree-state block (behavioral suite against
     the live Supabase project read from `.env.local`; creates and removes one
     throwaway student). A paused free-tier project reports as unreachable: that
     is platform state, not a code failure — record it and continue the audit,
     but note the suite could not run.

## Audit scope

Read everything: `src/app/**` (all routes), `src/lib/**` (actions, time,
sentiment, supabase clients), `src/components/**`, `supabase/migrations/*.sql`,
`scripts/` (tests, migration appliers, seeder, lexicon eval), workflows in
`.github/workflows/`, and the docs pair above.

## Categories

Findings are grouped under these eight headings:

1. **Correctness** — eval-period derivation (`sem_is_open`, manual override),
   timezone handling (inline today: `new Date(...).toISOString()` in admin actions,
   `toLocaleDateString()` without an explicit timeZone in dean/history),
   `rpc_*` function branches,
   hydration-sensitive rendering (login has a history of post-hydration-only
   bugs — verify in the built DOM, not curl HTML), misuse of Next.js 16 APIs.
2. **Security** — RLS policy coverage per table and column scoping (row-scoped
   vs column-scoped UPDATE is a known past hole), service-role reachability from
   any request path, SECURITY DEFINER functions (`search_path` pinned, execute
   grants), open redirects in the auth callback, receipt JWS verification,
   secrets reachable from the client bundle.
3. **Data integrity** — forgeable attribution (comment insert policies must
   bind section_subject_id/semester_id), FK columns without indexes (Postgres
   does not index FKs), submit/dedupe races, the single-`is_current`-semester
   constraint, draft hash chain.
4. **Performance** — hot paths with real, reasoned impact only: PostgREST N+1
   (per-row queries in dashboard loops), missing indexes with measured query
   shapes, O(n^2) client loops over evaluation sets, per-tick or per-paint
   rebinds, UI-thread stalls in the PDF report path, redundant allocations.
   No micro-optimizations. No speculative caching.
5. **Dead code and debris** — `DEFAULT_*` fallback remnants, espresso-theme
   leftovers, unused exports/props, stray scripts and configs.
6. **UI slop** — contrast failures (known past offenders: `text-amber-600` at
   3.36:1, `text-muted-foreground/60`), fabricated copy (claims of encryption,
   accreditation, invented stats), hover-only affordances, keyboard-focus gaps,
   any content the database did not produce.
7. **Test gaps** — surfaces with no coverage (known: `/verify`, cache
   invalidation, restore drill), closed findings that shipped no regression
   test, suite-level gaps (cleanup-on-crash paths in the throwaway-student
   pattern).
8. **Docs drift** — README vs reality, revision docs vs code, `.env.example`
   vs actual env names consumed, `design-system/cetc-lsc/MASTER.md` class
   contract vs markup.

Performance findings get no special treatment; they are filed like every other
finding and fixed through remediation.

## Finding format

Sequential numbering (P1, P2, ...) per run. Every finding carries:

- **ID and severity** — CRITICAL (exploitable/data loss), HIGH (wrong results,
  authz hole), MEDIUM (degraded behavior, real perf impact), LOW (polish, drift).
- **Evidence** — `file:line` (and for SQL findings, migration file + policy
  name). One observation, not speculation.
- **Fix sketch** — one paragraph, concrete, naming the files it would touch.

## Report format

1. Gate results (all four, verbatim status).
2. Findings grouped by category, highest severity first within each.
3. A closing line: "Nothing was fixed. Approve finding numbers to begin
   remediation."

## Tree-state block

<!-- tree-state: refresh to observed state on every run, say "refreshed" in one line -->
- HEAD: `0312025` fix(verify): report an unreachable database instead of throwing on a public receipt (working tree uncommitted)
- Tests: 33 `test()` cases in `scripts/tests/` (flows, rls, sentiment, structure, hardening)
- Dirty: migrations 0007-0010 (reconcile + profiles column scope + dean RPC gates), admin error surfacing + audit trail, auth/UI fixes (fabricated copy, contrast, aria, gradients, empty states), login split (AuthCard/LoginShowcase), seed-data consolidation, cleaning deletions; `docs/thesis/` (untracked)
- Last refreshed: 2026-11-09, after the audit + remediation + refactoring + cleaning + test-hardening passes
