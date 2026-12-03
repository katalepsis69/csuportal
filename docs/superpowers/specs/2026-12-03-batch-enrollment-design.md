# Batch Enrollment & Semester Visibility Design

**Date:** 2026-12-03  
**Size:** Small change  
**Scope:** Admin Enrollments tab (`src/app/(portal)/admin/page.tsx`), `AdminEnrollPanel` client component, and `createEnrollment` in `src/lib/actions/admin.ts`.

## Intent & Why
Non-CSV manual enrollment currently forces the Dean to pick one student and one class per submit, hides each student's program/year/set, mixes all semesters into one long `<SoftSelect>`, and barely distinguishes `Current` vs `Not current` semesters. Making batch selection and academic context visible removes repetitive single-row submissions and prevents enrolling students into the wrong semester or year level by mistake.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Show each student's `Program · Year-Set` (e.g., `BSCS 4-B` or `No set assigned`) in both the Enrollments table and enrollment picker.
  - Allow fast manual batch enrollment: select **many students** and **many classes** in one submit (1-to-many, many-to-1, or many-to-many).
  - Highlight `Current` vs `Not current` semesters with explicit status badges in both the Enrollments table and the class picker.
  - Support both `All semesters` and `Current` / `Not current` filtering in the Enrollments table (plus quick search, program filter, and year-level filter in the picker).
  - Mark already-enrolled `(student, class)` pairs or warn clearly when pairs are already enrolled, and skip duplicates safely on save (`upsert` with `ignoreDuplicates: true`).
- **Non-Goals:**
  - Changing the CSV import flow (`AdminCsvImportCard` / `importEnrollmentsCsv`), which stays intact below the manual panel.
  - Changing database schema or RLS policies (`enrollments` already has a unique constraint on `(student_id, section_subject_id)` and Dean/Admin RLS write access).
- **Anti-Goals:**
  - Adding a new server action export count beyond the 22 actions expected by `scripts/tests/structure.test.mjs` — instead, extend `createEnrollment` to accept both single `student_id`/`section_subject_id` and batch `student_ids`/`section_subject_ids` cleanly.
  - Fabricated data, native `<select>` elements (must use `SoftSelect` or styled accessible controls), or horizontal overflow on mobile.

## Constraints
- Follow `design-system/cetc-lsc/MASTER.md` (zinc-50 canvas, white cards, maroon primary accent, `min-h-11` 44px targets, flat borders, WCAG AA contrast).
- Preserve `scripts/tests/structure.test.mjs` invariants: 22 exports in `src/lib/actions/admin.ts` returning `run(...)`, `table="enrollments"` delete action, `No enrollments yet` empty state, no native `<select>`.
- Keep `src/app/(portal)/admin/page.tsx` under 1,000 lines and keep its single `Promise.all` batch intact (no extra DB round trips).

## Approaches Considered
1. **Batch Picker + Student & Semester Filters (`AdminEnrollPanel`) — Picked:** Replaces the static table + 1-to-1 form with a unified client panel featuring a semester toggle (`All` / `Current` / `Not current`) on the Enrollments table, plus a two-column batch checklist (Students filtered by Program/Year/Set/Search on the left, Classes filtered by Semester on the right) with `Select all visible` / `Clear` and live `"Already enrolled"` indicators.
2. **Student-First Checklist Only:** Single student picker + class checkboxes; rejected because enrolling many irregular students into one class would still be slow.
3. **Minimal Dropdown Label Patch:** Only adding `BSCS 4-B` to `<SoftSelect>` labels; rejected because 1-to-1 submits remain tedious.

## Design Summary
- **Server data (`src/app/(portal)/admin/page.tsx`):** Already fetches `allProfiles` (with `program.code`, `year_level`, `section.name`), `programs`, `sections`, `assigns`, `sems`, and `enrollments`. Pass these into `<AdminEnrollPanel />` instead of rendering raw static table + 1-to-1 `<AdminForm>`.
- **Enrollments Table (`AdminEnrollPanel.tsx`):**
  - Filter bar: quick search (student name / ID / subject / faculty), Semester scope pills (`All semesters`, `Current only`, `Not current`), and live row count.
  - Columns: `Student` (name, ID, and `Program · Year-Set` tag), `Semester` (academic year + term + `Current` sage badge or `Not current` gold/slate badge), `Class` (`CODE · Program Year-Set`), `Faculty`, `Actions` (`AdminDeleteButton`).
  - Explicit empty states for both `No enrollments yet — enroll a student below.` and filtered empty state.
- **Batch Enroll Form (`AdminEnrollPanel.tsx`):**
  - Top bar: Semester selector (`SoftSelect`, defaulting to Current semester, clearly labeled `[Current]` vs `[Not current]`) + `Program` filter (`SoftSelect`) + `Year level` filter (`SoftSelect`) + `Set` filter (`SoftSelect`).
  - Left column (`Students`): search input + `Select all visible` / `Clear` + scrollable `min-h-11`-friendly checklist showing `Full Name (Student ID)` and `Program Year-Set` pill (or `Unassigned`).
  - Right column (`Classes in selected semester`): `Select all visible` / `Clear` + scrollable checklist showing `Subject Code · Subject Name`, `Program Year-Set`, `Faculty`, `Current` / `Not current` badge, and `"Already enrolled"` status when all selected students are already in that class (or `"N/M enrolled"`).
  - Submit button: `Enroll X students in Y classes` (disabled until >= 1 student and >= 1 class selected), showing exact summary feedback (`Enrolled N new pairs; M already enrolled`).
- **Action (`createEnrollment` in `src/lib/actions/admin.ts`):**
  - Accepts either `student_id` + `section_subject_id` (existing single-pair callers) OR `student_ids` (multiple `FormData` values / JSON) + `section_subject_ids`, deduplicates pairs, upserts with `{ onConflict: 'student_id,section_subject_id', ignoreDuplicates: true }`, logs `admin_audit` with counts, and returns a clear result message.

## Open / Left to Builder
- Keep the existing `AdminCsvImportCard` right below `<AdminEnrollPanel />`.
- Add regression tests in `scripts/tests/` verifying batch `createEnrollment` pairing/dedupe and `AdminEnrollPanel` structure invariants.
