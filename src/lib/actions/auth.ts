'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatAuthRateLimitError, prepareStudentSignupWithAdmin } from '@/lib/auth-signup';
import { isOwnedAvatarUrl } from '@/lib/avatar';
import { formatNameLive } from '@/lib/format-name';
import { enrollStudentInSectionClasses } from '@/lib/program-assignments';

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

async function getServiceAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const { createClient: createAdmin } = await import('@supabase/supabase-js');
  return createAdmin(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Resolves a login identifier (email or student_no) to the auth.users email.
 * Returns null when no account matches — the caller must not guess an address.
 */
export async function resolveLoginEmail(identifier: string): Promise<string | null> {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) return trimmed.toLowerCase();

  const admin = await getServiceAdmin();
  if (admin) {
    const { data: profile } = await admin
      .from('profiles')
      .select('id')
      .ilike('student_no', trimmed)
      .maybeSingle();

    if (profile) {
      const { data: userRes } = await admin.auth.admin.getUserById(profile.id);
      if (userRes?.user?.email) {
        return userRes.user.email;
      }
    }
  }

  return null;
}

/**
 * Validates student registration fields before client signUp sends the OTP email.
 * Cleans up stale unconfirmed registrations for the same Student ID.
 */
export async function prepareStudentSignup(input: {
  fullName: string;
  studentNo: string;
  email: string;
  password: string;
}): Promise<{ ok: boolean; error?: string; email?: string; resendOnly?: boolean }> {
  if (!/^\d{7}$/.test(input.studentNo.trim())) {
    return {
      ok: false,
      error: 'Enter your 7-digit Student ID (2-digit year + 5 digits, e.g. 2312345).',
    };
  }

  const admin = await getServiceAdmin();
  if (!admin) {
    return { ok: false, error: 'Authentication service not configured.' };
  }

  return prepareStudentSignupWithAdmin(admin, input);
}

/** Saves program_id, year_level, and section_id onto the newly verified student profile and auto-enrolls them. */
export async function completeStudentProfile(input: {
  programCode?: string;
  yearLevel?: number;
  sectionName?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Session not ready. Please sign in.' };

  const admin = await getServiceAdmin();
  if (!admin) return { ok: false, error: 'Authentication service not configured.' };

  let programId: string | null = null;
  if (input.programCode) {
    const { data: prog } = await admin
      .from('programs')
      .select('id')
      .eq('code', input.programCode)
      .maybeSingle();
    programId = prog?.id ?? null;
  }

  const validYear =
    input.yearLevel && input.yearLevel >= 1 && input.yearLevel <= 5 ? input.yearLevel : null;

  let sectionId: string | null = null;
  if (programId && validYear) {
    const { data: secRows } = await admin
      .from('sections')
      .select('id, name')
      .eq('program_id', programId)
      .eq('year_level', validYear)
      .order('name');
    const wanted = input.sectionName?.trim();
    const matched =
      (wanted ? secRows?.find((s) => s.name === wanted) : undefined) ??
      secRows?.find((s) => s.name === 'A') ??
      secRows?.[0];
    sectionId = matched?.id ?? null;
  }

  const updates: { program_id?: string | null; year_level?: number; section_id?: string | null } = {};
  if (programId) updates.program_id = programId;
  if (validYear) updates.year_level = validYear;
  if (sectionId) updates.section_id = sectionId;

  if (Object.keys(updates).length > 0) {
    const { error } = await admin.from('profiles').update(updates).eq('id', user.id);
    if (error) return { ok: false, error: error.message };
  }

  if (sectionId) {
    const { error: enrollErr } = await enrollStudentInSectionClasses(admin, {
      studentId: user.id,
      sectionId,
    });
    if (enrollErr) return { ok: false, error: enrollErr.message };
  }

  return { ok: true };
}

/**
 * Sends a 6-digit recovery code email for a given student ID or email.
 */
export async function requestPasswordReset(
  identifier: string,
  portal?: 'student' | 'staff',
): Promise<{ ok: boolean; error?: string; email?: string }> {
  const email = await resolveLoginEmail(identifier);
  if (!email) return { ok: false, error: 'No account matches that student ID or email.' };

  if (portal) {
    const admin = await getServiceAdmin();
    if (admin) {
      const { data: userLookup } = await admin.rpc('rpc_service_user_by_email', {
        p_email: email.toLowerCase(),
      });
      const hit = (Array.isArray(userLookup) ? userLookup[0] : userLookup) as { id?: string } | null;
      if (hit?.id) {
        const { data: prof } = await admin
          .from('profiles')
          .select('role')
          .eq('id', hit.id)
          .maybeSingle();
        if (portal === 'student' && prof && prof.role !== 'student') {
          return {
            ok: false,
            error: 'This is a Faculty & Staff account. Switch to the Faculty & Staff tab to reset it.',
          };
        }
        if (portal === 'staff' && prof?.role === 'student') {
          return {
            ok: false,
            error: 'This is a Student account. Switch to the Student tab to reset it.',
          };
        }
      }
    }
  }

  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin = siteUrl || (host ? `${proto}://${host}` : '');
  const redirectTo = origin ? `${origin}/auth/callback?next=/update-password` : undefined;

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    email,
    redirectTo ? { redirectTo } : undefined,
  );
  if (error) {
    return { ok: false, error: formatAuthRateLimitError(error.message, 'recovery') };
  }
  return { ok: true, email };
}

/** Updates the signed-in user's own display name (only column granted under RLS 0009). */
export async function updateDisplayName(fullName: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = formatNameLive(fullName, true);
  if (!trimmed) return { ok: false, error: 'Enter your full name.' };
  if (trimmed.length > 120) return { ok: false, error: 'Name must be 120 characters or fewer.' };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Your session has expired. Sign in again.' };

  const { error } = await supabase
    .from('profiles')
    .update({ full_name: trimmed })
    .eq('id', user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Updates or clears the signed-in user's own avatar_url (owner-scoped Storage URL only). */
export async function updateAvatarUrl(
  avatarUrl: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Your session has expired. Sign in again.' };

  if (avatarUrl !== null) {
    const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    if (!isOwnedAvatarUrl(avatarUrl, user.id, baseUrl)) {
      return { ok: false, error: 'Invalid profile photo location.' };
    }
  }

  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: avatarUrl })
    .eq('id', user.id);

  if (error) return { ok: false, error: error.message };

  if (avatarUrl === null) {
    const { data: files } = await supabase.storage.from('avatars').list(user.id);
    if (files?.length) {
      await supabase.storage
        .from('avatars')
        .remove(files.map((f) => `${user.id}/${f.name}`));
    }
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}


