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
