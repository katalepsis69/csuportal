'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';

export type AdminActionResult = { error?: string };

type FormDataLike = FormData;

function str(fd: FormDataLike, key: string): string {
  return String(fd.get(key) ?? '').trim();
}

async function adminClient() {
  await requireRole('admin'); // RLS also enforces this — belt and suspenders
  return createClient();
}

function refresh() {
  revalidatePath('/admin');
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
  return message ? { error: message } : {};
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
