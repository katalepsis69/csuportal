import type { SupabaseClient } from '@supabase/supabase-js';

async function resolveCurrentSemesterId(client: SupabaseClient): Promise<{
  id: string | null;
  error: { message: string } | null;
}> {
  const { data: curSem, error } = await client
    .from('semesters')
    .select('id')
    .eq('is_current', true)
    .maybeSingle();
  if (error) return { id: null, error };
  return { id: curSem?.id ?? null, error: null };
}

/**
 * Enrolls one student in every current-semester (or target-semester) class
 * assigned to their section. Existing enrollments are untouched.
 */
export async function enrollStudentInSectionClasses(
  client: SupabaseClient,
  {
    studentId,
    sectionId,
    semesterId,
  }: { studentId: string; sectionId: string; semesterId?: string | null },
): Promise<{ enrolled: number; error: { message: string } | null }> {
  let targetSemesterId = semesterId ?? null;
  if (!targetSemesterId) {
    const sem = await resolveCurrentSemesterId(client);
    if (sem.error) return { enrolled: 0, error: sem.error };
    targetSemesterId = sem.id;
  }
  if (!targetSemesterId) return { enrolled: 0, error: null };

  const { data: classes, error: clsErr } = await client
    .from('section_subjects')
    .select('id')
    .eq('semester_id', targetSemesterId)
    .eq('section_id', sectionId);
  if (clsErr) return { enrolled: 0, error: clsErr };

  const rows = (classes ?? []).map((c) => ({
    student_id: studentId,
    section_subject_id: c.id,
  }));
  if (rows.length === 0) return { enrolled: 0, error: null };

  const { error: insertErr } = await client
    .from('enrollments')
    .upsert(rows, { onConflict: 'student_id,section_subject_id', ignoreDuplicates: true });
  if (insertErr) return { enrolled: 0, error: insertErr };
  return { enrolled: rows.length, error: null };
}

/**
 * Enrolls all students assigned to `sectionId` into a newly created or moved
 * class when that class belongs to the current semester.
 */
export async function enrollSectionStudentsInClass(
  client: SupabaseClient,
  {
    sectionSubjectId,
    sectionId,
    semesterId,
  }: { sectionSubjectId: string; sectionId: string; semesterId: string },
): Promise<{ error: { message: string } | null }> {
  const sem = await resolveCurrentSemesterId(client);
  if (sem.error || !sem.id || sem.id !== semesterId) return { error: sem.error };

  const { data: students, error: stuErr } = await client
    .from('profiles')
    .select('id')
    .eq('role', 'student')
    .eq('section_id', sectionId);
  if (stuErr) return { error: stuErr };

  const rows = (students ?? []).map((s) => ({
    student_id: s.id,
    section_subject_id: sectionSubjectId,
  }));
  if (rows.length === 0) return { error: null };

  const { error: insertErr } = await client
    .from('enrollments')
    .upsert(rows, { onConflict: 'student_id,section_subject_id', ignoreDuplicates: true });
  return { error: insertErr ?? null };
}

/**
 * Enrolls every section-assigned student into all classes scheduled for
 * `semesterId`. Called when switching which semester is active so classes
 * created ahead of time immediately appear on student dashboards.
 */
export async function enrollSectionStudentsForSemester(
  client: SupabaseClient,
  semesterId: string,
): Promise<{ error: { message: string } | null }> {
  const [classesRes, studentsRes] = await Promise.all([
    client.from('section_subjects').select('id, section_id').eq('semester_id', semesterId),
    client.from('profiles').select('id, section_id').eq('role', 'student').not('section_id', 'is', null),
  ]);
  const loadErr = classesRes.error ?? studentsRes.error;
  if (loadErr) return { error: loadErr };

  const studentsBySection = new Map<string, string[]>();
  for (const s of studentsRes.data ?? []) {
    if (!s.section_id) continue;
    const list = studentsBySection.get(s.section_id) ?? [];
    list.push(s.id);
    studentsBySection.set(s.section_id, list);
  }

  const rows: { student_id: string; section_subject_id: string }[] = [];
  for (const cls of classesRes.data ?? []) {
    for (const studentId of studentsBySection.get(cls.section_id) ?? []) {
      rows.push({ student_id: studentId, section_subject_id: cls.id });
    }
  }
  if (rows.length === 0) return { error: null };

  const { error: insertErr } = await client
    .from('enrollments')
    .upsert(rows, { onConflict: 'student_id,section_subject_id', ignoreDuplicates: true });
  return { error: insertErr ?? null };
}

/**
 * Assigns any unassigned (section, subject) pairs in a program (matching
 * subject.year_level when present) to the given faculty member for the target
 * (or current) semester. Existing assignments are never overwritten.
 */
export async function assignUnassignedProgramSubjects(
  client: SupabaseClient,
  {
    facultyId,
    programId,
    semesterId,
  }: { facultyId: string; programId: string; semesterId?: string | null },
): Promise<{ assigned: number; error: { message: string } | null }> {
  let targetSemesterId = semesterId ?? null;
  if (!targetSemesterId) {
    const sem = await resolveCurrentSemesterId(client);
    if (sem.error) return { assigned: 0, error: sem.error };
    targetSemesterId = sem.id;
  }
  if (!targetSemesterId) return { assigned: 0, error: null };

  const [secsRes, subsRes, existingRes] = await Promise.all([
    client.from('sections').select('id, year_level').eq('program_id', programId),
    client.from('subjects').select('id, year_level').eq('program_id', programId),
    client
      .from('section_subjects')
      .select('section_id, subject_id')
      .eq('semester_id', targetSemesterId),
  ]);

  const loadErr = secsRes.error ?? subsRes.error ?? existingRes.error;
  if (loadErr) return { assigned: 0, error: loadErr };

  const taken = new Set(
    (existingRes.data ?? []).map((r) => `${r.section_id}:${r.subject_id}`),
  );
  const rows: {
    semester_id: string;
    section_id: string;
    subject_id: string;
    faculty_id: string;
  }[] = [];

  for (const sec of secsRes.data ?? []) {
    for (const sub of subsRes.data ?? []) {
      if (sub.year_level != null && sub.year_level !== sec.year_level) continue;
      if (!taken.has(`${sec.id}:${sub.id}`)) {
        rows.push({
          semester_id: targetSemesterId,
          section_id: sec.id,
          subject_id: sub.id,
          faculty_id: facultyId,
        });
      }
    }
  }

  if (rows.length === 0) return { assigned: 0, error: null };

  const { data: inserted, error: insertErr } = await client
    .from('section_subjects')
    .upsert(rows, { onConflict: 'section_id,subject_id,semester_id', ignoreDuplicates: true })
    .select('id, section_id');

  if (insertErr) return { assigned: 0, error: insertErr };

  for (const row of inserted ?? []) {
    const { error: enrErr } = await enrollSectionStudentsInClass(client, {
      sectionSubjectId: row.id,
      sectionId: row.section_id,
      semesterId: targetSemesterId,
    });
    if (enrErr) return { assigned: rows.length, error: enrErr };
  }

  return { assigned: rows.length, error: null };
}

/**
 * Expands deduplicated student IDs × class assignment IDs into unique
 * `(student_id, section_subject_id)` rows for manual batch enrollment.
 */
export function expandEnrollmentPairs(
  studentIds: string[],
  classIds: string[],
): { student_id: string; section_subject_id: string }[] {
  const uniqueStudents = [...new Set(studentIds.map((id) => id.trim()).filter(Boolean))];
  const uniqueClasses = [...new Set(classIds.map((id) => id.trim()).filter(Boolean))];
  const rows: { student_id: string; section_subject_id: string }[] = [];
  for (const student_id of uniqueStudents) {
    for (const section_subject_id of uniqueClasses) {
      rows.push({ student_id, section_subject_id });
    }
  }
  return rows;
}

/** Inserts deduplicated student × class enrollment pairs and reports added/skipped counts. */
export async function batchCreateEnrollments(
  client: SupabaseClient,
  rows: { student_id: string; section_subject_id: string }[],
): Promise<{ error: { message: string } | null; message?: string }> {
  if (rows.length === 0) {
    return { error: { message: 'Select at least one student and one class.' } };
  }
  const { data, error } = await client
    .from('enrollments')
    .upsert(rows, { onConflict: 'student_id,section_subject_id', ignoreDuplicates: true })
    .select('id');
  if (error) return { error };
  const added = data?.length ?? 0;
  const skipped = rows.length - added;
  const message =
    added === 0
      ? 'Selected students are already enrolled in those classes.'
      : `Enrolled ${added} class assignment${added === 1 ? '' : 's'}${skipped > 0 ? ` (${skipped} already enrolled)` : ''}.`;
  return { error: null, message };
}

export type DeletableAdminTable =
  | 'programs'
  | 'sections'
  | 'subjects'
  | 'questions'
  | 'semesters'
  | 'section_subjects'
  | 'enrollments';

async function deleteClassesCascade(
  client: SupabaseClient,
  classIds: string[],
): Promise<{ message: string } | null> {
  if (classIds.length === 0) return null;
  const { error: evalErr } = await client.from('evaluations').delete().in('section_subject_id', classIds);
  if (evalErr) return evalErr;
  const { error: enrErr } = await client.from('enrollments').delete().in('section_subject_id', classIds);
  if (enrErr) return enrErr;
  const { error: clsErr } = await client.from('section_subjects').delete().in('id', classIds);
  return clsErr ?? null;
}

/**
 * Deletes an admin catalog/period/enrollment row after clearing dependent rows
 * in FK order (evaluations, evaluation_answers, enrollments, section_subjects)
 * so `ON DELETE NO ACTION` constraints never block Dean cleanup actions.
 */
export async function deleteAdminRecordCascade(
  client: SupabaseClient,
  table: DeletableAdminTable,
  id: string,
): Promise<{ error: { message: string } | null }> {
  if (table === 'enrollments') {
    const { error: evalErr } = await client.from('evaluations').delete().eq('enrollment_id', id);
    if (evalErr) return { error: evalErr };
    const { error } = await client.from('enrollments').delete().eq('id', id);
    return { error: error ?? null };
  }

  if (table === 'section_subjects') {
    const err = await deleteClassesCascade(client, [id]);
    return { error: err };
  }

  if (table === 'semesters') {
    const { error: evalErr } = await client.from('evaluations').delete().eq('semester_id', id);
    if (evalErr) return { error: evalErr };
    const { data: clsRows, error: clsListErr } = await client
      .from('section_subjects')
      .select('id')
      .eq('semester_id', id);
    if (clsListErr) return { error: clsListErr };
    const clsErr = await deleteClassesCascade(client, (clsRows ?? []).map((r) => r.id));
    if (clsErr) return { error: clsErr };
    const { error } = await client.from('semesters').delete().eq('id', id);
    return { error: error ?? null };
  }

  if (table === 'questions') {
    const { error: ansErr } = await client.from('evaluation_answers').delete().eq('question_id', id);
    if (ansErr) return { error: ansErr };
    const { error } = await client.from('questions').delete().eq('id', id);
    return { error: error ?? null };
  }

  if (table === 'sections') {
    const { error: profErr } = await client.from('profiles').update({ section_id: null }).eq('section_id', id);
    if (profErr) return { error: profErr };
    const { data: clsRows, error: clsListErr } = await client
      .from('section_subjects')
      .select('id')
      .eq('section_id', id);
    if (clsListErr) return { error: clsListErr };
    const clsErr = await deleteClassesCascade(client, (clsRows ?? []).map((r) => r.id));
    if (clsErr) return { error: clsErr };
    const { error } = await client.from('sections').delete().eq('id', id);
    return { error: error ?? null };
  }

  if (table === 'subjects') {
    const { data: clsRows, error: clsListErr } = await client
      .from('section_subjects')
      .select('id')
      .eq('subject_id', id);
    if (clsListErr) return { error: clsListErr };
    const clsErr = await deleteClassesCascade(client, (clsRows ?? []).map((r) => r.id));
    if (clsErr) return { error: clsErr };
    const { error } = await client.from('subjects').delete().eq('id', id);
    return { error: error ?? null };
  }

  // programs: unlink profiles, cascade sections/subjects classes, then delete sections, subjects, program
  const { error: profErr } = await client
    .from('profiles')
    .update({ program_id: null, section_id: null })
    .eq('program_id', id);
  if (profErr) return { error: profErr };

  const [secsRes, subsRes] = await Promise.all([
    client.from('sections').select('id').eq('program_id', id),
    client.from('subjects').select('id').eq('program_id', id),
  ]);
  if (secsRes.error ?? subsRes.error) return { error: secsRes.error ?? subsRes.error };

  const secIds = (secsRes.data ?? []).map((r) => r.id);
  const subIds = (subsRes.data ?? []).map((r) => r.id);
  const classIdSet = new Set<string>();
  if (secIds.length > 0) {
    const { data, error } = await client.from('section_subjects').select('id').in('section_id', secIds);
    if (error) return { error };
    for (const r of data ?? []) classIdSet.add(r.id);
  }
  if (subIds.length > 0) {
    const { data, error } = await client.from('section_subjects').select('id').in('subject_id', subIds);
    if (error) return { error };
    for (const r of data ?? []) classIdSet.add(r.id);
  }

  const clsErr = await deleteClassesCascade(client, [...classIdSet]);
  if (clsErr) return { error: clsErr };
  if (secIds.length > 0) {
    const { error } = await client.from('sections').delete().in('id', secIds);
    if (error) return { error };
  }
  if (subIds.length > 0) {
    const { error } = await client.from('subjects').delete().in('id', subIds);
    if (error) return { error };
  }
  const { error } = await client.from('programs').delete().eq('id', id);
  return { error: error ?? null };
}
