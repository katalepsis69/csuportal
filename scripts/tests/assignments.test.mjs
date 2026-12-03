/**
 * Regression & integration tests for:
 *  - section_subjects query without nonexistent created_at column
 *  - realistic program subjects + sections across all 6 CETC programs
 *  - automatic assignment of unassigned program subjects to faculty
 *  - assignment editing support (updateAssignment)
 *
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { admin } from './helpers.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('admin assignments query avoids nonexistent section_subjects.created_at and executes cleanly', async () => {
  const adminPage = read('src/app/(portal)/admin/page.tsx');
  assert.doesNotMatch(
    adminPage,
    /from\('section_subjects'\)[\s\S]*?\.order\('created_at'\)/,
    'section_subjects has no created_at column; ordering by it breaks /admin?tab=assignments and enrollments',
  );

  const { error } = await admin
    .from('section_subjects')
    .select(
      '*, semester:semesters(academic_year, term), section:sections(year_level, name, program:programs(code)), subject:subjects(code, name), faculty:profiles(full_name)',
    )
    .order('id')
    .limit(5);

  assert.equal(error, null, `section_subjects admin select failed: ${error?.message}`);
});

test('all 6 CETC programs have realistic subjects and default sections', async () => {
  const expectedPrograms = ['BSCE', 'BSCS', 'BSIndT-CT', 'BSIndT-ET', 'BSIS', 'BSIT'];
  const [{ data: programs, error: progErr }, { data: subjects, error: subErr }, { data: sections, error: secErr }] =
    await Promise.all([
      admin.from('programs').select('id, code'),
      admin.from('subjects').select('id, code, program_id'),
      admin.from('sections').select('id, program_id'),
    ]);

  assert.equal(progErr, null, progErr?.message);
  assert.equal(subErr, null, subErr?.message);
  assert.equal(secErr, null, secErr?.message);

  for (const code of expectedPrograms) {
    const prog = (programs ?? []).find((p) => p.code === code);
    assert.ok(prog, `Missing program ${code}`);
    const progSubjects = (subjects ?? []).filter((s) => s.program_id === prog.id);
    const progSections = (sections ?? []).filter((s) => s.program_id === prog.id);
    assert.ok(progSubjects.length >= 3, `${code} should have at least 3 program subjects, found ${progSubjects.length}`);
    assert.ok(progSections.length >= 1, `${code} should have at least 1 section, found ${progSections.length}`);
  }
});

test('assignUnassignedProgramSubjects assigns unassigned program classes once without overwriting existing faculty', async () => {
  const { assignUnassignedProgramSubjects } = await import('../../src/lib/program-assignments.ts');
  const ts = Date.now().toString(36);
  const fac1 = randomUUID();
  const fac2 = randomUUID();
  let programId = null;
  let sectionId = null;
  let sub1Id = null;
  let sub2Id = null;
  let semesterId = null;

  try {
    await admin.from('profiles').insert([
      { id: fac1, role: 'faculty', full_name: `Test Fac 1 ${ts}` },
      { id: fac2, role: 'faculty', full_name: `Test Fac 2 ${ts}` },
    ]);
    const { data: prog } = await admin
      .from('programs')
      .insert({ code: `PA${ts}`, name: 'Program Assign Test' })
      .select('id')
      .single();
    programId = prog.id;

    const [{ data: sec }, { data: subs }, { data: sem }] = await Promise.all([
      admin.from('sections').insert({ program_id: programId, year_level: 1, name: 'A' }).select('id').single(),
      admin
        .from('subjects')
        .insert([
          { code: `PA1-${ts}`, name: 'Test Subject 1', program_id: programId },
          { code: `PA2-${ts}`, name: 'Test Subject 2', program_id: programId },
        ])
        .select('id'),
      admin
        .from('semesters')
        .insert({ academic_year: `PA-${ts}`, term: 'midyear', is_current: false, is_open: false })
        .select('id')
        .single(),
    ]);
    sectionId = sec.id;
    sub1Id = subs[0].id;
    sub2Id = subs[1].id;
    semesterId = sem.id;

    const first = await assignUnassignedProgramSubjects(admin, {
      facultyId: fac1,
      programId,
      semesterId,
    });
    assert.equal(first.assigned, 2, 'first faculty in program should receive both unassigned classes');

    const second = await assignUnassignedProgramSubjects(admin, {
      facultyId: fac2,
      programId,
      semesterId,
    });
    assert.equal(second.assigned, 0, 'second faculty must not overwrite already-assigned classes');

    const { data: rows } = await admin
      .from('section_subjects')
      .select('faculty_id')
      .eq('semester_id', semesterId)
      .eq('section_id', sectionId);
    assert.equal(rows?.length, 2);
    assert.ok(rows.every((r) => r.faculty_id === fac1), 'existing faculty assignments must stay intact');
  } finally {
    if (semesterId) await admin.from('section_subjects').delete().eq('semester_id', semesterId);
    if (sectionId) await admin.from('sections').delete().eq('id', sectionId);
    if (sub1Id) await admin.from('subjects').delete().eq('id', sub1Id);
    if (sub2Id) await admin.from('subjects').delete().eq('id', sub2Id);
    if (semesterId) await admin.from('semesters').delete().eq('id', semesterId);
    if (programId) await admin.from('programs').delete().eq('id', programId);
    await admin.from('profiles').delete().in('id', [fac1, fac2]);
  }
});

test('dean can edit existing class assignments via updateAssignment', () => {
  const actions = read('src/lib/actions/admin.ts');
  const table = read('src/components/dashboard/AdminAssignmentsTable.tsx');
  assert.ok(actions.includes('export async function updateAssignment'), 'admin.ts must export updateAssignment');
  assert.ok(table.includes('updateAssignment'), 'AdminAssignmentsTable must submit to updateAssignment');
});

test('deleteAdminRecordCascade removes a semester cleanly even when evaluations and enrollments exist', async () => {
  const { deleteAdminRecordCascade } = await import('../../src/lib/program-assignments.ts');
  const { cleanupTestStudent, createTestStudent } = await import('./helpers.mjs');
  const ts = Date.now().toString(36);
  const facId = randomUUID();
  const stu = await createTestStudent();
  let semesterId = null;
  let programId = null;
  let sectionId = null;
  let subjectId = null;

  try {
    await admin.from('profiles').insert({ id: facId, role: 'faculty', full_name: `Dr Del ${ts}` });
    const { data: prog } = await admin.from('programs').insert({ code: `D${ts.slice(-5)}`, name: `Del ${ts}` }).select('id').single();
    programId = prog.id;
    const { data: sec } = await admin.from('sections').insert({ program_id: programId, year_level: 1, name: 'A' }).select('id').single();
    sectionId = sec.id;
    const { data: sub } = await admin.from('subjects').insert({ code: `DL${ts.slice(-4)}`, name: 'Del Sub', program_id: programId, year_level: 1 }).select('id').single();
    subjectId = sub.id;
    const { data: sem } = await admin.from('semesters').insert({ academic_year: `2098-${ts}`, term: 'midyear', is_current: false, is_open: true }).select('id').single();
    semesterId = sem.id;
    const { data: cls } = await admin.from('section_subjects').insert({ section_id: sectionId, subject_id: subjectId, semester_id: semesterId, faculty_id: facId }).select('id').single();
    const { data: enr } = await admin.from('enrollments').insert({ student_id: stu.id, section_subject_id: cls.id }).select('id').single();
    const { error: evalErr } = await admin.from('evaluations').insert({
      enrollment_id: enr.id,
      student_id: stu.id,
      section_subject_id: cls.id,
      semester_id: semesterId,
      anonymous: true,
      signature_points: [[{ x: 0.1, y: 0.2 }]],
    });
    assert.equal(evalErr, null);

    const res = await deleteAdminRecordCascade(admin, 'semesters', semesterId);
    assert.equal(res.error, null, `expected cascade delete to succeed, got: ${res.error?.message}`);
    const { data: left } = await admin.from('semesters').select('id').eq('id', semesterId);
    assert.equal(left?.length, 0);
    semesterId = null;
  } finally {
    if (semesterId) await deleteAdminRecordCascade(admin, 'semesters', semesterId);
    if (sectionId) await admin.from('sections').delete().eq('id', sectionId);
    if (subjectId) await admin.from('subjects').delete().eq('id', subjectId);
    if (programId) await admin.from('programs').delete().eq('id', programId);
    await admin.from('profiles').delete().eq('id', facId);
    await cleanupTestStudent(stu.id);
  }
});
