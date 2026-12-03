'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ButtonContent } from '@/components/LoadingSkeletons';

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      setHasSession(Boolean(data.user));
      setChecking(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const { error: updateErr } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateErr) {
      setError(updateErr.message);
      return;
    }
    setDone(true);
    setTimeout(() => {
      router.push('/');
      router.refresh();
    }, 800);
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background p-6">
      <div className="card w-full max-w-md space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            CSU CETC Portal
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-foreground">
            Set a new password
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose a password of at least 8 characters for your portal account.
          </p>
        </div>

        {checking ? (
          <p className="text-xs text-muted-foreground">Verifying recovery session…</p>
        ) : !hasSession ? (
          <div className="space-y-4">
            <p className="rounded-lg border border-negative/40 bg-negative/10 px-3.5 py-2.5 text-xs text-negative">
              Your recovery link is invalid or has expired. Request a new password reset from the login page.
            </p>
            <Link href="/login" className="btn inline-flex w-full">
              Back to login
            </Link>
          </div>
        ) : done ? (
          <p className="rounded-lg border border-positive/40 bg-positive/10 px-3.5 py-2.5 text-xs text-positive">
            Password updated. Redirecting to your portal…
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p role="alert" className="rounded-lg border border-negative/40 bg-negative/10 px-3.5 py-2.5 text-xs text-negative">
                {error}
              </p>
            )}
            <div>
              <label className="label" htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="label" htmlFor="confirm-password">Confirm password</label>
              <input
                id="confirm-password"
                type="password"
                className="input"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            <button type="submit" className="btn w-full inline-flex items-center justify-center gap-1.5" disabled={busy}>
              <ButtonContent busy={busy} busyLabel="Updating…">Update password</ButtonContent>
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
