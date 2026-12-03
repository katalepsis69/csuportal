/**
 * Regression & integration tests for Scope 1 + Catalog Edits:
 *  - CSV parser (quoted commas, CRLF, blank lines)
 *  - class_join_codes table auto-generation, student RLS isolation, and rpc_join_class_by_code
 *  - Removal of blind faculty auto-assign in favor of Teaching Load Checklist
 *  - Catalog Edit actions (Programs, Sections, Subjects, Questions) & CSV imports
 *
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  admin,
  cleanupOpenClass,
  cleanupTestStudent,
  createOpenClass,
  createTestStudent,
  rest,
  signIn,
} from './helpers.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('parseCsv handles quotes, embedded commas, CRLF, and blank lines', async () => {
  const { parseCsv } = await import('../../src/lib/csv.ts');
  const rows = parseCsv('a,b,c\r\n"BSCS 4-A",CS401,"Reyes, Elena"\n\nIT101,Intro,"Lim, Ana"\r\n');
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['BSCS 4-A', 'CS401', 'Reyes, Elena'],
    ['IT101', 'Intro', 'Lim, Ana'],
  ]);
});

test('class_join_codes auto-generates per class, hides codes from students, and rpc_join_class_by_code enrolls in current semester only', async () => {
  const student = await createTestStudent();
  const nonCurrentCls = await createOpenClass(); // createOpenClass creates a non-current semester
  const ts = Date.now().toString(36);
  let curClassId = null;
  let curProgId = null;
  let curSecId = null;
  let curSubId = null;

  try {
    // 1. Trigger auto-populated join code on nonCurrentCls
    const { data: nonCurCodeRow, error: codeErr } = await admin
      .from('class_join_codes')
      .select('code')
      .eq('section_subject_id', nonCurrentCls.classId)
      .maybeSingle();
    assert.equal(codeErr, null, codeErr?.message);
    assert.ok(nonCurCodeRow?.code && nonCurCodeRow.code.length >= 6, 'new section_subjects must auto-generate join code');

    // 2. Student cannot read class_join_codes directly via REST
    const s = await signIn(student.email, student.password);
    const r = rest(s.token);
    const direct = await r('/class_join_codes?select=code');
    assert.equal(direct.ok, true);
    assert.deepEqual(direct.body, [], 'students must not read class_join_codes directly');

    // 3. Non-current semester code is rejected by rpc_join_class_by_code
    const staleJoin = await r('/rpc/rpc_join_class_by_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: nonCurCodeRow.code }),
    });
    assert.equal(staleJoin.body?.ok, false);
    assert.equal(staleJoin.body?.error, 'invalid_code');

    // 4. Current-semester class join code succeeds and enrolls the student
    const { data: curSem } = await admin.from('semesters').select('id').eq('is_current', true).single();
    const { data: prog } = await admin.from('programs').insert({ code: `JC${ts}`, name: 'Join Code Test' }).select('id').single();
    curProgId = prog.id;
    const { data: sec } = await admin.from('sections').insert({ program_id: curProgId, year_level: 1, name: 'A' }).select('id').single();
    curSecId = sec.id;
    const { data: sub } = await admin.from('subjects').insert({ code: `JC-${ts}`, name: 'Join Code Subject' }).select('id').single();
    curSubId = sub.id;
    const { data: curCls } = await admin
      .from('section_subjects')
      .insert({
        semester_id: curSem.id,
        section_id: curSecId,
        subject_id: curSubId,
        faculty_id: nonCurrentCls.facultyId,
      })
      .select('id')
      .single();
    curClassId = curCls.id;

    const { data: curCodeRow } = await admin
      .from('class_join_codes')
      .select('code')
      .eq('section_subject_id', curClassId)
      .single();

    // 4a. Student without a set (profile_incomplete) cannot join
    const incompleteJoin = await r('/rpc/rpc_join_class_by_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: curCodeRow.code }),
    });
    assert.equal(incompleteJoin.body?.ok, false);
    assert.equal(incompleteJoin.body?.error, 'profile_incomplete');

    // 4b. Student in a different set/program (section_mismatch) cannot join
    const { data: otherSec } = await admin
      .from('sections')
      .select('id, program_id, year_level')
      .neq('id', curSecId)
      .limit(1)
      .single();
    await admin
      .from('profiles')
      .update({
        program_id: otherSec.program_id,
        year_level: otherSec.year_level,
        section_id: otherSec.id,
      })
      .eq('id', student.id);
    const mismatchJoin = await r('/rpc/rpc_join_class_by_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: curCodeRow.code }),
    });
    assert.equal(mismatchJoin.body?.ok, false);
    assert.equal(mismatchJoin.body?.error, 'section_mismatch');

    // 4c. Matching set/program succeeds and enrolls the student
    await admin
      .from('profiles')
      .update({ program_id: curProgId, year_level: 1, section_id: curSecId })
      .eq('id', student.id);

    const joined = await r('/rpc/rpc_join_class_by_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: curCodeRow.code.toLowerCase() }),
    });
    assert.equal(joined.body?.ok, true, `expected join to succeed, got ${JSON.stringify(joined.body)}`);
    assert.equal(joined.body?.already_enrolled, false);

    // Idempotent second join
    const joinedAgain = await r('/rpc/rpc_join_class_by_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: curCodeRow.code }),
    });
    assert.equal(joinedAgain.body?.ok, true);
    assert.equal(joinedAgain.body?.already_enrolled, true);
  } finally {
    await cleanupTestStudent(student.id);
    if (curClassId) await admin.from('section_subjects').delete().eq('id', curClassId);
    if (curSecId) await admin.from('sections').delete().eq('id', curSecId);
    if (curSubId) await admin.from('subjects').delete().eq('id', curSubId);
    if (curProgId) await admin.from('programs').delete().eq('id', curProgId);
    await cleanupOpenClass(nonCurrentCls);
  }
});

test('blind faculty auto-assign is removed and Scope 1 + catalog edits are wired', () => {
  const adminActions = read('src/lib/actions/admin.ts');
  assert.ok(
    !adminActions.includes('assignUnassignedProgramSubjects'),
    'createStaffAccount must no longer blind-auto-assign all unassigned program subjects',
  );
  for (const fn of [
    'importAssignmentsCsv',
    'importEnrollmentsCsv',
    'updateProgram',
    'updateSection',
    'updateSubject',
    'updateQuestion',
  ]) {
    assert.ok(adminActions.includes(`export async function ${fn}`), `admin.ts missing ${fn}`);
  }

  const staffCard = read('src/components/dashboard/StaffProvisionCard.tsx');
  assert.ok(staffCard.includes('assignment_targets'), 'StaffProvisionCard must expose Teaching Load checkboxes');

  const catalogTables = read('src/components/dashboard/AdminCatalogTables.tsx');
  for (const fn of ['updateProgram', 'updateSection', 'updateSubject', 'updateQuestion']) {
    assert.ok(catalogTables.includes(fn), `AdminCatalogTables missing ${fn}`);
  }

  const widgets = read('src/components/StudentDashboardWidgets.tsx');
  assert.ok(widgets.includes('joinClassByCode'), 'StudentDashboardWidgets must expose join-by-code control');

  const evalActions = read('src/lib/actions/evaluation.ts');
  assert.ok(
    evalActions.includes("res?.error === 'forbidden'") &&
      evalActions.includes('Only student accounts can join with a code'),
    'joinClassByCode must explain role mismatch clearly instead of a generic failure message',
  );
});

test('sliceWordPhrase joins two words in either direction for phrase tagging', async () => {
  const { splitCommentSegments, sliceWordPhrase, findMatchingWordIndexes } = await import(
    '../../src/lib/sentiment.ts'
  );
  const segments = splitCommentSegments('Please kill yourself right now.');
  const wordIndexes = segments.map((s, i) => (s.isWord ? i : -1)).filter((i) => i >= 0);

  const forward = sliceWordPhrase(segments, wordIndexes, wordIndexes[1], wordIndexes[2]);
  assert.deepEqual(forward, { segIdx: wordIndexes[1], spanCount: 2, term: 'kill yourself' });

  const reverse = sliceWordPhrase(segments, wordIndexes, wordIndexes[2], wordIndexes[1]);
  assert.deepEqual(reverse, { segIdx: wordIndexes[1], spanCount: 2, term: 'kill yourself' });

  const matched = findMatchingWordIndexes(segments, wordIndexes, forward.term);
  assert.deepEqual(matched, [wordIndexes[1], wordIndexes[2]]);
});

test('UI regressions: phrase joining, enrollment filter sync, and 5s submitted banner auto-dismiss', () => {
  const reviewCard = read('src/components/dashboard/CommentReviewCard.tsx');
  for (const token of ['sliceWordPhrase', 'joinStagedItems', 'knownBySegIdx', 'e.shiftKey']) {
    assert.ok(reviewCard.includes(token), `CommentReviewCard missing ${token}`);
  }

  const enrollPanel = read('src/components/dashboard/AdminEnrollPanel.tsx');
  for (const token of ['handleSetChange', 'handleProgramChange', 'handleYearChange', 'matchStudentFilter']) {
    assert.ok(enrollPanel.includes(token), `AdminEnrollPanel missing ${token}`);
  }

  const widgets = read('src/components/StudentDashboardWidgets.tsx');
  assert.ok(
    widgets.includes('export function SubmittedBanner') && widgets.includes('5000'),
    'SubmittedBanner must auto-dismiss after 5000ms',
  );
  const studentPage = read('src/app/(portal)/student/page.tsx');
  assert.ok(studentPage.includes('<SubmittedBanner'), 'student/page.tsx must render SubmittedBanner');
});
