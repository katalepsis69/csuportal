'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconCheck,
  IconCheckCircle,
  IconEye,
  IconEyeSlash,
  IconWarningCircle,
} from '@/components/icons';
import {
  completeStudentProfile,
  prepareStudentSignup,
  requestPasswordReset,
  resolveLoginEmail,
} from '@/lib/actions/auth';
import {
  formatAuthRateLimitError,
  isRateLimitError,
  parseCooldownSeconds,
} from '@/lib/auth-signup';

export type PortalType = 'student' | 'staff';
type FormMode = 'login' | 'signup' | 'forgot';
type ProgramOption = { code: string; name: string };

const DEFAULT_PROGRAM_OPTIONS: ProgramOption[] = [
  { code: 'BSCE', name: 'Bachelor of Science in Civil Engineering' },
  { code: 'BSIT', name: 'Bachelor of Science in Information Technology' },
  { code: 'BSCS', name: 'Bachelor of Science in Computer Science' },
  { code: 'BSIS', name: 'Bachelor of Science in Information Systems' },
  { code: 'BSIndT-CT', name: 'Bachelor of Science in Industrial Technology — Major in Civil Technology' },
  { code: 'BSIndT-ET', name: 'Bachelor of Science in Industrial Technology — Major in Electrical Technology' },
];

/**
 * Authentication card handling sign-in, two-step student registration, and
 * password recovery for both portals. Remounted via key={portal} on switch.
 */
export function AuthCard({
  portal,
  initialError = null,
}: {
  portal: PortalType;
  initialError?: string | null;
}) {
  const router = useRouter();

  const [mode, setMode] = useState<FormMode>('login');
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);

  // Student form state
  const [name, setName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [programs, setPrograms] = useState<ProgramOption[]>(DEFAULT_PROGRAM_OPTIONS);
  const [programCode, setProgramCode] = useState('BSIT');
  const [yearLevel, setYearLevel] = useState('1');

  // Staff form state
  const [staffEmail, setStaffEmail] = useState('');

  // Shared & OTP form state
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(initialError);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (portal !== 'student') return;
    let alive = true;
    import('@/lib/supabase/client')
      .then(({ createClient }) => createClient().rpc('rpc_public_programs'))
      .then(({ data }) => {
        if (!alive || !Array.isArray(data) || data.length === 0) return;
        const rows = data as ProgramOption[];
        setPrograms(rows);
        setProgramCode((cur) => (rows.some((p) => p.code === cur) ? cur : rows[0].code));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [portal]);

  // Signup expects 7 digits (2-digit year + 5 digits, e.g. 2312345).
  // Login & forgot also accept email or legacy YYYY-XXXX demo IDs without auto-inserting dashes.
  function handleStudentIdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    if (mode === 'signup') {
      setStudentId(val.replace(/\D/g, '').slice(0, 7));
      return;
    }
    if (val.includes('@')) {
      setStudentId(val);
      return;
    }
    setStudentId(val.replace(/[^0-9-]/g, '').slice(0, 9));
  }

  function markTouched(field: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
  }

  function switchMode(next: FormMode) {
    setMode(next);
    setSignupStep(1);
    setForgotStep(1);
    setOtpCode('');
    setVerifiedEmail('');
    setPassword('');
    setError(null);
    setSuccess(null);
    setTouched({});
  }

  const isStudentIdValid =
    mode === 'login' || mode === 'forgot'
      ? studentId.trim().includes('@') ||
        /^\d{7}$/.test(studentId.trim()) ||
        /^\d{4}-\d{4}$/.test(studentId.trim())
      : /^\d{7}$/.test(studentId.trim());

  const isStudentEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail.trim());
  const isStaffEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(staffEmail.trim());
  const isPasswordValid =
    mode === 'signup' || (mode === 'forgot' && forgotStep === 2)
      ? password.length >= 8
      : password.length > 0;
  const isOtpValid = /^\d{6}$/.test(otpCode.trim());
  const isNameValid = name.trim().length > 0;

  async function handleResendCode() {
    if (!verifiedEmail || resendBusy || busy || resendCooldown > 0) return;
    setResendBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();

      if (mode === 'signup') {
        const { error: resendErr } = await supabase.auth.resend({
          type: 'signup',
          email: verifiedEmail,
        });
        if (resendErr) {
          if (isRateLimitError(resendErr.message)) {
            setResendCooldown(parseCooldownSeconds(resendErr.message, 60));
          }
          setError(formatAuthRateLimitError(resendErr.message, 'resend'));
          return;
        }
      } else if (mode === 'forgot') {
        const resetRes = await requestPasswordReset(verifiedEmail);
        if (!resetRes.ok) {
          if (resetRes.error && isRateLimitError(resetRes.error)) {
            setResendCooldown(parseCooldownSeconds(resetRes.error, 60));
          }
          setError(resetRes.error ?? 'Unable to resend reset code.');
          return;
        }
      }
      setResendCooldown(15);
      setSuccess(`A new 6-digit code was sent to ${verifiedEmail}.`);
    } catch {
      setError('Unable to resend code right now. Try again shortly.');
    } finally {
      setResendBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (portal === 'student' && mode === 'signup' && signupStep === 1) {
      setTouched((prev) => ({ ...prev, name: true, studentId: true, studentEmail: true }));
      if (!isNameValid) {
        setError('Enter your full name as it appears on your record.');
        return;
      }
      if (!isStudentIdValid) {
        setError('Enter your 7-digit Student ID (2-digit year + 5 digits, e.g. 2312345).');
        return;
      }
      if (!isStudentEmailValid) {
        setError('Enter a valid email address.');
        return;
      }
      setSignupStep(2);
      return;
    }

    setTouched({
      name: true,
      studentId: true,
      studentEmail: true,
      staffEmail: true,
      password: true,
      otpCode: true,
    });
    setBusy(true);

    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();

      if (portal === 'student' && mode === 'signup') {
        if (signupStep === 2) {
          if (!isPasswordValid) {
            setError('Choose a password with at least 8 characters.');
            setBusy(false);
            return;
          }

          const prep = await prepareStudentSignup({
            fullName: name,
            studentNo: studentId,
            email: studentEmail.trim(),
            password,
          });
          if (!prep.ok || !prep.email) {
            setError(prep.error ?? 'Unable to start verification. Check your details and try again.');
            setBusy(false);
            return;
          }

          if (prep.resendOnly) {
            const { error: resendErr } = await supabase.auth.resend({
              type: 'signup',
              email: prep.email,
            });
            if (resendErr) {
              if (isRateLimitError(resendErr.message)) {
                const wait = parseCooldownSeconds(resendErr.message, 60);
                setVerifiedEmail(prep.email);
                setOtpCode('');
                setTouched({});
                setResendCooldown(wait);
                setSignupStep(3);
                setSuccess(
                  `A verification code was already sent to ${prep.email}. Enter the 6-digit code from your inbox, or wait ${wait} seconds to request a new one.`,
                );
                setBusy(false);
                return;
              }
              setError(formatAuthRateLimitError(resendErr.message, 'resend'));
              setBusy(false);
              return;
            }
          } else {
            const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
              email: prep.email,
              password,
              options: {
                data: {
                  role: 'student',
                  full_name: name.trim(),
                  student_no: studentId.trim(),
                  year_level: parseInt(yearLevel, 10),
                },
              },
            });

            if (signUpErr) {
              if (isRateLimitError(signUpErr.message)) {
                setResendCooldown(parseCooldownSeconds(signUpErr.message, 60));
              }
              setError(formatAuthRateLimitError(signUpErr.message, 'signup'));
              setBusy(false);
              return;
            }
            if (!signUpData.user || signUpData.user.identities?.length === 0) {
              setError('An account with this email already exists. Please sign in or reset your password.');
              setBusy(false);
              return;
            }
          }

          setVerifiedEmail(prep.email);
          setOtpCode('');
          setTouched({});
          setResendCooldown(15);
          setSignupStep(3);
          setSuccess(`We sent a 6-digit verification code to ${prep.email}.`);
          setBusy(false);
          return;
        }

        if (signupStep === 3) {
          if (!isOtpValid) {
            setError('Enter the 6-digit verification code from your email.');
            setBusy(false);
            return;
          }

          const { error: verifyErr } = await supabase.auth.verifyOtp({
            email: verifiedEmail,
            token: otpCode.trim(),
            type: 'signup',
          });
          if (verifyErr) {
            setError('Invalid or expired verification code. Check your email or resend a new code.');
            setBusy(false);
            return;
          }

          const profileRes = await completeStudentProfile({
            programCode,
            yearLevel: parseInt(yearLevel, 10),
          });
          if (!profileRes.ok) {
            setError(profileRes.error ?? 'Account verified, but profile details failed to save.');
            setBusy(false);
            return;
          }

          router.push('/');
          router.refresh();
          return;
        }
      }

      if (mode === 'forgot') {
        if (forgotStep === 1) {
          const identifier = portal === 'student' ? studentId.trim() : staffEmail.trim();
          if (!identifier) {
            setError(
              portal === 'student'
                ? 'Enter your Student ID or email.'
                : 'Enter your email address.',
            );
            setBusy(false);
            return;
          }

          const resetRes = await requestPasswordReset(identifier);
          if (!resetRes.ok || !resetRes.email) {
            if (resetRes.error && isRateLimitError(resetRes.error)) {
              setResendCooldown(parseCooldownSeconds(resetRes.error, 60));
            }
            setError(resetRes.error ?? 'Unable to send reset code.');
            setBusy(false);
            return;
          }

          setVerifiedEmail(resetRes.email);
          setOtpCode('');
          setPassword('');
          setTouched({});
          setResendCooldown(15);
          setForgotStep(2);
          setSuccess(`We sent a 6-digit reset code to ${resetRes.email}.`);
          setBusy(false);
          return;
        }

        if (!isOtpValid) {
          setError('Enter the 6-digit reset code from your email.');
          setBusy(false);
          return;
        }
        if (!isPasswordValid) {
          setError('Choose a new password with at least 8 characters.');
          setBusy(false);
          return;
        }

        const { error: verifyErr } = await supabase.auth.verifyOtp({
          email: verifiedEmail,
          token: otpCode.trim(),
          type: 'recovery',
        });
        if (verifyErr) {
          setError('Invalid or expired reset code. Check your email or request a new code.');
          setBusy(false);
          return;
        }

        const { error: updateErr } = await supabase.auth.updateUser({ password });
        if (updateErr) {
          setError(updateErr.message);
          setBusy(false);
          return;
        }

        router.push('/');
        router.refresh();
        return;
      }

      if (portal === 'student') {
        if (!studentId.trim()) {
          setError('Enter your Student ID.');
          setBusy(false);
          return;
        }
        if (!password) {
          setError('Enter your password.');
          setBusy(false);
          return;
        }

        const resolvedEmail = await resolveLoginEmail(studentId);
        if (!resolvedEmail) {
          setError('No account matches that Student ID. Create an account first or contact the office.');
          setBusy(false);
          return;
        }
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password,
        });

        if (signInErr) {
          setError(
            signInErr.message === 'Invalid login credentials'
              ? 'Invalid Student ID or password.'
              : signInErr.message.includes('Email not confirmed')
              ? 'Your email is not verified yet. Open Create account with this Student ID to enter your code.'
              : signInErr.message,
          );
          setBusy(false);
          return;
        }
      } else {
        if (!staffEmail.trim()) {
          setError('Enter your email address.');
          setBusy(false);
          return;
        }
        if (!password) {
          setError('Enter your password.');
          setBusy(false);
          return;
        }

        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: staffEmail.trim(),
          password,
        });

        if (signInErr) {
          setError(
            signInErr.message === 'Invalid login credentials'
              ? 'Invalid email or password.'
              : signInErr.message,
          );
          setBusy(false);
          return;
        }
      }

      router.push('/');
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete sign-in. Try again.');
      setBusy(false);
    }
  }

  const heading =
    portal === 'student'
      ? mode === 'signup'
        ? 'Create student account'
        : mode === 'forgot'
        ? 'Reset student password'
        : 'Student sign in'
      : mode === 'forgot'
      ? 'Reset staff password'
      : 'Faculty & staff sign in';

  const subtitle =
    portal === 'student'
      ? mode === 'signup'
        ? signupStep === 1
          ? 'Step 1 of 3 · Enter your student details.'
          : signupStep === 2
          ? 'Step 2 of 3 · Choose your program and password.'
          : 'Step 3 of 3 · Enter the 6-digit code sent to your email.'
        : mode === 'forgot'
        ? forgotStep === 1
          ? 'Enter your Student ID or email to receive a 6-digit reset code.'
          : 'Enter the 6-digit code from your email and choose a new password.'
        : 'Sign in with your Student ID to evaluate your instructors.'
      : mode === 'forgot'
      ? forgotStep === 1
        ? 'Enter your email to receive a 6-digit reset code.'
        : 'Enter the 6-digit code from your email and choose a new password.'
      : 'Sign in with your email for staff access.';

  return (
    <div className="card w-full min-w-0 space-y-5 p-5 sm:p-6">
      {/* Heading */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            {heading}
          </h1>
          {((portal === 'student' && mode === 'signup') || mode === 'forgot') && (
            <span className="rounded-md border border-tint-maroon-border bg-tint-maroon px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {mode === 'signup' ? `${signupStep}/3` : `${forgotStep}/2`}
            </span>
          )}
        </div>
        <p className="text-sm text-zinc-600 leading-snug">{subtitle}</p>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-negative/40 bg-negative/10 px-3.5 py-2.5 text-sm text-negative"
        >
          <IconWarningCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-positive/40 bg-positive/10 px-3.5 py-2.5 text-sm text-positive"
        >
          <IconCheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ================= STUDENT FIELDS ================= */}
        {portal === 'student' && (mode === 'login' || (mode === 'forgot' && forgotStep === 1)) && (
          <div>
            <label className="label" htmlFor="studentIdInput">
              {mode === 'forgot' ? 'Student ID or Email' : 'Student ID'}{' '}
              <span className="text-negative" aria-hidden="true">*</span>
            </label>
            <input
              id="studentIdInput"
              type="text"
              className={`input tabular-nums ${
                touched.studentId && !isStudentIdValid
                  ? 'border-negative focus:border-negative focus:ring-negative/25'
                  : ''
              }`}
              placeholder={mode === 'forgot' ? 'e.g. 2312345 or name@gmail.com' : 'e.g. 2312345'}
              value={studentId}
              onChange={handleStudentIdChange}
              onBlur={() => markTouched('studentId')}
              aria-invalid={touched.studentId && !isStudentIdValid}
              aria-describedby={
                touched.studentId && !isStudentIdValid ? 'student-id-error' : undefined
              }
              required
              autoComplete="username"
            />
            {touched.studentId && !isStudentIdValid && (
              <p id="student-id-error" className="mt-1.5 text-xs text-negative">
                {mode === 'forgot'
                  ? 'Enter your 7-digit Student ID (e.g. 2312345) or email address.'
                  : 'Enter your 7-digit Student ID (e.g. 2312345).'}
              </p>
            )}
          </div>
        )}

        {portal === 'student' && mode === 'signup' && signupStep === 1 && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="studentName">
                  Full Name <span className="text-negative" aria-hidden="true">*</span>
                </label>
                <input
                  id="studentName"
                  type="text"
                  className={`input ${
                    touched.name && !isNameValid
                      ? 'border-negative focus:border-negative focus:ring-negative/25'
                      : ''
                  }`}
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => markTouched('name')}
                  aria-invalid={touched.name && !isNameValid}
                  aria-describedby={touched.name && !isNameValid ? 'student-name-error' : undefined}
                  required
                  autoComplete="name"
                />
                {touched.name && !isNameValid && (
                  <p id="student-name-error" className="mt-1 text-xs text-negative">
                    Enter your full name.
                  </p>
                )}
              </div>

              <div>
                <label className="label" htmlFor="studentIdInput">
                  Student ID <span className="text-negative" aria-hidden="true">*</span>
                </label>
                <input
                  id="studentIdInput"
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  className={`input tabular-nums ${
                    touched.studentId && !isStudentIdValid
                      ? 'border-negative focus:border-negative focus:ring-negative/25'
                      : ''
                  }`}
                  placeholder="e.g. 2312345"
                  value={studentId}
                  onChange={handleStudentIdChange}
                  onBlur={() => markTouched('studentId')}
                  aria-invalid={touched.studentId && !isStudentIdValid}
                  aria-describedby={
                    touched.studentId && !isStudentIdValid ? 'student-id-error' : undefined
                  }
                  required
                  autoComplete="username"
                />
                {touched.studentId && !isStudentIdValid && (
                  <p id="student-id-error" className="mt-1 text-xs text-negative">
                    7 digits: 2-digit year + 5 digits (e.g. 2312345).
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="label" htmlFor="studentEmailInput">
                Email Address <span className="text-negative" aria-hidden="true">*</span>
              </label>
              <input
                id="studentEmailInput"
                type="email"
                className={`input ${
                  touched.studentEmail && !isStudentEmailValid
                    ? 'border-negative focus:border-negative focus:ring-negative/25'
                    : ''
                }`}
                placeholder="student@gmail.com"
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                onBlur={() => markTouched('studentEmail')}
                aria-invalid={touched.studentEmail && !isStudentEmailValid}
                aria-describedby={
                  touched.studentEmail && !isStudentEmailValid ? 'student-email-error' : undefined
                }
                required
                autoComplete="email"
              />
              {touched.studentEmail && !isStudentEmailValid && (
                <p id="student-email-error" className="mt-1 text-xs text-negative">
                  Enter a valid email address.
                </p>
              )}
            </div>
          </>
        )}

        {portal === 'student' && mode === 'signup' && signupStep === 2 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="programCode">
                Degree Program <span className="text-negative" aria-hidden="true">*</span>
              </label>
              <select
                id="programCode"
                className="input cursor-pointer"
                value={programCode}
                onChange={(e) => setProgramCode(e.target.value)}
              >
                {programs.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label" htmlFor="yearLevel">
                Year Level <span className="text-negative" aria-hidden="true">*</span>
              </label>
              <select
                id="yearLevel"
                className="input cursor-pointer"
                value={yearLevel}
                onChange={(e) => setYearLevel(e.target.value)}
              >
                <option value="1">1st Year</option>
                <option value="2">2nd Year</option>
                <option value="3">3rd Year</option>
                <option value="4">4th Year</option>
              </select>
            </div>
          </div>
        )}

        {/* ================= STAFF FIELDS ================= */}
        {portal === 'staff' && (mode === 'login' || (mode === 'forgot' && forgotStep === 1)) && (
          <div>
            <label className="label" htmlFor="staffEmailInput">
              Email Address <span className="text-negative" aria-hidden="true">*</span>
            </label>
            <input
              id="staffEmailInput"
              type="email"
              className={`input ${
                touched.staffEmail && !isStaffEmailValid
                  ? 'border-negative focus:border-negative focus:ring-negative/25'
                  : ''
              }`}
              placeholder="name@gmail.com"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              onBlur={() => markTouched('staffEmail')}
              aria-invalid={touched.staffEmail && !isStaffEmailValid}
              aria-describedby={
                touched.staffEmail && !isStaffEmailValid ? 'staff-email-error' : undefined
              }
              required
              autoComplete="username email"
            />
            {touched.staffEmail && !isStaffEmailValid && (
              <p id="staff-email-error" className="mt-1.5 text-xs text-negative">
                Enter a valid email address.
              </p>
            )}
          </div>
        )}

        {/* ================= OTP CODE FIELD (SIGNUP STEP 3 / FORGOT STEP 2) ================= */}
        {((portal === 'student' && mode === 'signup' && signupStep === 3) ||
          (mode === 'forgot' && forgotStep === 2)) && (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="label !mb-0" htmlFor="otpCodeInput">
                6-Digit Verification Code <span className="text-negative" aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                onClick={handleResendCode}
                disabled={resendBusy || busy || resendCooldown > 0}
                className="rounded-md px-1.5 py-0.5 text-xs font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60"
              >
                {resendBusy
                  ? 'Sending…'
                  : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : 'Resend code'}
              </button>
            </div>
            <input
              id="otpCodeInput"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className={`input font-mono text-center text-base tracking-[0.25em] tabular-nums ${
                touched.otpCode && !isOtpValid
                  ? 'border-negative focus:border-negative focus:ring-negative/25'
                  : ''
              }`}
              placeholder="000000"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onBlur={() => markTouched('otpCode')}
              aria-invalid={touched.otpCode && !isOtpValid}
              aria-describedby={touched.otpCode && !isOtpValid ? 'otp-code-error' : undefined}
              required
            />
            {touched.otpCode && !isOtpValid && (
              <p id="otp-code-error" className="mt-1.5 text-xs text-negative [overflow-wrap:anywhere]">
                Enter the 6-digit code sent to {verifiedEmail || 'your email'}.
              </p>
            )}
          </div>
        )}

        {/* ================= PASSWORD FIELD ================= */}
        {(mode === 'login' ||
          (portal === 'student' && mode === 'signup' && signupStep === 2) ||
          (mode === 'forgot' && forgotStep === 2)) && (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="label !mb-0" htmlFor="passwordInput">
                {mode === 'forgot' ? 'New Password' : 'Password'}{' '}
                <span className="text-negative" aria-hidden="true">*</span>
              </label>
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="rounded-md px-1.5 py-0.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  Forgot password?
                </button>
              ) : (
                <span
                  id="password-hint"
                  className={`inline-flex items-center gap-1 text-xs ${
                    password.length >= 8
                      ? 'font-medium text-positive'
                      : touched.password
                      ? 'text-negative'
                      : 'text-zinc-600'
                  }`}
                >
                  <IconCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>8+ characters</span>
                </span>
              )}
            </div>

            <div className="relative">
              <input
                id="passwordInput"
                type={showPassword ? 'text' : 'password'}
                className={`input pr-12 ${
                  touched.password && !isPasswordValid
                    ? 'border-negative focus:border-negative focus:ring-negative/25'
                    : ''
                }`}
                placeholder={
                  mode === 'signup' || mode === 'forgot'
                    ? 'At least 8 characters'
                    : 'Enter password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => markTouched('password')}
                aria-invalid={touched.password && !isPasswordValid}
                aria-describedby={
                  mode === 'signup' || mode === 'forgot'
                    ? 'password-hint'
                    : touched.password && !isPasswordValid
                    ? 'password-error'
                    : undefined
                }
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-0.5 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:text-foreground"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <IconEyeSlash className="h-4 w-4" />
                ) : (
                  <IconEye className="h-4 w-4" />
                )}
              </button>
            </div>

            {touched.password && !isPasswordValid && mode === 'login' && (
              <p id="password-error" className="mt-1.5 text-xs text-negative">
                Enter your password.
              </p>
            )}
          </div>
        )}

        {/* ================= PRIMARY ACTIONS ================= */}
        {(portal === 'student' && mode === 'signup' && signupStep > 1) ||
        (mode === 'forgot' && forgotStep === 2) ? (
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                if (mode === 'signup') {
                  setSignupStep(signupStep === 3 ? 2 : 1);
                } else {
                  setForgotStep(1);
                }
                setError(null);
                setSuccess(null);
              }}
              className="btn-outline shrink-0"
              disabled={busy}
            >
              <IconArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button type="submit" className="btn flex-1" disabled={busy}>
              {mode === 'signup'
                ? signupStep === 2
                  ? busy
                    ? 'Sending code…'
                    : 'Send verification code'
                  : busy
                  ? 'Verifying…'
                  : 'Verify & create account'
                : busy
                ? 'Resetting password…'
                : 'Verify & reset password'}
            </button>
          </div>
        ) : (
          <div className="pt-1">
            <button type="submit" className="btn w-full" disabled={busy}>
              {busy
                ? mode === 'forgot'
                  ? 'Sending code…'
                  : 'Signing in…'
                : mode === 'signup'
                ? 'Continue'
                : mode === 'forgot'
                ? 'Send reset code'
                : portal === 'student'
                ? 'Sign in to Student Portal'
                : 'Sign in to Staff Portal'}
            </button>
          </div>
        )}

        {/* ================= SINGLE FOOTER LINE (MATCHED ACROSS MODES) ================= */}
        <div className="border-t border-border pt-3 text-center text-xs text-zinc-600">
          {mode === 'forgot' ? (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold text-primary underline-offset-4 hover:underline"
            >
              <IconArrowLeft className="h-3.5 w-3.5" />
              <span>Back to sign in</span>
            </button>
          ) : portal === 'student' ? (
            mode === 'login' ? (
              <p>
                New student?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="rounded-md px-1 py-0.5 font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Create an account
                </button>
              </p>
            ) : (
              <p>
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="rounded-md px-1 py-0.5 font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Sign in
                </button>
              </p>
            )
          ) : (
            <p className="py-0.5 text-zinc-600">
              Staff accounts are provisioned by the college dean.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
