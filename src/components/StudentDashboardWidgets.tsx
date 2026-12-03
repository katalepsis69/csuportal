'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconArrowRight,
  IconBell,
  IconClipboardText,
  IconSealCheck,
} from '@/components/icons';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { joinClassByCode } from '@/lib/actions/evaluation';
import {
  ensureNotificationWorker,
  readNotificationPrefs,
  showDeviceNotification,
  writeNotificationPrefs,
  type NotificationPrefs,
} from '@/lib/notifications';

const emptySubscribe = () => () => {};
const RECEIPT_ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CONFIRM_CODE_RE = /\b[0-9a-f]{12,64}\b/i;

function extractReceiptKey(raw: string): string | null {
  const trimmed = raw.trim();
  const uuidMatch = trimmed.match(RECEIPT_ID_RE);
  if (uuidMatch) return uuidMatch[0];
  const verifyPathMatch = trimmed.match(/\/verify\/([0-9a-f]{12,64})/i);
  if (verifyPathMatch) return verifyPathMatch[1];
  const codeMatch = trimmed.match(CONFIRM_CODE_RE);
  return codeMatch ? codeMatch[0] : null;
}

function useHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

export function DeviceRemindersCard() {
  const hydrated = useHydrated();
  const [overridePrefs, setOverridePrefs] = useState<NotificationPrefs | null>(null);
  const [overridePerm, setOverridePerm] = useState<NotificationPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const supported = hydrated && typeof window !== 'undefined' && 'Notification' in window;
  const permission: NotificationPermission = !supported
    ? 'default'
    : (overridePerm ?? Notification.permission);
  const prefs: NotificationPrefs = !hydrated
    ? { enabled: false, windowOpen: true, deadlineSoon: true }
    : (overridePrefs ?? readNotificationPrefs());

  const isActive = supported && permission === 'granted' && prefs.enabled;
  const isBlocked = supported && permission === 'denied';

  async function enableReminders() {
    if (!supported || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await ensureNotificationWorker();
      const result = await Notification.requestPermission();
      setOverridePerm(result);

      if (result === 'granted') {
        const next: NotificationPrefs = {
          enabled: true,
          windowOpen: true,
          deadlineSoon: true,
        };
        writeNotificationPrefs(next);
        setOverridePrefs(next);
        await showDeviceNotification(
          'Evaluation reminders turned on',
          'You will be notified here when faculty evaluations open or close soon.',
          { tag: 'cetc-enabled', url: '/student' },
        );
        setFeedback('Reminders are now turned on for this device.');
      } else {
        setFeedback('Permission was not allowed. You can change this anytime in your browser settings.');
      }
    } catch {
      setFeedback('Could not turn on reminders right now. Try again in Settings.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              isActive
                ? 'bg-tint-sage text-positive border-tint-sage-border'
                : 'bg-tint-maroon text-primary border-tint-maroon-border'
            }`}
          >
            <IconBell className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Evaluation reminders</h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              {!hydrated
                ? 'Checking reminder status for this device.'
                : !supported
                  ? 'This browser does not support alerts, so check back here for open dates.'
                  : isActive
                    ? 'On for this device when you visit during an open evaluation period.'
                    : isBlocked
                      ? 'Alerts are blocked for this site in your phone or browser settings.'
                      : 'Get a friendly alert when evaluations open or only a few days remain.'}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            isActive
              ? 'border-tint-sage-border bg-tint-sage text-positive'
              : isBlocked
                ? 'border-tint-gold-border bg-tint-gold text-gold-text'
                : 'border-border bg-muted text-zinc-600'
          }`}
        >
          {isActive ? 'On' : isBlocked ? 'Blocked' : 'Off'}
        </span>
      </div>

      {feedback && (
        <p className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-foreground">
          {feedback}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {supported && !isActive && !isBlocked && (
          <button
            type="button"
            onClick={enableReminders}
            disabled={busy}
            className="btn min-h-11 px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <ButtonContent busy={busy} busyLabel="Turning on…">Turn on reminders</ButtonContent>
          </button>
        )}
        <Link href="/settings" className="btn-outline min-h-11 px-4 py-2 text-xs">
          {isActive ? 'Manage reminder settings' : 'Notification settings'}
        </Link>
      </div>
    </div>
  );
}

export function ReceiptLookupCard({ latestReceiptId }: { latestReceiptId: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const key = extractReceiptKey(value);
    if (!key) {
      setError('Enter the confirmation code, receipt number, or verification link.');
      return;
    }
    setError(null);
    router.push(`/verify/${key}`);
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-sage-border bg-tint-sage text-positive">
          <IconSealCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Check a confirmation receipt</h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Paste a receipt number to verify that an evaluation was recorded without showing your answers.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
        <div>
          <label htmlFor="receipt-lookup" className="label">
            Receipt number
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="receipt-lookup"
              type="text"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Confirmation code, receipt ID, or link"
              aria-describedby={error ? 'receipt-lookup-error' : undefined}
              className="input min-h-11 flex-1"
            />
            <button type="submit" className="btn min-h-11 px-4 py-2 text-xs shrink-0">
              Check receipt
            </button>
          </div>
          {error && (
            <p id="receipt-lookup-error" className="mt-1.5 text-xs text-destructive font-medium">
              {error}
            </p>
          )}
        </div>
      </form>

      <div className="pt-1 border-t border-border/70 flex items-center justify-between gap-2 text-xs">
        {latestReceiptId ? (
          <>
            <span className="text-zinc-600">Latest evaluation receipt ready</span>
            <Link
              href={`/verify/${latestReceiptId}`}
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline"
            >
              Open latest receipt
              <IconArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        ) : (
          <span className="text-zinc-600">
            Receipt links also appear under My Evaluations once you submit a form.
          </span>
        )}
      </div>
    </div>
  );
}

export function JoinClassByCodeCard() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const res = await joinClassByCode(code);
      if (!res.ok) {
        setError(res.error ?? 'Could not join class.');
      } else {
        setCode('');
        setStatus(
          res.alreadyEnrolled
            ? `Already enrolled in ${res.classLabel}.`
            : `Added ${res.classLabel} to your evaluations.`,
        );
        router.refresh();
      }
    } catch {
      setError('Unable to reach the server right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-gold-border bg-tint-gold text-gold-text">
          <IconClipboardText className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Join a class with a code</h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Missing a subject or enrolled in another set? Enter the class join code from your instructor.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
        <div>
          <label htmlFor="class-join-code" className="label">
            Class join code
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="class-join-code"
              type="text"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError(null);
                if (status) setStatus(null);
              }}
              placeholder="e.g. A1B2C3D4"
              aria-describedby={error ? 'class-join-code-error' : undefined}
              className="input min-h-11 flex-1 uppercase font-mono tracking-wider"
              maxLength={24}
            />
            <button type="submit" disabled={busy} className="btn min-h-11 px-4 py-2 text-xs shrink-0 inline-flex items-center justify-center gap-1.5">
              <ButtonContent busy={busy} busyLabel="Joining…">Join class</ButtonContent>
            </button>
          </div>
          {error && (
            <p id="class-join-code-error" role="alert" className="mt-1.5 text-xs text-destructive font-medium">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="mt-1.5 text-xs text-positive font-medium">
              {status}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}

export function SubmittedBanner({
  hash,
  receiptId,
}: {
  hash: string | null;
  receiptId: string | null;
}) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false);
      const url = new URL(window.location.href);
      url.searchParams.delete('submitted');
      url.searchParams.delete('h');
      url.searchParams.delete('r');
      window.history.replaceState(null, '', url.pathname + url.search);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      className="rounded-2xl border border-positive/30 bg-positive/10 p-4 text-sm text-positive flex items-start gap-3"
    >
      <IconSealCheck className="h-5 w-5 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="font-bold text-foreground">Evaluation submitted</div>
        <p className="text-xs text-muted-foreground mt-0.5">
          Your ratings are recorded and your comment is stored without any link to your account.
        </p>
        {hash && (
          <div className="mt-2 rounded-lg bg-card border border-positive/20 px-3 py-1.5 text-[11px] text-foreground break-all">
            <span className="text-muted-foreground mr-1.5">Confirmation code:</span>
            {hash}
          </div>
        )}
        {receiptId && (
          <Link
            href={`/verify/${receiptId}`}
            className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
          >
            View confirmation receipt
          </Link>
        )}
      </div>
    </div>
  );
}
