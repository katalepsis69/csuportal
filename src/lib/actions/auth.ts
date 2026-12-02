'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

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
  if (trimmed.includes('@')) return trimmed;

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
  const fullName = input.fullName.trim();
  const studentNo = input.studentNo.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!fullName) return { ok: false, error: 'Please enter your name.' };
  if (!/^\d{7}$/.test(studentNo)) {
    return {
      ok: false,
      error: 'Enter your 7-digit Student ID (2-digit year + 5 digits, e.g. 2312345).',
    };
  }
  if (!email) {
    return { ok: false, error: 'An email address is required for verification and password resets.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }

  const admin = await getServiceAdmin();
  if (!admin) {
    return { ok: false, error: 'Authentication service not configured.' };
  }

  const { data: existing } = await admin
    .from('profiles')
    .select('id')
    .ilike('student_no', studentNo)
    .maybeSingle();

  if (existing) {
    const { data: existingUser } = await admin.auth.admin.getUserById(existing.id);
    const confirmed = Boolean(existingUser?.user?.email_confirmed_at);
    const sameEmail = existingUser?.user?.email?.toLowerCase() === email;

    if (confirmed) {
      return { ok: false, error: 'This Student ID is already registered. Please sign in.' };
    }
    if (sameEmail) {
      return { ok: true, email, resendOnly: true };
    }
    // User restarted signup with a corrected email before verifying OTP; remove stale unconfirmed record.
    await admin.auth.admin.deleteUser(existing.id);
  }

  return { ok: true, email, resendOnly: false };
}

/** Saves program_id and year_level onto the newly verified student profile. */
export async function completeStudentProfile(input: {
  programCode?: string;
  yearLevel?: number;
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

  const updates: { program_id?: string | null; year_level?: number } = {};
  if (programId) updates.program_id = programId;
  if (input.yearLevel && input.yearLevel >= 1 && input.yearLevel <= 5) {
    updates.year_level = input.yearLevel;
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await admin.from('profiles').update(updates).eq('id', user.id);
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * Sends a 6-digit recovery code email for a given student ID or email.
 */
export async function requestPasswordReset(
  identifier: string,
): Promise<{ ok: boolean; error?: string; email?: string }> {
  const email = await resolveLoginEmail(identifier);
  if (!email) return { ok: false, error: 'No account matches that student ID or email.' };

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
    return { ok: false, error: error.message };
  }
  return { ok: true, email };
}

/** Updates the signed-in user's own display name (only column granted under RLS 0009). */
export async function updateDisplayName(fullName: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = fullName.trim();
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


