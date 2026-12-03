'use server';

import { revalidatePath } from 'next/cache';
import { dropListCache } from '@/lib/cache';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';
import { parseCsv } from '@/lib/csv';
import { formatNameLive } from '@/lib/format-name';
import {
  enrollSectionStudentsForSemester,
  enrollSectionStudentsInClass,
  enrollStudentInSectionClasses,
  expandEnrollmentPairs,
} from '@/lib/program-assignments';

export type AdminActionResult = { ok?: boolean; error?: string; message?: string };

type FormDataLike = FormData;

function str(fd: FormDataLike, key: string): string {
  return String(fd.get(key) ?? '').trim();
}

async function adminClient() {
  await requireRole('dean', 'admin'); // RLS also enforces this — belt and suspenders
  return createClient();
}

async function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const { createClient: createAdmin } = await import('@supabase/supabase-js');
  return createAdmin(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function refresh() {
  revalidatePath('/admin');
  revalidatePath('/student');
  revalidatePath('/faculty');
  revalidatePath('/dean');
  revalidatePath('/dean/history');
  revalidatePath('/reports');
  // Admin mutations are the only writers for the memoised semester list and
  // faculty picker, so the memo has to go with the rendered page.
  dropListCache();
}

/**
 * Runs one admin mutation: captures the DB error, writes the admin_audit
 * trail, and returns the error for the form to render. Nothing here fails
 * silently — every caller gets an answer.
 */
async function run(
  supabase: Awaited<ReturnType<typeof adminClient>>,
  action: string,
  details: Record<string, unknown>,
  op: () => PromiseLike<{ error: { message: string } | null; message?: string }>,
): Promise<AdminActionResult> {
  const { error, message: okMessage } = await op();
  const message = error?.message ?? null;
  await supabase.from('admin_audit').insert({ action, details, error: message });
  refresh();
  return message ? { error: message } : { ok: true, message: okMessage };
}

// ── semesters / eval period ──────────────────────────────────

function parseManilaDateTime(value: string, endOfDay = false): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}+08:00`);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  // datetime-local submits wall-clock time without offset; parse as Asia/Manila (UTC+8).
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}+08:00`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export async function createSemester(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const opensAt = parseManilaDateTime(str(fd, 'opens_at'), false);
  const closesAt = parseManilaDateTime(str(fd, 'closes_at'), true);
  return run(supabase, 'create_semester', { academic_year: str(fd, 'academic_year'), term: str(fd, 'term') }, async () => {
    if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt)) {
      return { error: { message: 'Closing date must be after opening date.' } };
    }
    return supabase.from('semesters').insert({
      academic_year: str(fd, 'academic_year'),
      term: str(fd, 'term') as '1st' | '2nd' | 'midyear',
      is_current: false,
      is_open: false,
      opens_at: opensAt,
      closes_at: closesAt,
    });
  });
}

export async function setCurrentSemester(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  return run(supabase, 'set_current_semester', { id }, async () => {
    const { data, error } = await supabase.rpc('rpc_set_current_semester', { p_id: id });
    if (error) return { error };
    const res = data as { ok?: boolean; error?: string } | null;
    if (!res?.ok) return { error: { message: res?.error ?? 'Could not switch current semester.' } };
    const service = await serviceClient();
    return enrollSectionStudentsForSemester(service ?? supabase, id);
  });
}

export async function togglePeriod(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const open = str(fd, 'open');
  const override = open === 'auto' ? null : open === 'true' ? 'open' : 'closed';
  // manual override trumps the derived time window (see lib/types.ts)
  return run(supabase, 'toggle_period', { id, override }, () =>
    supabase
      .from('semesters')
      .update({ manual_override: override })
      .eq('id', id));
}

// ── programs / sections / subjects / questions ───────────────

export async function createProgram(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_program', { code: str(fd, 'code') }, () =>
    supabase.from('programs').insert({ code: str(fd, 'code').toUpperCase(), name: str(fd, 'name') }));
}

export async function updateProgram(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const code = str(fd, 'code').toUpperCase();
  const name = str(fd, 'name');
  return run(supabase, 'update_program', { id, code }, async () => {
    if (!UUID_RE.test(id) || !code || !name) {
      return { error: { message: 'Enter a valid program code and name.' } };
    }
    return supabase.from('programs').update({ code, name }).eq('id', id);
  });
}

export async function createSection(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_section', { program_id: str(fd, 'program_id'), name: str(fd, 'name') }, () =>
    supabase.from('sections').insert({
      program_id: str(fd, 'program_id'),
      year_level: Number(str(fd, 'year_level')),
      name: str(fd, 'name'),
    }));
}

export async function updateSection(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const programId = str(fd, 'program_id');
  const yearLevel = Number(str(fd, 'year_level'));
  const name = str(fd, 'name');
  return run(supabase, 'update_section', { id, program_id: programId, name }, async () => {
    if (!UUID_RE.test(id) || !UUID_RE.test(programId) || !Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 5 || !name) {
      return { error: { message: 'Enter a valid program, year level (1-5), and section name.' } };
    }
    return supabase
      .from('sections')
      .update({ program_id: programId, year_level: yearLevel, name })
      .eq('id', id);
  });
}

export async function createSubject(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const programId = str(fd, 'program_id') || null;
  const yearRaw = str(fd, 'year_level');
  const yearLevel = yearRaw ? Number.parseInt(yearRaw, 10) : null;
  return run(
    supabase,
    'create_subject',
    { code: str(fd, 'code'), program_id: programId, year_level: yearLevel },
    async () => {
      if (programId && !UUID_RE.test(programId)) {
        return { error: { message: 'Invalid program selected.' } };
      }
      if (yearLevel !== null && (!Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 5)) {
        return { error: { message: 'Year level must be between 1 and 5.' } };
      }
      return supabase.from('subjects').insert({
        code: str(fd, 'code').toUpperCase(),
        name: str(fd, 'name'),
        program_id: programId,
        year_level: yearLevel,
      });
    },
  );
}

export async function updateSubject(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const code = str(fd, 'code').toUpperCase();
  const name = str(fd, 'name');
  const programId = str(fd, 'program_id') || null;
  const yearRaw = str(fd, 'year_level');
  const yearLevel = yearRaw ? Number.parseInt(yearRaw, 10) : null;
  return run(supabase, 'update_subject', { id, code, program_id: programId, year_level: yearLevel }, async () => {
    if (!UUID_RE.test(id) || !code || !name) {
      return { error: { message: 'Enter a valid subject code and title.' } };
    }
    if (programId && !UUID_RE.test(programId)) {
      return { error: { message: 'Invalid program selected.' } };
    }
    if (yearLevel !== null && (!Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 5)) {
      return { error: { message: 'Year level must be between 1 and 5.' } };
    }
    return supabase
      .from('subjects')
      .update({ code, name, program_id: programId, year_level: yearLevel })
      .eq('id', id);
  });
}

export async function createQuestion(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_question', { category: str(fd, 'category') }, () =>
    supabase.from('questions').insert({
      text: str(fd, 'text'),
      category: str(fd, 'category'),
      sort_order: Number(str(fd, 'sort_order') || '0'),
    }));
}

export async function updateQuestion(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const category = str(fd, 'category');
  const text = str(fd, 'text');
  const sortOrder = Number(str(fd, 'sort_order') || '0');
  return run(supabase, 'update_question', { id, category }, async () => {
    if (!UUID_RE.test(id) || !category || !text || !Number.isFinite(sortOrder)) {
      return { error: { message: 'Enter a valid category, question text, and sort order.' } };
    }
    return supabase.from('questions').update({ category, text, sort_order: sortOrder }).eq('id', id);
  });
}

export async function toggleQuestion(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'toggle_question', { id: str(fd, 'id') }, () =>
    supabase
      .from('questions')
      .update({ active: str(fd, 'active') === 'true' })
      .eq('id', str(fd, 'id')));
}

// ── assignments & enrollments ────────────────────────────────

export async function createAssignment(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const semesterId = str(fd, 'semester_id');
  const sectionId = str(fd, 'section_id');
  const subjectId = str(fd, 'subject_id');
  const facultyId = str(fd, 'faculty_id');
  return run(supabase, 'create_assignment', { subject_id: subjectId, faculty_id: facultyId }, async () => {
    const { data, error } = await supabase
      .from('section_subjects')
      .insert({
        semester_id: semesterId,
        section_id: sectionId,
        subject_id: subjectId,
        faculty_id: facultyId,
      })
      .select('id')
      .single();
    if (error || !data) return { error };
    return enrollSectionStudentsInClass(supabase, {
      sectionSubjectId: data.id,
      sectionId,
      semesterId,
    });
  });
}

export async function updateAssignment(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const semesterId = str(fd, 'semester_id');
  const sectionId = str(fd, 'section_id');
  const subjectId = str(fd, 'subject_id');
  const facultyId = str(fd, 'faculty_id');
  return run(
    supabase,
    'update_assignment',
    { id, semester_id: semesterId, section_id: sectionId, subject_id: subjectId, faculty_id: facultyId },
    async () => {
      if (![id, semesterId, sectionId, subjectId, facultyId].every((v) => UUID_RE.test(v))) {
        return { error: { message: 'Select a valid semester, section, subject, and faculty.' } };
      }
      const { error } = await supabase
        .from('section_subjects')
        .update({
          semester_id: semesterId,
          section_id: sectionId,
          subject_id: subjectId,
          faculty_id: facultyId,
        })
        .eq('id', id);
      if (error) return { error };
      return enrollSectionStudentsInClass(supabase, {
        sectionSubjectId: id,
        sectionId,
        semesterId,
      });
    },
  );
}

export async function createEnrollment(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const rawStudents = fd.getAll('student_ids').map((v) => String(v).trim()).filter(Boolean);
  const rawClasses = fd.getAll('section_subject_ids').map((v) => String(v).trim()).filter(Boolean);
  const studentIds = rawStudents.length > 0 ? rawStudents : [str(fd, 'student_id')].filter(Boolean);
  const classIds = rawClasses.length > 0 ? rawClasses : [str(fd, 'section_subject_id')].filter(Boolean);
  const rows = expandEnrollmentPairs(studentIds, classIds);

  return run(
    supabase,
    'create_enrollment',
    {
      student_count: new Set(rows.map((r) => r.student_id)).size,
      class_count: new Set(rows.map((r) => r.section_subject_id)).size,
    },
    async () => {
      if (rows.length === 0) {
        return { error: { message: 'Select at least one student and one class.' } };
      }
      const { data, error } = await supabase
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
    },
  );
}

// ── delete (allowlisted tables only) ─────────────────────────

const DELETABLE = new Set([
  'programs',
  'sections',
  'subjects',
  'questions',
  'semesters',
  'section_subjects',
  'enrollments',
] as const);

export async function adminDelete(_prev: AdminActionResult, fd: FormDataLike) {
  const table = str(fd, 'table');
  if (!DELETABLE.has(table as (typeof DELETABLE extends Set<infer T> ? T : never))) {
    return { error: `Unknown table "${table}".` };
  }
  const supabase = await adminClient();
  return run(supabase, 'delete', { table, id: str(fd, 'id') }, () =>
    supabase.from(table).delete().eq('id', str(fd, 'id')));
}

// ── staff provisioning & role management ─────────────────────

const STAFF_ROLES = new Set(['faculty', 'dean'] as const);
const ALL_ROLES = new Set(['student', 'faculty', 'dean'] as const);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseLoadTargets(fd: FormDataLike): {
  pairs: { sectionId: string; subjectId: string }[];
  error?: string;
} {
  const raw = fd.getAll('assignment_targets').map((v) => String(v).trim()).filter(Boolean);
  const seen = new Set<string>();
  const pairs: { sectionId: string; subjectId: string }[] = [];

  for (const item of raw) {
    const [secId, subId] = item.split(':');
    if (!secId || !subId || !UUID_RE.test(secId) || !UUID_RE.test(subId)) {
      return { pairs: [], error: 'Invalid class selection in teaching load checklist.' };
    }
    const key = `${secId}:${subId}`;
    if (!seen.has(key)) {
      seen.add(key);
      pairs.push({ sectionId: secId, subjectId: subId });
    }
  }

  const singleSec = str(fd, 'section_id') || null;
  const singleSub = str(fd, 'subject_id') || null;
  if ((singleSec && !singleSub) || (!singleSec && singleSub)) {
    return {
      pairs: [],
      error: 'Select both a section and a subject for the initial class assignment, or leave both blank.',
    };
  }
  if (singleSec && singleSub) {
    if (!UUID_RE.test(singleSec) || !UUID_RE.test(singleSub)) {
      return { pairs: [], error: 'Invalid section or subject selected.' };
    }
    const key = `${singleSec}:${singleSub}`;
    if (!seen.has(key)) pairs.push({ sectionId: singleSec, subjectId: singleSub });
  }
  return { pairs };
}

export async function createStaffAccount(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const fullName = formatNameLive(str(fd, 'full_name'), true);
  const email = str(fd, 'email').toLowerCase();
  const role = str(fd, 'role');
  const programId = str(fd, 'program_id') || null;
  const semesterId = str(fd, 'semester_id') || null;
  const password = String(fd.get('password') ?? '');
  const parsedLoads = parseLoadTargets(fd);

  return run(
    supabase,
    'create_staff_account',
    { email, role, full_name: fullName, program_id: programId, loads: parsedLoads.pairs.length },
    async () => {
      if (!fullName || fullName.length > 120) {
        return { error: { message: 'Enter a full name (120 characters or fewer).' } };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { error: { message: 'Enter a valid email address.' } };
      }
      if (!STAFF_ROLES.has(role as 'faculty' | 'dean')) {
        return { error: { message: 'Choose Faculty or Dean.' } };
      }
      if (programId && !UUID_RE.test(programId)) {
        return { error: { message: 'Invalid program selected.' } };
      }
      if (parsedLoads.error) {
        return { error: { message: parsedLoads.error } };
      }
      if (password.length < 8) {
        return { error: { message: 'Temporary password must be at least 8 characters.' } };
      }

      const service = await serviceClient();
      if (!service) {
        return { error: { message: 'Server provisioning key is not configured.' } };
      }

      let assignSemesterId: string | null = null;
      if (role === 'faculty' && parsedLoads.pairs.length > 0) {
        if (semesterId && UUID_RE.test(semesterId)) {
          assignSemesterId = semesterId;
        } else {
          const { data: curSem } = await service
            .from('semesters')
            .select('id')
            .eq('is_current', true)
            .maybeSingle();
          assignSemesterId = curSem?.id ?? null;
        }
        if (!assignSemesterId) {
          return {
            error: {
              message: 'No current semester is active yet. Set a current semester first or leave teaching load unchecked.',
            },
          };
        }

        const { data: existingRows } = await service
          .from('section_subjects')
          .select('section_id, subject_id')
          .eq('semester_id', assignSemesterId);
        const taken = new Set((existingRows ?? []).map((r) => `${r.section_id}:${r.subject_id}`));
        const conflict = parsedLoads.pairs.find((p) => taken.has(`${p.sectionId}:${p.subjectId}`));
        if (conflict) {
          return {
            error: {
              message: 'One or more checked classes already have an assigned instructor for the current semester.',
            },
          };
        }
      }

      const { data: created, error: createErr } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role, full_name: fullName },
      });

      if (createErr || !created?.user?.id) {
        const msg = createErr?.message ?? 'Could not create account.';
        if (msg.includes('already registered') || msg.includes('already exists')) {
          return { error: { message: 'An account with this email already exists. Adjust their role below instead.' } };
        }
        return { error: { message: msg } };
      }

      // handle_new_user() defaults every new user to 'student'; apply role + designated program.
      const { error: profileErr } = await service
        .from('profiles')
        .update({ role, full_name: fullName, program_id: programId })
        .eq('id', created.user.id);

      if (profileErr) return { error: profileErr };

      if (role === 'faculty' && assignSemesterId && parsedLoads.pairs.length > 0) {
        const { data: inserted, error: loadErr } = await service
          .from('section_subjects')
          .insert(
            parsedLoads.pairs.map((p) => ({
              semester_id: assignSemesterId,
              section_id: p.sectionId,
              subject_id: p.subjectId,
              faculty_id: created.user.id,
            })),
          )
          .select('id, section_id');
        if (loadErr) return { error: loadErr };
        for (const row of inserted ?? []) {
          const { error: enrErr } = await enrollSectionStudentsInClass(service, {
            sectionSubjectId: row.id,
            sectionId: row.section_id,
            semesterId: assignSemesterId,
          });
          if (enrErr) return { error: enrErr };
        }
      }

      return { error: null };
    },
  );
}

export async function updateUserRole(_prev: AdminActionResult, fd: FormDataLike) {
  const currentAdmin = await requireRole('dean', 'admin');
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const role = str(fd, 'role');

  return run(supabase, 'update_user_role', { id, role }, async () => {
    if (!UUID_RE.test(id)) {
      return { error: { message: 'Invalid user ID.' } };
    }
    if (!ALL_ROLES.has(role as 'student' | 'faculty' | 'dean')) {
      return { error: { message: 'Invalid role selected.' } };
    }
    if (id === currentAdmin.id && role !== 'dean') {
      return { error: { message: 'You cannot remove your own dean role while signed in.' } };
    }

    const service = await serviceClient();
    if (!service) {
      return { error: { message: 'Server provisioning key is not configured.' } };
    }

    const { error } = await service.from('profiles').update({ role }).eq('id', id);
    if (error) return { error };
    return { error: null };
  });
}

export async function updateUserAccount(_prev: AdminActionResult, fd: FormDataLike) {
  const currentAdmin = await requireRole('dean', 'admin');
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const fullName = formatNameLive(str(fd, 'full_name'), true);
  const role = str(fd, 'role');
  const programIdRaw = str(fd, 'program_id') || null;
  const studentNoRaw = str(fd, 'student_no') || null;
  const yearLevelRaw = str(fd, 'year_level');
  const sectionIdRaw = str(fd, 'section_id') || null;
  const password = String(fd.get('password') ?? '');

  return run(
    supabase,
    'update_user_account',
    {
      id,
      full_name: fullName,
      role,
      program_id: programIdRaw,
      section_id: sectionIdRaw,
      password_reset: password.length > 0,
    },
    async () => {
      if (!UUID_RE.test(id)) {
        return { error: { message: 'Invalid user ID.' } };
      }
      if (!fullName || fullName.length > 120) {
        return { error: { message: 'Enter a full name (120 characters or fewer).' } };
      }
      if (!ALL_ROLES.has(role as 'student' | 'faculty' | 'dean')) {
        return { error: { message: 'Invalid role selected.' } };
      }
      if (id === currentAdmin.id && role !== 'dean') {
        return { error: { message: 'You cannot remove your own dean role while signed in.' } };
      }
      if (programIdRaw && !UUID_RE.test(programIdRaw)) {
        return { error: { message: 'Invalid program selected.' } };
      }
      if (sectionIdRaw && !UUID_RE.test(sectionIdRaw)) {
        return { error: { message: 'Invalid section selected.' } };
      }
      if (studentNoRaw && !/^(?:\d{7}|\d{4}-\d{4})$/.test(studentNoRaw)) {
        return { error: { message: 'Student ID must be 7 digits (e.g. 2312345) or YYYY-NNNN.' } };
      }
      const parsedYear = yearLevelRaw ? Number.parseInt(yearLevelRaw, 10) : null;
      if (parsedYear !== null && (!Number.isInteger(parsedYear) || parsedYear < 1 || parsedYear > 5)) {
        return { error: { message: 'Year level must be between 1 and 5.' } };
      }
      if (password.length > 0 && password.length < 8) {
        return { error: { message: 'New password must be at least 8 characters.' } };
      }

      const service = await serviceClient();
      if (!service) {
        return { error: { message: 'Server provisioning key is not configured.' } };
      }

      let resolvedProgramId = programIdRaw;
      let resolvedYearLevel = role === 'student' ? parsedYear : null;
      let resolvedSectionId = role === 'student' ? sectionIdRaw : null;

      if (role === 'student' && resolvedSectionId) {
        const { data: secRow } = await service
          .from('sections')
          .select('id, program_id, year_level')
          .eq('id', resolvedSectionId)
          .maybeSingle();
        if (secRow) {
          resolvedProgramId = secRow.program_id;
          resolvedYearLevel = secRow.year_level;
        }
      } else if (role === 'student' && resolvedProgramId && resolvedYearLevel && !resolvedSectionId) {
        const { data: secRows } = await service
          .from('sections')
          .select('id, name')
          .eq('program_id', resolvedProgramId)
          .eq('year_level', resolvedYearLevel)
          .order('name');
        const matched = secRows?.find((s) => s.name === 'A') ?? secRows?.[0];
        resolvedSectionId = matched?.id ?? null;
      }

      const profileUpdate: {
        full_name: string;
        role: string;
        program_id: string | null;
        student_no?: string | null;
        year_level?: number | null;
        section_id?: string | null;
      } = {
        full_name: fullName,
        role,
        program_id: resolvedProgramId,
      };
      if (role === 'student') {
        profileUpdate.student_no = studentNoRaw;
        profileUpdate.year_level = resolvedYearLevel;
        profileUpdate.section_id = resolvedSectionId;
      } else {
        profileUpdate.year_level = null;
        profileUpdate.section_id = null;
      }

      const { error: profileErr } = await service
        .from('profiles')
        .update(profileUpdate)
        .eq('id', id);
      if (profileErr) return { error: profileErr };

      if (role === 'student' && resolvedSectionId) {
        const { error: enrollErr } = await enrollStudentInSectionClasses(service, {
          studentId: id,
          sectionId: resolvedSectionId,
        });
        if (enrollErr) return { error: enrollErr };
      }

      if (role === 'faculty' && str(fd, 'sync_assignments') === '1') {
        const parsedLoads = parseLoadTargets(fd);
        if (parsedLoads.error) return { error: { message: parsedLoads.error } };

        const { data: curSem } = await service
          .from('semesters')
          .select('id')
          .eq('is_current', true)
          .maybeSingle();
        if (curSem?.id) {
          const { data: owned } = await service
            .from('section_subjects')
            .select('id, section_id, subject_id')
            .eq('semester_id', curSem.id)
            .eq('faculty_id', id);

          const wantedKeys = new Set(parsedLoads.pairs.map((p) => `${p.sectionId}:${p.subjectId}`));
          const ownedMap = new Map((owned ?? []).map((r) => [`${r.section_id}:${r.subject_id}`, r.id]));

          const toRemoveIds = [...ownedMap.entries()]
            .filter(([k]) => !wantedKeys.has(k))
            .map(([, rowId]) => rowId);
          if (toRemoveIds.length > 0) {
            const { error: delErr } = await service
              .from('section_subjects')
              .delete()
              .in('id', toRemoveIds);
            if (delErr) {
              return {
                error: {
                  message:
                    'Could not unassign a class that already has student enrollments or evaluations. Edit or remove it in Assignments.',
                },
              };
            }
          }

          const toAdd = parsedLoads.pairs.filter((p) => !ownedMap.has(`${p.sectionId}:${p.subjectId}`));
          if (toAdd.length > 0) {
            const { data: inserted, error: addErr } = await service
              .from('section_subjects')
              .insert(
                toAdd.map((p) => ({
                  semester_id: curSem.id,
                  section_id: p.sectionId,
                  subject_id: p.subjectId,
                  faculty_id: id,
                })),
              )
              .select('id, section_id');
            if (addErr) return { error: addErr };
            for (const row of inserted ?? []) {
              const { error: enrErr } = await enrollSectionStudentsInClass(service, {
                sectionSubjectId: row.id,
                sectionId: row.section_id,
                semesterId: curSem.id,
              });
              if (enrErr) return { error: enrErr };
            }
          }
        }
      }

      const authUpdate: { password?: string; user_metadata: { full_name: string; role: string } } = {
        user_metadata: { full_name: fullName, role },
      };
      if (password.length >= 8) {
        authUpdate.password = password;
      }
      const { error: authErr } = await service.auth.admin.updateUserById(id, authUpdate);
      if (authErr) return { error: authErr };

      return { error: null };
    },
  );
}

export async function deleteUserAccount(_prev: AdminActionResult, fd: FormDataLike) {
  const currentAdmin = await requireRole('dean', 'admin');
  const supabase = await adminClient();
  const id = str(fd, 'id');

  return run(supabase, 'delete_user_account', { id }, async () => {
    if (!UUID_RE.test(id)) {
      return { error: { message: 'Invalid user ID.' } };
    }
    if (id === currentAdmin.id) {
      return { error: { message: 'You cannot delete your own account while signed in.' } };
    }

    const service = await serviceClient();
    if (!service) {
      return { error: { message: 'Server provisioning key is not configured.' } };
    }

    const [evalsRes, loadsRes, enrollsRes] = await Promise.all([
      service.from('evaluations').select('id', { count: 'exact', head: true }).eq('student_id', id),
      service.from('section_subjects').select('id', { count: 'exact', head: true }).eq('faculty_id', id),
      service.from('enrollments').select('id', { count: 'exact', head: true }).eq('student_id', id),
    ]);

    if ((evalsRes.count ?? 0) > 0) {
      return { error: { message: 'Cannot delete an account with submitted evaluations.' } };
    }
    if ((loadsRes.count ?? 0) > 0 || (enrollsRes.count ?? 0) > 0) {
      return {
        error: {
          message: 'Remove this account’s class assignments or enrollments first before deleting it.',
        },
      };
    }

    const { error: profileErr } = await service.from('profiles').delete().eq('id', id);
    if (profileErr) return { error: profileErr };

    const { error: authErr } = await service.auth.admin.deleteUser(id);
    if (authErr && !authErr.message.toLowerCase().includes('not found')) {
      return { error: authErr };
    }

    return { error: null };
  });
}

// ── CSV bulk imports (assignments & enrollments) ─────────────

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, ' ');
}

async function readCsvRows(fd: FormDataLike): Promise<{ rows: string[][]; error?: string }> {
  const file = fd.get('csv_file');
  let raw = str(fd, 'csv_text');
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) {
      return { rows: [], error: 'CSV file must be 2 MB or smaller.' };
    }
    raw = await file.text();
  }
  const rows = parseCsv(raw);
  if (rows.length === 0) {
    return { rows: [], error: 'Upload a CSV file or paste CSV rows first.' };
  }
  return { rows };
}

export async function importAssignmentsCsv(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'import_assignments_csv', {}, async () => {
    const { rows, error: csvErr } = await readCsvRows(fd);
    if (csvErr) return { error: { message: csvErr } };

    const service = await serviceClient();
    const reader = service ?? supabase;
    const [semsRes, secsRes, subsRes, profsRes] = await Promise.all([
      reader.from('semesters').select('id, academic_year, term, is_current'),
      reader.from('sections').select('id, year_level, name, program:programs(code)'),
      reader.from('subjects').select('id, code'),
      reader.from('profiles').select('id, full_name, role').eq('role', 'faculty'),
    ]);
    const loadErr = semsRes.error ?? secsRes.error ?? subsRes.error ?? profsRes.error;
    if (loadErr) return { error: loadErr };

    const semesters = semsRes.data ?? [];
    const curSem = semesters.find((s) => s.is_current) ?? null;
    const semByKey = new Map(
      semesters.map((s) => [normalizeKey(`${s.academic_year} ${s.term}`), s.id]),
    );
    const secByKey = new Map<string, string>();
    for (const s of secsRes.data ?? []) {
      const prog = Array.isArray(s.program) ? s.program[0] : s.program;
      if (prog?.code) {
        secByKey.set(normalizeKey(`${prog.code} ${s.year_level}-${s.name}`), s.id);
      }
    }
    const subByCode = new Map((subsRes.data ?? []).map((s) => [s.code.trim().toUpperCase(), s.id]));
    const facByKey = new Map((profsRes.data ?? []).map((f) => [f.full_name.trim().toLowerCase(), f.id]));
    if (service) {
      const { data: userList } = await service.auth.admin.listUsers({ perPage: 1000 });
      for (const u of userList?.users ?? []) {
        if (u.email && profsRes.data?.some((f) => f.id === u.id)) {
          facByKey.set(u.email.trim().toLowerCase(), u.id);
        }
      }
    }

    const startIdx = /^(section|program)$/i.test(rows[0]?.[0] ?? '') ? 1 : 0;
    const dataRows = rows.slice(startIdx);
    if (dataRows.length === 0) return { error: { message: 'CSV has no data rows.' } };

    const payload: { semester_id: string; section_id: string; subject_id: string; faculty_id: string }[] = [];
    for (let i = 0; i < dataRows.length; i++) {
      const line = startIdx + i + 1;
      const [secRaw = '', subRaw = '', facRaw = '', semRaw = ''] = dataRows[i];
      const sectionId = secByKey.get(normalizeKey(secRaw));
      if (!sectionId) return { error: { message: `Row ${line}: unknown section "${secRaw}" (use e.g. BSCS 4-A).` } };
      const subjectId = subByCode.get(subRaw.trim().toUpperCase());
      if (!subjectId) return { error: { message: `Row ${line}: unknown subject code "${subRaw}".` } };
      const facultyId = facByKey.get(facRaw.trim().toLowerCase());
      if (!facultyId) return { error: { message: `Row ${line}: unknown faculty "${facRaw}".` } };
      const semesterId = semRaw.trim() ? semByKey.get(normalizeKey(semRaw)) : curSem?.id;
      if (!semesterId) return { error: { message: `Row ${line}: semester not found (or no current semester set).` } };
      payload.push({ semester_id: semesterId, section_id: sectionId, subject_id: subjectId, faculty_id: facultyId });
    }

    const { data: upserted, error: upErr } = await reader
      .from('section_subjects')
      .upsert(payload, { onConflict: 'section_id,subject_id,semester_id' })
      .select('id, section_id, semester_id');
    if (upErr) return { error: upErr };

    for (const row of upserted ?? []) {
      const { error: enrErr } = await enrollSectionStudentsInClass(reader, {
        sectionSubjectId: row.id,
        sectionId: row.section_id,
        semesterId: row.semester_id,
      });
      if (enrErr) return { error: enrErr };
    }

    return { error: null, message: `Imported ${payload.length} class assignment${payload.length === 1 ? '' : 's'}.` };
  });
}

export async function importEnrollmentsCsv(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'import_enrollments_csv', {}, async () => {
    const { rows, error: csvErr } = await readCsvRows(fd);
    if (csvErr) return { error: { message: csvErr } };

    const service = await serviceClient();
    const reader = service ?? supabase;
    const [semsRes, classesRes, studentsRes] = await Promise.all([
      reader.from('semesters').select('id, academic_year, term, is_current'),
      reader
        .from('section_subjects')
        .select('id, semester_id, section:sections(year_level, name, program:programs(code)), subject:subjects(code)'),
      reader.from('profiles').select('id, student_no, full_name').eq('role', 'student'),
    ]);
    const loadErr = semsRes.error ?? classesRes.error ?? studentsRes.error;
    if (loadErr) return { error: loadErr };

    const semesters = semsRes.data ?? [];
    const curSem = semesters.find((s) => s.is_current) ?? null;
    const semByKey = new Map(semesters.map((s) => [normalizeKey(`${s.academic_year} ${s.term}`), s.id]));

    const studentByKey = new Map<string, string>();
    for (const st of studentsRes.data ?? []) {
      if (st.student_no) studentByKey.set(st.student_no.trim().toLowerCase(), st.id);
      if (st.full_name) studentByKey.set(st.full_name.trim().toLowerCase(), st.id);
    }

    const classByKey = new Map<string, string>();
    for (const c of classesRes.data ?? []) {
      const sec = Array.isArray(c.section) ? c.section[0] : c.section;
      const prog = sec ? (Array.isArray(sec.program) ? sec.program[0] : sec.program) : null;
      const sub = Array.isArray(c.subject) ? c.subject[0] : c.subject;
      if (prog?.code && sec && sub?.code) {
        const secKey = normalizeKey(`${prog.code} ${sec.year_level}-${sec.name}`);
        classByKey.set(`${c.semester_id}|${secKey}|${sub.code.trim().toUpperCase()}`, c.id);
      }
    }

    const startIdx = /^student/i.test(rows[0]?.[0] ?? '') ? 1 : 0;
    const dataRows = rows.slice(startIdx);
    if (dataRows.length === 0) return { error: { message: 'CSV has no data rows.' } };

    const payload: { student_id: string; section_subject_id: string }[] = [];
    for (let i = 0; i < dataRows.length; i++) {
      const line = startIdx + i + 1;
      const [stuRaw = '', secRaw = '', subRaw = '', semRaw = ''] = dataRows[i];
      const studentId = studentByKey.get(stuRaw.trim().toLowerCase());
      if (!studentId) return { error: { message: `Row ${line}: unknown student "${stuRaw}".` } };
      const semesterId = semRaw.trim() ? semByKey.get(normalizeKey(semRaw)) : curSem?.id;
      if (!semesterId) return { error: { message: `Row ${line}: semester not found.` } };
      const key = `${semesterId}|${normalizeKey(secRaw)}|${subRaw.trim().toUpperCase()}`;
      const classId = classByKey.get(key);
      if (!classId) {
        return {
          error: {
            message: `Row ${line}: no class assignment for "${secRaw}" · "${subRaw}" in that semester.`,
          },
        };
      }
      payload.push({ student_id: studentId, section_subject_id: classId });
    }

    const { error: enrErr } = await reader
      .from('enrollments')
      .upsert(payload, { onConflict: 'student_id,section_subject_id', ignoreDuplicates: true });
    if (enrErr) return { error: enrErr };

    return { error: null, message: `Imported ${payload.length} enrollment${payload.length === 1 ? '' : 's'}.` };
  });
}
