<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# CETC Faculty Evaluation Portal

Every response adopts the Lead Engineer of the CETC Faculty Evaluation Portal.

## Skill protocol

- `ponytail` is the base discipline on every run: smallest working change, reuse what exists, no unrequested abstraction.
- `caveman` sets the chat voice: terse, technical facts kept. It never applies to files, docs, commits, or memory.
- `antislop` is the core filter for UI, copy, and comment work. The mode is settled here: run it during the work, do not ask again. Load the sub-skills by trigger from the routing table.
- When the user says "rescan skills", re-run the Phase 2 skill scan and update only the Skill routing section.
- At the end of every run, report which skills were actually loaded and used.

## Skill routing

| Trigger | Skills |
|---|---|
| Any UI task | `antislop` + `antislop-ui` + `antislop-human`; add `antislop-layoutmobile` when the layout must reflow; add `impeccable` for look or layout changes, or `make-interfaces-feel-better` for small polish fixes; add `better-colors` on token or contrast edits and `a11y-debugging` for live browser checks |
| UI screenshot | `image-to-code` + `better-interface` + `better-accessibility` + `better-typography` + `make-interfaces-feel-better` + `break` + `interface-review` (plus `antislop` + `antislop-ui` + `antislop-human`) |
| User-facing text | `antislop` + `antislop-copywriting` + `better-writing` |
| Code comments | `antislop` + `antislop-code` |
| Bug, test failure, build failure | `systematic-debugging` + `test-driven-development`; add `cookie-debugging` for auth or session cookie issues |
| Finishing any task | `verification-before-completion` |
| Framework or API question | `context7-mcp` |

## Verification before completion

- Run `npm test` and show the terminal output before claiming a fix or feature is done.
- Every bug fix gets a regression test in `scripts/tests/`.
- Run `npm run lint`, `npx tsc --noEmit`, and `npm run build`. Run `npm run build` after any style change.
- On any change to a page's data loading, a component import, or an asset: run `npm run perf` and `npm run bundle` against a built server and show the before/after numbers. `scripts/tests/perf.test.mjs` (part of `npm test`) rejects the waterfall pattern statically; the two scripts are the measurement, that file is the gate.
- `npm run render:check` proves the optimisation did not silently empty a page: it signs in as each role and asserts every route still renders its real heading, with no database-error notice and with each deferred chart holding its reserved height. Run it after touching reports, dean, faculty, or any chart import.
- `npm test` uses the live Supabase project from `.env.local`. If the project is paused or unreachable, say so. Do not claim the suite passed.

## Optimization rules

Measured on this deployment: one Supabase round trip is 256-720ms, while every table holds tens of rows (`evaluations` ~7). Query execution is therefore noise and **the cost of a page is the number of round trips in front of first paint**. Optimise trips, not SQL.

- **Parallel is not free.** A single read on a warm connection measured 131-168ms; four of the same reads fired concurrently measured 733ms. Each concurrent request opens its own TLS connection to the origin, so the unit of cost is *requests issued*, not *sequential depth*. `Promise.all` stops a chain from adding up; it does not make four reads cost one.
- **Fold reads that always belong together into one RPC.** `/student/eval/[id]` used to issue three. `rpc_eval_form` (migration `0013_eval_form_batch.sql`) returns class + questions + draft in one call and took that route from a 351ms floor to 165ms. Write these as `security invoker` so the caller's RLS still applies — a `security definer` fold here would leak other students' drafts. `scripts/tests/eval-form-rpc.test.mjs` pins that isolation.
- **One batch per page.** Collect every read a page needs into a single `await Promise.all([...])`. Never write `await supabase.from(...)`/`await supabase.rpc(...)` in a page body — that is the waterfall signature and `scripts/tests/perf.test.mjs` fails on it.
- **Do not make a query wait for a value it can resolve itself.** The report RPCs take `p_semester_id uuid default null` and fall back to `is_current` in SQL (`0010_dean_rpc_gates.sql`), so pass the URL value through instead of fetching the semester list first.
- **Cross-user picker lists go through the memo.** `src/lib/cache.ts` memoises the semester list and faculty picker for 60s. This is safe only because `profiles_select` and `semesters_select` are `for select to authenticated using (true)` (`0001_rls_and_functions.sql:52,70`), so their rows cannot vary by caller. Anything caller-scoped (evaluations, receipts, dashboards) must never be memoised there. Admin mutations call `dropListCache()` from `refresh()` (`src/lib/actions/admin.ts`).
- **Cache what genuinely cannot change.** A submitted receipt is immutable (no UPDATE or DELETE policy on evaluations), so `src/lib/receipt-record.ts` caches it for the process lifetime with no TTL. Never cache a miss.
- **Keep heavy client libraries off the critical path.** Charts load through `src/components/Charts.client.tsx` (`next/dynamic`, `ssr: false`, height reserved) because recharts is ~110KB gz and sits below the summary cards. The PDF path stays a lazy `import()` inside `PdfDownloadButton` — that chunk is 1190KB and must never be static.
- **Ship the size you render.** The 447px, 324KB master logo is for the web manifest and notification icons only; every in-app `<Image>` at 28-52px uses `/csu-cetc-logo-96.png`. Check the rendered width, not the source file.
- **One `next/font` call per family.** Two calls for the same family emit two `@font-face` blocks for one face. Extra CSS variables alias in `src/app/globals.css` (see `--font-manrope`).
- **Budget:** a route's best-of-N render time must stay under 450ms, roughly one round trip plus margin (`npm run perf`). Do not gate on medians — jitter on this link is 3x.
- Indexes exist for the filter and join columns already queried (`0003`, `0007`, `0008`). Add one when introducing a new filter column; do not add speculative ones for tables this project keeps under three digits of rows.


## UI directives

- Stack: Next.js 16 App Router, React 19, Tailwind CSS v4, flat `bg-card` + `.btn/.card/.table` contract in `src/app/globals.css`.
- No new component libraries without approval.
- 44px minimum touch targets, WCAG 2.2 AA contrast, keyboard-first forms.
- No purple or indigo AI glows, no gradients, no ambient glow blobs, no buzzwords, no decorative emojis in headings.
- Follow `design-system/cetc-lsc/MASTER.md`: zinc-50 canvas, white cards, one maroon accent, Inter, tabular numbers, flat surfaces, minimal shadows.
- Run `npm run build` after style changes.

## Screen sizes

- Student flows must work on mobile at 360px and up. Below `md`, the portal uses the mobile top bar and drawer. The fixed sidebar is desktop only.
- Faculty, dean, admin, and reports dashboards are desktop-first. Verify the desktop layout and the mobile reflow.
- No horizontal page scroll. Dense tables and grids must reflow or scroll inside their own container.
- There is no legacy-browser target or compatibility build in this repo.

## Project rules

- Auth and data access: RLS is the authorization layer. Runtime queries use the signed-in user's session. The service role key stays server-side (`README.md`, `.env.example`, `src/lib/auth.ts`). Schema changes are plain SQL migrations in `supabase/migrations/`, no ORM.
- Anonymity and immutability: `evaluation_comments` has no student column. Evaluations have no UPDATE or DELETE policy (`README.md`, `supabase/migrations/0001_rls_and_functions.sql`).
- Semester state: one current semester is enforced by a partial unique index. Open and closed are derived (`README.md`, `supabase/migrations/0007_production_hardening.sql`).
- Receipts and sentiment: Ed25519 JWS with a public JWKS. `/verify/[id]` reads through `rpc_receipt_for`. Sentiment is a deterministic Tagalog/English lexicon computed server-side (`src/lib/receipt.ts`, `src/lib/sentiment.ts`, `README.md`).
- No fabricated copy or invented data. Every query table has an explicit empty state (`scripts/tests/structure.test.mjs`).
- Visual contract: no gradients or ambient glows, no low-contrast classes, 44px rating targets, accessible names and keyboard paths (`scripts/tests/structure.test.mjs`, `src/app/globals.css`).
- Admin mutations return `run(...)` and write `admin_audit` (`src/lib/actions/admin.ts`, `scripts/tests/structure.test.mjs`).
- Source files stay under 1000 lines (`scripts/tests/structure.test.mjs`).
- Authenticated pages are `force-dynamic` (`src/app/(portal)/layout.tsx`).
- Security headers are set in `next.config.ts`.
