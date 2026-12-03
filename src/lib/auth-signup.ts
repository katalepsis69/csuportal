import type { SupabaseClient } from '@supabase/supabase-js';

export type StudentSignupPrepInput = {
  fullName: string;
  studentNo: string;
  email: string;
  password: string;
};

export type StudentSignupPrepResult = {
  ok: boolean;
  error?: string;
  email?: string;
  resendOnly?: boolean;
};

const RATE_LIMIT_RE =
  /rate.?limit|over_email_send_rate_limit|too many (?:requests|verification emails|reset emails)|you can only request this after|before requesting another (?:verification|reset) email/i;

export function isRateLimitError(message: string): boolean {
  return RATE_LIMIT_RE.test(message);
}

export function parseCooldownSeconds(message: string, fallback = 60): number {
  const match = message.match(/(?:after|wait)\s+(\d+)\s+seconds?/i);
  if (!match) return fallback;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function formatAuthRateLimitError(
  message: string,
  context: 'signup' | 'resend' | 'recovery',
): string {
  const cooldownMatch = message.match(/after\s+(\d+)\s+seconds?/i);
  if (cooldownMatch) {
    const seconds = parseCooldownSeconds(message, 15);
    const noun = context === 'recovery' ? 'reset email' : 'verification email';
    return `Please wait ${seconds} second${seconds === 1 ? '' : 's'} before requesting another ${noun}.`;
  }
  if (!isRateLimitError(message)) return message;

  if (context === 'resend') {
    return 'Too many verification emails were sent recently. Wait a few minutes before requesting a new code, or enter the code already sent to your inbox.';
  }
  if (context === 'recovery') {
    return 'Too many reset emails were sent recently. Wait a few minutes before requesting another reset code.';
  }
  return 'Too many verification emails were sent recently. Wait a few minutes and try again.';
}

type AdminClient = SupabaseClient;

async function deleteUnconfirmedStudentRecord(
  admin: AdminClient,
  userId: string,
  hasAuthUser: boolean,
): Promise<boolean> {
  const { data: profile } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', userId)
    .maybeSingle();

  if (profile && profile.role !== 'student') {
    return false;
  }

  const [enrollsRes, evalsRes] = await Promise.all([
    admin.from('enrollments').select('id', { count: 'exact', head: true }).eq('student_id', userId),
    admin.from('evaluations').select('id', { count: 'exact', head: true }).eq('student_id', userId),
  ]);
  if ((enrollsRes.count ?? 0) > 0 || (evalsRes.count ?? 0) > 0) {
    return false;
  }

  // Profiles has no ON DELETE CASCADE from auth.users; delete dependent rows first so student_no is freed.
  await admin.from('drafts').delete().eq('student_id', userId);
  if (profile) {
    const { error: profileErr } = await admin.from('profiles').delete().eq('id', userId);
    if (profileErr) return false;
  }

  if (hasAuthUser) {
    const { error: authErr } = await admin.auth.admin.deleteUser(userId);
    if (authErr && !authErr.message.toLowerCase().includes('not found')) {
      return false;
    }
  }
  return true;
}

/**
 * Validates and prepares student registration before client signUp/resend.
 * Cleans up orphaned profiles and stale unconfirmed student registrations so
 * retries with a corrected email or Student ID do not permanently lock the ID.
 */
export async function prepareStudentSignupWithAdmin(
  admin: AdminClient,
  input: StudentSignupPrepInput,
): Promise<StudentSignupPrepResult> {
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

  const [profileRes, emailRes] = await Promise.all([
    admin.from('profiles').select('id, role').ilike('student_no', studentNo).maybeSingle(),
    admin.rpc('rpc_service_user_by_email', { p_email: email }),
  ]);

  const profileByStudent = profileRes.data as { id: string; role: string } | null;
  const authByEmailRaw = Array.isArray(emailRes.data) ? emailRes.data[0] : emailRes.data;
  const authByEmail = (authByEmailRaw ?? null) as {
    id: string;
    email_confirmed_at: string | null;
  } | null;

  if (authByEmail?.email_confirmed_at) {
    if (profileByStudent?.id === authByEmail.id) {
      return { ok: false, error: 'This Student ID is already registered. Please sign in.' };
    }
    const { data: emailProfile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', authByEmail.id)
      .maybeSingle();
    if (emailProfile && emailProfile.role !== 'student') {
      return {
        ok: false,
        error: 'This email is registered to a Faculty & Staff account and cannot be used for student signup.',
      };
    }
    return {
      ok: false,
      error: 'An account with this email already exists. Please sign in or reset your password.',
    };
  }

  if (profileByStudent) {
    const { data: existingUserRes } = await admin.auth.admin.getUserById(profileByStudent.id);
    const existingUser = existingUserRes?.user ?? null;

    if (!existingUser) {
      const cleaned = await deleteUnconfirmedStudentRecord(admin, profileByStudent.id, false);
      if (!cleaned) {
        return {
          ok: false,
          error: 'This Student ID is already registered. Contact the office if you cannot sign in.',
        };
      }
    } else if (existingUser.email_confirmed_at) {
      return { ok: false, error: 'This Student ID is already registered. Please sign in.' };
    } else if (existingUser.email?.toLowerCase() === email) {
      return { ok: true, email, resendOnly: true };
    } else {
      const cleaned = await deleteUnconfirmedStudentRecord(admin, profileByStudent.id, true);
      if (!cleaned) {
        return { ok: false, error: 'This Student ID is already registered. Please sign in.' };
      }
    }
  }

  if (authByEmail && authByEmail.id !== profileByStudent?.id) {
    const cleaned = await deleteUnconfirmedStudentRecord(admin, authByEmail.id, true);
    if (!cleaned) {
      return {
        ok: false,
        error: 'An account with this email already exists. Please sign in or contact the office.',
      };
    }
  }

  return { ok: true, email, resendOnly: false };
}
