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
- `npm test` uses the live Supabase project from `.env.local`. If the project is paused or unreachable, say so. Do not claim the suite passed.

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
