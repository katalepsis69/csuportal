/**
 * Shared helpers for the API-level test suite (node --test scripts/tests/).
 * Tests run against the LIVE Supabase project using real role JWTs; anything
 * created is cleaned up in afterEach/finally.
 */
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

for (const line of existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n') : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON / SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

export const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export async function signIn(email, password = 'eval1234') {
  const res = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`sign-in failed for ${email}: HTTP ${res.status}`);
  const body = await res.json();
  return { token: body.access_token, id: body.user.id, email };
}

/** REST helper bound to a user's JWT. */
export function rest(token) {
  return async (path, opts = {}) => {
    const res = await fetch(`${URL}/rest/v1${path}`, {
      ...opts,
      headers: {
        apikey: ANON,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(opts.headers ?? {}),
      },
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, body };
  };
}

/** Creates a throwaway auth user with the requested role (profile via trigger). */
export async function createTestUser(role = 'student', fullName = `API Test ${role}`) {
  const email = `apitest-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@cetc.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'eval1234',
    email_confirm: true,
    user_metadata: { role, full_name: fullName },
  });
  if (error) throw new Error(`createUser(${role}): ${error.message}`);
  const id = data.user?.id ?? data.id;
  if (role !== 'student') {
    const { error: upErr } = await admin.from('profiles').update({ role, full_name: fullName }).eq('id', id);
    if (upErr) throw new Error(`promoteUser(${role}): ${upErr.message}`);
  }
  return { email, id, password: 'eval1234', role };
}

/** Creates a throwaway auth student (profile via trigger). Returns creds. */
export async function createTestStudent() {
  return createTestUser('student', 'API Test Student');
}

/** Full cleanup for a throwaway user (order matters: FKs). */
export async function cleanupTestUser(id) {
  await admin.from('evaluations').delete().eq('student_id', id);
  await admin.from('drafts').delete().eq('student_id', id);
  await admin.from('enrollments').delete().eq('student_id', id);
  await admin.from('section_subjects').delete().eq('faculty_id', id);
  await admin.from('profiles').delete().eq('id', id);
  await admin.auth.admin.deleteUser(id);
}

/** Full cleanup for a throwaway student (order matters: FKs). */
export async function cleanupTestStudent(id) {
  return cleanupTestUser(id);
}

/** Any section_subject whose semester is open right now (derived state). */
export async function pickOpenClass() {
  const { data, error } = await admin
    .from('section_subjects')
    .select('id, semesters!inner(id, is_current, is_open, manual_override, opens_at, closes_at)')
    .eq('semesters.is_current', true)
    .limit(200);
  if (error) throw new Error(`pickOpenClass: ${error.message}`);

  // mirrors public.sem_is_open(): override, then window, then the legacy flag
  const isOpen = (s) => {
    if (s.manual_override) return s.manual_override === 'open';
    if (!s.opens_at || !s.closes_at) return s.is_open;
    const now = Date.now();
    return now >= Date.parse(s.opens_at) && now <= Date.parse(s.closes_at);
  };

  const open = (data ?? []).filter((r) => isOpen(r.semesters));
  if (!open.length) throw new Error('no open class found — seed first');
  return open[0].id;
}

/**
 * Creates a fully throwaway class via the service role: its own semester
 * (NOT current, so it never touches live dashboards) plus section, subject and
 * a faculty owner. Options shape the derived open state:
 *   opensInDays / closesInDays — window offsets from now (defaults -1 / +1)
 *   override                   — manual_override 'open' | 'closed' | null
 * The suite no longer depends on the live project's current semester.
 */
export async function createOpenClass(opts = {}) {
  const { opensInDays = -1, closesInDays = 1, override = null, facultyId: givenFacultyId = null } = opts;
  const ts = Date.now().toString(36);
  const step = async (label, fn) => {
    const { data, error } = await fn;
    if (error) throw new Error(`createOpenClass ${label}: ${error.message}`);
    return data;
  };

  // faculty owner: use caller-supplied id, else reuse an existing faculty profile, else create a bare profile row
  let facultyId = givenFacultyId;
  let profileCreated = false;
  if (!facultyId) {
    const { data: fac } = await admin.from('profiles').select('id').eq('role', 'faculty').limit(1).maybeSingle();
    facultyId = fac?.id ?? null;
  }
  if (!facultyId) {
    facultyId = randomUUID();
    await step('faculty profile', admin.from('profiles').insert({ id: facultyId, role: 'faculty', full_name: 'Loadtest Faculty' }));
    profileCreated = true;
  }

  const program = await step('program', admin.from('programs').insert({ code: `LT${ts}`, name: 'Loadtest Program' }).select('id').single());
  const section = await step('section', admin.from('sections').insert({ program_id: program.id, year_level: 1, name: `LT ${ts}` }).select('id').single());
  const subject = await step('subject', admin.from('subjects').insert({ code: `LT-${ts}`, name: 'Loadtest Subject' }).select('id').single());
  const semester = await step('semester', admin.from('semesters').insert({
    academic_year: `LT-${ts}`, term: 'midyear', is_current: false, is_open: false,
    manual_override: override,
    opens_at: new Date(Date.now() + opensInDays * 86_400_000).toISOString(),
    closes_at: new Date(Date.now() + closesInDays * 86_400_000).toISOString(),
  }).select('id').single());
  const ss = await step('section_subject', admin.from('section_subjects').insert({
    semester_id: semester.id, section_id: section.id, subject_id: subject.id, faculty_id: facultyId,
  }).select('id').single());

  return { classId: ss.id, semesterId: semester.id, sectionId: section.id, subjectId: subject.id, programId: program.id, facultyId, profileCreated };
}

/** Deletes a createOpenClass() bundle. Run AFTER cleanupTestStudent (FK order). */
export async function cleanupOpenClass(h) {
  const must = async (label, res) => {
    if (res.error) throw new Error(`cleanupOpenClass ${label}: ${res.error.message}`);
  };
  await must('class_join_codes', await admin.from('class_join_codes').delete().eq('section_subject_id', h.classId));
  await must('drafts', await admin.from('drafts').delete().eq('section_subject_id', h.classId));
  await must('enrollments', await admin.from('enrollments').delete().eq('section_subject_id', h.classId));
  await must('evaluations', await admin.from('evaluations').delete().eq('section_subject_id', h.classId));
  await must('section_subjects', await admin.from('section_subjects').delete().eq('id', h.classId));
  await must('sections', await admin.from('sections').delete().eq('id', h.sectionId));
  await must('subjects', await admin.from('subjects').delete().eq('id', h.subjectId));
  await must('semesters', await admin.from('semesters').delete().eq('id', h.semesterId));
  await must('programs', await admin.from('programs').delete().eq('id', h.programId));
  if (h.profileCreated) await must('profiles', await admin.from('profiles').delete().eq('id', h.facultyId));
}
