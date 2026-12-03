/**
 * Regression & integration tests for:
 *  - profiles.section_id + subjects.year_level + year 1..4 sections & subjects
 *  - rpc_public_sections anon access
 *  - year-level-aware assignUnassignedProgramSubjects
 *  - enrollStudentInSectionClasses auto-enrollment
 *  - signup, settings profile, and admin edit drawer wiring
 *
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { admin, cleanupTestStudent, createTestStudent } from './helpers.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('rpc_public_sections returns sections with program_code, year_level, name to anon', async () => {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/rpc_public_sections`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.ok(res.ok, `rpc_public_sections must succeed for anon, got ${res.status}`);
  const rows = await res.json();
  assert.ok(Array.isArray(rows) && rows.length >= 24, `expected at least 24 seeded sections (6 programs x 4 years), got ${rows?.length}`);
  assert.ok('program_code' in rows[0] && 'year_level' in rows[0] && 'name' in rows[0]);
});

test('all 6 CETC programs have year 1..4 sections and year-level subjects', async () => {
  const expectedPrograms = ['BSCE', 'BSCS', 'BSIndT-CT', 'BSIndT-ET', 'BSIS', 'BSIT'];
  const [{ data: programs }, { data: sections, error: secErr }, { data: subjects, error: subErr }] = await Promise.all([
    admin.from('programs').select('id, code'),
    admin.from('sections').select('id, program_id, year_level, name'),
    admin.from('subjects').select('id, code, program_id, year_level'),
  ]);
  assert.equal(secErr, null, secErr?.message);
  assert.equal(subErr, null, subErr?.message);

  for (const code of expectedPrograms) {
    const prog = (programs ?? []).find((p) => p.code === code);
    assert.ok(prog, `Missing program ${code}`);
    for (const yr of [1, 2, 3, 4]) {
      const hasSec = (sections ?? []).some((s) => s.program_id === prog.id && s.year_level === yr);
      assert.ok(hasSec, `${code} missing year ${yr} section`);
      const hasSub = (subjects ?? []).some((s) => s.program_id === prog.id && s.year_level === yr);
      assert.ok(hasSub, `${code} missing year ${yr} subject`);
    }
  }
});

test('assignUnassignedProgramSubjects respects subject year_level and enrollStudentInSectionClasses enrolls only matching section', async () => {
  const { assignUnassignedProgramSubjects, enrollStudentInSectionClasses } = await import(
    '../../src/lib/program-assignments.ts'
  );
  const ts = Date.now().toString(36);
  const student = await createTestStudent();
  const facId = randomUUID();
  let programId = null;
  let sec1Id = null;
  let sec4Id = null;
  let sub1Id = null;
  let sub4Id = null;
  let semesterId = null;

  try {
    await admin.from('profiles').insert({ id: facId, role: 'faculty', full_name: `Yr Fac ${ts}` });
    const { data: prog } = await admin
      .from('programs')
      .insert({ code: `YR${ts}`, name: 'Year Match Test' })
      .select('id')
      .single();
    programId = prog.id;

    const [{ data: secs }, { data: subs }, { data: sem }] = await Promise.all([
      admin
        .from('sections')
        .insert([
          { program_id: programId, year_level: 1, name: 'A' },
          { program_id: programId, year_level: 4, name: 'A' },
        ])
        .select('id, year_level'),
      admin
        .from('subjects')
        .insert([
          { code: `Y1-${ts}`, name: 'Year 1 Sub', program_id: programId, year_level: 1 },
          { code: `Y4-${ts}`, name: 'Year 4 Sub', program_id: programId, year_level: 4 },
        ])
        .select('id, year_level'),
      admin
        .from('semesters')
        .insert({ academic_year: `YR-${ts}`, term: 'midyear', is_current: false, is_open: false })
        .select('id')
        .single(),
    ]);
    sec1Id = secs.find((s) => s.year_level === 1).id;
    sec4Id = secs.find((s) => s.year_level === 4).id;
    sub1Id = subs.find((s) => s.year_level === 1).id;
    sub4Id = subs.find((s) => s.year_level === 4).id;
    semesterId = sem.id;

    const assignRes = await assignUnassignedProgramSubjects(admin, {
      facultyId: facId,
      programId,
      semesterId,
    });
    assert.equal(assignRes.error, null, assignRes.error?.message);
    assert.equal(assignRes.assigned, 2, 'each year-tagged subject should assign only to its matching year section');

    const { data: classes } = await admin
      .from('section_subjects')
      .select('id, section_id, subject_id')
      .eq('semester_id', semesterId);
    assert.equal(classes?.length, 2);
    assert.ok(classes.some((c) => c.section_id === sec1Id && c.subject_id === sub1Id));
    assert.ok(classes.some((c) => c.section_id === sec4Id && c.subject_id === sub4Id));

    const enrRes = await enrollStudentInSectionClasses(admin, {
      studentId: student.id,
      sectionId: sec4Id,
      semesterId,
    });
    assert.equal(enrRes.error, null, enrRes.error?.message);
    assert.equal(enrRes.enrolled, 1, 'student in 4-A must only enroll in 4-A class');

    // Idempotent second call
    const enrAgain = await enrollStudentInSectionClasses(admin, {
      studentId: student.id,
      sectionId: sec4Id,
      semesterId,
    });
    assert.equal(enrAgain.error, null);

    const { data: enrRows } = await admin
      .from('enrollments')
      .select('section_subject_id')
      .eq('student_id', student.id);
    assert.equal(enrRows?.length, 1);
    const class4 = classes.find((c) => c.section_id === sec4Id);
    assert.equal(enrRows[0].section_subject_id, class4.id);
  } finally {
    await cleanupTestStudent(student.id);
    if (semesterId) await admin.from('section_subjects').delete().eq('semester_id', semesterId);
    if (sec1Id) await admin.from('sections').delete().eq('id', sec1Id);
    if (sec4Id) await admin.from('sections').delete().eq('id', sec4Id);
    if (sub1Id) await admin.from('subjects').delete().eq('id', sub1Id);
    if (sub4Id) await admin.from('subjects').delete().eq('id', sub4Id);
    if (semesterId) await admin.from('semesters').delete().eq('id', semesterId);
    if (programId) await admin.from('programs').delete().eq('id', programId);
    await admin.from('profiles').delete().eq('id', facId);
  }
});

test('signup, settings profile, and admin edit drawer wire student section and auto-enrollment', () => {
  const authCard = read('src/components/login/AuthCard.tsx');
  assert.ok(authCard.includes('id="sectionName"'), 'AuthCard signup must include Section selector');
  assert.ok(authCard.includes('sectionName'), 'AuthCard must pass sectionName to completeStudentProfile');

  const authActions = read('src/lib/actions/auth.ts');
  assert.ok(authActions.includes('section_id'), 'completeStudentProfile must save section_id');
  assert.ok(authActions.includes('enrollStudentInSectionClasses'), 'completeStudentProfile must auto-enroll students');

  const settingsPage = read('src/app/(portal)/settings/page.tsx');
  const settingsClient = read('src/components/SettingsClient.tsx');
  assert.ok(settingsPage.includes('sectionLabel'), 'settings/page.tsx must pass sectionLabel');
  assert.ok(
    settingsClient.includes('profile.sectionLabel') && settingsClient.includes('>Set<'),
    'SettingsClient must render Set on profile card',
  );

  const usersTable = read('src/components/dashboard/AdminUsersTable.tsx');
  assert.ok(usersTable.includes('name="section_id"'), 'EditAccountDrawer must allow editing section_id');
  assert.ok(usersTable.includes('name="year_level"'), 'EditAccountDrawer must allow editing year_level');
  assert.ok(usersTable.includes('name="student_no"'), 'EditAccountDrawer must allow editing student_no');
});

test('expandEnrollmentPairs deduplicates and builds student x class pairs for batch enrollment', async () => {
  const { expandEnrollmentPairs } = await import('../../src/lib/program-assignments.ts');
  const pairs = expandEnrollmentPairs(['s1', 's1', 's2', ' '], ['c1', 'c2', 'c1']);
  assert.deepEqual(pairs, [
    { student_id: 's1', section_subject_id: 'c1' },
    { student_id: 's1', section_subject_id: 'c2' },
    { student_id: 's2', section_subject_id: 'c1' },
    { student_id: 's2', section_subject_id: 'c2' },
  ]);
  assert.deepEqual(expandEnrollmentPairs([], ['c1']), []);
  assert.deepEqual(expandEnrollmentPairs(['s1'], []), []);
});
