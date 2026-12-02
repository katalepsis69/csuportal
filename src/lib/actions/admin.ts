'use server';

import { revalidatePath } from 'next/cache';
import { dropListCache } from '@/lib/cache';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';

export type AdminActionResult = { ok?: boolean; error?: string };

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
  op: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<AdminActionResult> {
  const { error } = await op();
  const message = error?.message ?? null;
  await supabase.from('admin_audit').insert({ action, details, error: message });
  refresh();
  return message ? { error: message } : { ok: true };
}

// ── semesters / eval period ──────────────────────────────────

function parseManilaDateTime(value: string): string | null {
  if (!value) return null;
  // datetime-local submits wall-clock time without offset; parse as Asia/Manila (UTC+8).
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}+08:00`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export async function createSemester(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const opensAt = parseManilaDateTime(str(fd, 'opens_at'));
  const closesAt = parseManilaDateTime(str(fd, 'closes_at'));
  return run(supabase, 'create_semester', { academic_year: str(fd, 'academic_year'), term: str(fd, 'term') }, () =>
    supabase.from('semesters').insert({
      academic_year: str(fd, 'academic_year'),
      term: str(fd, 'term') as '1st' | '2nd' | 'midyear',
      is_current: false,
      is_open: false,
      opens_at: opensAt,
      closes_at: closesAt,
    }));
}

export async function setCurrentSemester(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  return run(supabase, 'set_current_semester', { id }, async () => {
    const { data, error } = await supabase.rpc('rpc_set_current_semester', { p_id: id });
    if (error) return { error };
    const res = data as { ok?: boolean; error?: string } | null;
    if (!res?.ok) return { error: { message: res?.error ?? 'Could not switch current semester.' } };
    return { error: null };
  });
}

export async function togglePeriod(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const id = str(fd, 'id');
  const open = str(fd, 'open') === 'true';
  // manual override trumps the derived time window (see lib/types.ts)
  return run(supabase, 'toggle_period', { id, open }, () =>
    supabase
      .from('semesters')
      .update({ manual_override: open ? 'open' : 'closed' })
      .eq('id', id));
}

// ── programs / sections / subjects / questions ───────────────

export async function createProgram(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_program', { code: str(fd, 'code') }, () =>
    supabase.from('programs').insert({ code: str(fd, 'code').toUpperCase(), name: str(fd, 'name') }));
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

export async function createSubject(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_subject', { code: str(fd, 'code') }, () =>
    supabase.from('subjects').insert({ code: str(fd, 'code').toUpperCase(), name: str(fd, 'name') }));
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
  return run(supabase, 'create_assignment', { subject_id: str(fd, 'subject_id'), faculty_id: str(fd, 'faculty_id') }, () =>
    supabase.from('section_subjects').insert({
      semester_id: str(fd, 'semester_id'),
      section_id: str(fd, 'section_id'),
      subject_id: str(fd, 'subject_id'),
      faculty_id: str(fd, 'faculty_id'),
    }));
}

export async function createEnrollment(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  return run(supabase, 'create_enrollment', { student_id: str(fd, 'student_id') }, () =>
    supabase.from('enrollments').insert({
      student_id: str(fd, 'student_id'),
      section_subject_id: str(fd, 'section_subject_id'),
    }));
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

export async function createStaffAccount(_prev: AdminActionResult, fd: FormDataLike) {
  const supabase = await adminClient();
  const fullName = str(fd, 'full_name');
  const email = str(fd, 'email').toLowerCase();
  const role = str(fd, 'role');
  const programId = str(fd, 'program_id') || null;
  const semesterId = str(fd, 'semester_id') || null;
  const sectionId = str(fd, 'section_id') || null;
  const subjectId = str(fd, 'subject_id') || null;
  const password = String(fd.get('password') ?? '');

  return run(
    supabase,
    'create_staff_account',
    { email, role, full_name: fullName, program_id: programId, subject_id: subjectId },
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
      if ((sectionId && !subjectId) || (!sectionId && subjectId)) {
        return {
          error: {
            message: 'Select both a section and a subject for the initial class assignment, or leave both blank.',
          },
        };
      }
      if (sectionId && !UUID_RE.test(sectionId)) {
        return { error: { message: 'Invalid section selected.' } };
      }
      if (subjectId && !UUID_RE.test(subjectId)) {
        return { error: { message: 'Invalid subject selected.' } };
      }
      if (password.length < 8) {
        return { error: { message: 'Temporary password must be at least 8 characters.' } };
      }

      const service = await serviceClient();
      if (!service) {
        return { error: { message: 'Server provisioning key is not configured.' } };
      }

      let assignSemesterId: string | null = null;
      if (role === 'faculty' && sectionId && subjectId) {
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
              message: 'No current semester is active yet. Set a current semester first or leave initial class blank.',
            },
          };
        }

        const { data: existingLoad } = await service
          .from('section_subjects')
          .select('id')
          .eq('semester_id', assignSemesterId)
          .eq('section_id', sectionId)
          .eq('subject_id', subjectId)
          .maybeSingle();
        if (existingLoad) {
          return {
            error: {
              message: 'That section and subject already have an assigned instructor for the current semester.',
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

      if (role === 'faculty' && assignSemesterId && sectionId && subjectId) {
        const { error: loadErr } = await service.from('section_subjects').insert({
          semester_id: assignSemesterId,
          section_id: sectionId,
          subject_id: subjectId,
          faculty_id: created.user.id,
        });
        if (loadErr) return { error: loadErr };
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
  const fullName = str(fd, 'full_name');
  const role = str(fd, 'role');
  const programId = str(fd, 'program_id') || null;
  const password = String(fd.get('password') ?? '');

  return run(
    supabase,
    'update_user_account',
    { id, full_name: fullName, role, program_id: programId, password_reset: password.length > 0 },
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
      if (programId && !UUID_RE.test(programId)) {
        return { error: { message: 'Invalid program selected.' } };
      }
      if (password.length > 0 && password.length < 8) {
        return { error: { message: 'New password must be at least 8 characters.' } };
      }

      const service = await serviceClient();
      if (!service) {
        return { error: { message: 'Server provisioning key is not configured.' } };
      }

      const { error: profileErr } = await service
        .from('profiles')
        .update({ full_name: fullName, role, program_id: programId })
        .eq('id', id);
      if (profileErr) return { error: profileErr };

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
