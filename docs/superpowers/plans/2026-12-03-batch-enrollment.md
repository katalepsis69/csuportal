# Batch Enrollment & Semester Visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the slow 1-student/1-class manual enrollment form with a batch multi-select enrollment panel that displays each student's program, year level, and set everywhere and highlights `Current` vs `Not current` semesters across both the table and form.

**Architecture:** Extend `createEnrollment` in `src/lib/actions/admin.ts` to accept batch `student_ids` × `section_subject_ids` upserts while keeping single-pair backward compatibility and the 22-action count invariant. Enrich the existing `enrollments` query in `src/app/(portal)/admin/page.tsx` (zero extra DB round trips) and render a new `AdminEnrollPanel` client component (`src/components/dashboard/AdminEnrollPanel.tsx`) above the existing CSV import card.

**Tech Stack:** Next.js 16 App Router, React 19 (`useActionState`), TypeScript, Tailwind CSS v4, Supabase JS, Node test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-03-batch-enrollment-design.md`

## Global Constraints
- Follow `design-system/cetc-lsc/MASTER.md`: flat `bg-card`, `border-border`, `min-h-11` (44px) interactive touch targets, WCAG 2.2 AA contrast, no gradients or native `<select>`.
- Preserve `scripts/tests/structure.test.mjs` invariants: exact 22 exported `admin.ts` actions returning `run(...)`, `table="enrollments"` delete control, `No enrollments yet` empty state, single `Promise.all` batch in `admin/page.tsx`.
- Keep all source files under 1,000 lines and zero horizontal page overflow at 360px+.

## Review Focus
- Submitting `createEnrollment` with single `student_id` + `section_subject_id` still works for existing callers/tests alongside multi-value `student_ids` + `section_subject_ids`.
- Submitting already-enrolled `(student, class)` pairs does not crash with a unique violation (`23505`); duplicates are skipped and reported clearly.
- Students with missing `program_id`, `year_level`, or `section_id` display `No set assigned` cleanly without breaking filters or crashing on Supabase relation arrays vs objects.
- Switching the batch form semester to a `Not current` semester shows a clear `Not current` badge and notice so the Dean never enrolls into the wrong period unintentionally.
- Filtering the Enrollments table (`All semesters`, `Current only`, `Not current`, or search) shows an explicit empty state when 0 rows match while preserving `No enrollments yet` when the DB table is empty.

---

### Task 1: Batch-Capable `createEnrollment` Action & Helper

**Files:**
- Modify: `src/lib/actions/admin.ts:321-329`
- Test: `scripts/tests/student-enrollment.test.mjs`

**Interfaces:**
- Produces: `buildEnrollmentPairs(fd: FormData): { studentIds: string[]; classIds: string[]; rows: { student_id: string; section_subject_id: string }[] }` (or pure helper exported for unit testing, or inline in `admin.ts` + pure helper in `src/lib/program-assignments.ts`)
- Preserves: `export async function createEnrollment(_prev: AdminActionResult, fd: FormDataLike): Promise<AdminActionResult>` (22 total exports in `src/lib/actions/admin.ts`)

- [ ] **Step 1: Add pure helper `expandEnrollmentPairs` in `src/lib/program-assignments.ts` and failing unit test in `scripts/tests/student-enrollment.test.mjs`**
- [ ] **Step 2: Run test to verify it fails before implementation**
- [ ] **Step 3: Implement `expandEnrollmentPairs` in `src/lib/program-assignments.ts` and update `createEnrollment` in `src/lib/actions/admin.ts` to deduplicate and upsert pairs with `ignoreDuplicates: true`, returning exact added/already-enrolled counts inside `run(...)`**
- [ ] **Step 4: Run `node --test scripts/tests/student-enrollment.test.mjs` to verify pass**

### Task 2: `AdminEnrollPanel` Client Component

**Files:**
- Create: `src/components/dashboard/AdminEnrollPanel.tsx`
- Modify: `src/app/(portal)/admin/page.tsx:68-120,192-203,743-853`
- Test: `scripts/tests/structure.test.mjs`

**Interfaces:**
- Consumes: `createEnrollment` from `@/lib/actions/admin`, `AdminDeleteButton` from `@/components/AdminForm`, `SoftSelect` from `@/components/SoftSelect`, `UserRow` from `@/components/dashboard/AdminUsersTable`, `AssignmentRowItem` from `@/components/dashboard/AdminAssignmentsTable`, `Semester` from `@/lib/types`.
- Produces: `AdminEnrollPanel` and `EnrollmentListRow` in `src/components/dashboard/AdminEnrollPanel.tsx`.

- [ ] **Step 1: Create `src/components/dashboard/AdminEnrollPanel.tsx`** implementing:
  - `Current` / `Not current` semantic badges (`bg-tint-sage text-positive` vs `bg-tint-gold text-gold-text`).
  - `formatStudentProgramSet` helper resolving `Program Year-Set` or `No set assigned`.
  - Enrollments table with search input, `All semesters` / `Current only` / `Not current` toggle pills, `Program Year-Set` tag per student, `Semester` badge, `Class`, `Faculty`, `AdminDeleteButton`, and explicit empty states (`No enrollments yet — enroll a student below.` and filtered empty state).
  - Batch Enroll card with `SoftSelect` filters (`Semester` defaulting to current, `Program`, `Year`, `Set`), two-column multi-select checklists (`Students` + `Classes in selected semester`) with `Select all visible` / `Clear`, live `"Already enrolled"` / `"k/n enrolled"` indicators, `Not current` warning banner, and `Enroll N student(s) in M class(es)` submit button.
- [ ] **Step 2: Wire `AdminEnrollPanel` into `src/app/(portal)/admin/page.tsx`** (add `tab === 'enrollments'` to `needPrograms`, add `student_id`, `section_subject_id`, and student `year_level`/`program`/`section` to the existing `enrollments` select, replace the inline table + 1-to-1 form with `<AdminEnrollPanel />` above `<AdminCsvImportCard />`).
- [ ] **Step 3: Add structural regression assertions in `scripts/tests/structure.test.mjs`** pinning `AdminEnrollPanel`, `Current` / `Not current` badges, `No set assigned` fallback, and batch enrollment wiring.

### Task 3: Full Verification

- [ ] **Step 1: Run `npx tsc --noEmit`, `npm run lint`, and `npm run build`**
- [ ] **Step 2: Run `npm test` (all `.test.mjs` files) and confirm 0 failures**
- [ ] **Step 3: Run `npm run perf` and `npm run bundle` against built server**
