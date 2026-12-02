'use client';

import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconBell,
  IconCheckCircle,
  IconEye,
  IconEyeSlash,
  IconLock,
  IconUser,
  IconWarningCircle,
} from '@/components/icons';
import { updateDisplayName } from '@/lib/actions/auth';
import {
  DEFAULT_PREFS,
  ensureNotificationWorker,
  readNotificationPrefs,
  showDeviceNotification,
  writeNotificationPrefs,
  type NotificationPrefs,
} from '@/lib/notifications';
import type { Role } from '@/lib/auth';

type SettingsProfile = {
  fullName: string;
  email: string;
  role: Role;
  studentNo: string | null;
  programLabel: string | null;
  yearLevel: number | null;
};

const ROLE_LABELS: Record<Role, string> = {
  student: 'Student',
  faculty: 'Faculty',
  dean: 'Dean',
  admin: 'Dean',
};

const ROLE_BADGE_TONE: Record<Role, string> = {
  student: 'bg-tint-maroon text-primary border-tint-maroon-border',
  faculty: 'bg-tint-slate text-slate-text border-tint-slate-border',
  dean: 'bg-tint-gold text-gold-text border-tint-gold-border',
  admin: 'bg-tint-gold text-gold-text border-tint-gold-border',
};

const subscribeEmpty = () => () => {};

export function SettingsClient({ profile }: { profile: SettingsProfile }) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeEmpty, () => true, () => false);

  // Profile form state
  const [fullName, setFullName] = useState(profile.fullName);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Notification preferences state
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [prefsOverride, setPrefsOverride] = useState<NotificationPrefs | null>(null);
  const [notifMsg, setNotifMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);

  // Password form state
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const supported = hydrated && 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = supported
    ? permissionOverride ?? Notification.permission
    : 'unsupported';
  const prefs = prefsOverride ?? (hydrated ? readNotificationPrefs() : DEFAULT_PREFS);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setNameBusy(true);
    setNameMsg(null);
    const res = await updateDisplayName(fullName);
    setNameBusy(false);
    if (!res.ok) {
      setNameMsg({ type: 'err', text: res.error ?? 'Could not update display name.' });
      return;
    }
    setNameMsg({ type: 'ok', text: 'Display name updated.' });
    router.refresh();
  }

  async function handleEnableNotifications() {
    if (!supported) {
      setNotifMsg({ type: 'err', text: 'This browser does not support Web Notifications.' });
      return;
    }
    setNotifBusy(true);
    setNotifMsg(null);
    try {
      await ensureNotificationWorker();
      const result = await Notification.requestPermission();
      setPermissionOverride(result);
      if (result === 'granted') {
        const next: NotificationPrefs = { ...prefs, enabled: true };
        setPrefsOverride(next);
        writeNotificationPrefs(next);
        await showDeviceNotification(
          'CSU CETC Portal notifications enabled',
          'This device will alert you when evaluation periods open or near closing.',
          { tag: 'cetc-enabled', url: '/settings' },
        );
        setNotifMsg({ type: 'ok', text: 'Notifications enabled for this device.' });
      } else if (result === 'denied') {
        const next: NotificationPrefs = { ...prefs, enabled: false };
        setPrefsOverride(next);
        writeNotificationPrefs(next);
        setNotifMsg({
          type: 'err',
          text: 'Notifications are blocked by your browser. Allow notifications in site settings to enable them.',
        });
      } else {
        setNotifMsg({ type: 'err', text: 'Permission prompt was dismissed.' });
      }
    } catch {
      setNotifMsg({ type: 'err', text: 'Could not request notification permission.' });
    } finally {
      setNotifBusy(false);
    }
  }

  function handleToggleEnabled() {
    if (!prefs.enabled && permission !== 'granted') {
      void handleEnableNotifications();
      return;
    }
    const next: NotificationPrefs = { ...prefs, enabled: !prefs.enabled };
    setPrefsOverride(next);
    writeNotificationPrefs(next);
    setNotifMsg({
      type: 'ok',
      text: next.enabled
        ? 'Device notifications turned on.'
        : 'Device notifications paused on this browser.',
    });
  }

  function handleToggleSubPref(key: 'windowOpen' | 'deadlineSoon') {
    const next: NotificationPrefs = { ...prefs, [key]: !prefs[key] };
    setPrefsOverride(next);
    writeNotificationPrefs(next);
  }

  async function handleTestNotification() {
    setNotifBusy(true);
    setNotifMsg(null);
    const sent = await showDeviceNotification(
      'CSU CETC Portal test alert',
      'Notifications are working on this device.',
      { tag: 'cetc-test', url: '/settings' },
    );
    setNotifBusy(false);
    setNotifMsg(
      sent
        ? { type: 'ok', text: 'Test notification sent to this device.' }
        : { type: 'err', text: 'Enable notification permission first.' },
    );
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (password.length < 8) {
      setPwMsg({ type: 'err', text: 'Choose a password with at least 8 characters.' });
      return;
    }
    if (password !== confirm) {
      setPwMsg({ type: 'err', text: 'Passwords do not match.' });
      return;
    }
    setPwBusy(true);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setPwMsg({ type: 'err', text: error.message });
      } else {
        setPassword('');
        setConfirm('');
        setPwMsg({ type: 'ok', text: 'Password updated.' });
      }
    } catch {
      setPwMsg({ type: 'err', text: 'Unable to update password right now.' });
    } finally {
      setPwBusy(false);
    }
  }

  const permissionStatus =
    permission === 'granted' && prefs.enabled
      ? { label: 'Active on this device', tone: 'bg-tint-sage text-positive border-tint-sage-border' }
      : permission === 'denied'
        ? { label: 'Blocked in browser', tone: 'bg-negative/10 text-negative border-negative/30' }
        : permission === 'unsupported'
          ? { label: 'Not supported', tone: 'bg-muted text-zinc-600 border-border' }
          : { label: 'Off on this device', tone: 'bg-tint-gold text-gold-text border-tint-gold-border' };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* 1. Profile & Institutional Details */}
      <section className="card space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-maroon-border bg-tint-maroon text-primary">
              <IconUser className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Profile &amp; Account</h2>
              <p className="text-xs text-zinc-600">Your portal identity and academic record.</p>
            </div>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
              ROLE_BADGE_TONE[profile.role]
            }`}
          >
            {ROLE_LABELS[profile.role]}
          </span>
        </div>

        <form onSubmit={handleSaveName} className="space-y-4">
          <div>
            <label className="label" htmlFor="settings-full-name">
              Display name
            </label>
            <input
              id="settings-full-name"
              type="text"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          {nameMsg && (
            <p
              role={nameMsg.type === 'err' ? 'alert' : 'status'}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                nameMsg.type === 'err'
                  ? 'border-negative/40 bg-negative/10 text-negative'
                  : 'border-tint-sage-border bg-tint-sage text-positive'
              }`}
            >
              {nameMsg.type === 'err' ? (
                <IconWarningCircle className="h-4 w-4 shrink-0" />
              ) : (
                <IconCheckCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{nameMsg.text}</span>
            </p>
          )}

          <button type="submit" className="btn" disabled={nameBusy || fullName.trim() === profile.fullName}>
            {nameBusy ? 'Saving…' : 'Save name'}
          </button>
        </form>

        <dl className="divide-y divide-border rounded-xl border border-border bg-background/60 px-4 text-xs">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-zinc-600">Email address</dt>
            <dd className="truncate font-medium text-foreground">{profile.email || 'Not on file'}</dd>
          </div>
          {profile.studentNo && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="font-medium text-zinc-600">Student ID</dt>
              <dd className="font-semibold text-foreground tabular-nums">{profile.studentNo}</dd>
            </div>
          )}
          {profile.programLabel && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="font-medium text-zinc-600">Degree program</dt>
              <dd className="text-right font-medium text-foreground">{profile.programLabel}</dd>
            </div>
          )}
          {profile.yearLevel && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="font-medium text-zinc-600">Year level</dt>
              <dd className="font-medium text-foreground tabular-nums">{profile.yearLevel}</dd>
            </div>
          )}
        </dl>
        <p className="text-[11px] text-zinc-600">
          Student ID, program, and role are managed by the college office.
        </p>
      </section>

      {/* 2. Phone & Browser Notifications */}
      <section className="card space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-gold-border bg-tint-gold text-gold-text">
              <IconBell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Device Notifications</h2>
              <p className="text-xs text-zinc-600">
                Alerts on your phone or desktop browser for open evaluation windows.
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${permissionStatus.tone}`}>
            {permissionStatus.label}
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background/60 p-3.5">
            <div>
              <p className="text-sm font-semibold text-foreground">Enable alerts on this device</p>
              <p className="text-xs text-zinc-600">
                Uses your browser notification permission and installed service worker.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.enabled && permission === 'granted'}
              onClick={handleToggleEnabled}
              disabled={notifBusy || permission === 'unsupported'}
              className={`min-h-11 shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                prefs.enabled && permission === 'granted'
                  ? 'border-tint-sage-border bg-tint-sage text-positive'
                  : 'border-border bg-card text-foreground hover:border-primary/40'
              }`}
            >
              {prefs.enabled && permission === 'granted' ? 'Enabled' : 'Turn on'}
            </button>
          </div>

          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2.5 hover:bg-muted/40">
            <span className="text-xs font-medium text-foreground">
              Notify when an evaluation window is open with pending subjects
            </span>
            <input
              type="checkbox"
              checked={prefs.windowOpen}
              onChange={() => handleToggleSubPref('windowOpen')}
              className="h-4 w-4 accent-primary"
            />
          </label>

          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2.5 hover:bg-muted/40">
            <span className="text-xs font-medium text-foreground">
              Remind when the closing deadline is within 3 days
            </span>
            <input
              type="checkbox"
              checked={prefs.deadlineSoon}
              onChange={() => handleToggleSubPref('deadlineSoon')}
              className="h-4 w-4 accent-primary"
            />
          </label>
        </div>

        {notifMsg && (
          <p
            role={notifMsg.type === 'err' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              notifMsg.type === 'err'
                ? 'border-negative/40 bg-negative/10 text-negative'
                : 'border-tint-sage-border bg-tint-sage text-positive'
            }`}
          >
            {notifMsg.type === 'err' ? (
              <IconWarningCircle className="h-4 w-4 shrink-0" />
            ) : (
              <IconCheckCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notifMsg.text}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {permission === 'granted' ? (
            <button
              type="button"
              onClick={handleTestNotification}
              disabled={notifBusy}
              className="btn-outline"
            >
              {notifBusy ? 'Sending…' : 'Send test notification'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnableNotifications}
              disabled={notifBusy || permission === 'unsupported'}
              className="btn"
            >
              {notifBusy ? 'Requesting…' : 'Allow browser notifications'}
            </button>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-zinc-600">
          On iPhone or Android, add this portal to your Home Screen or allow notifications in your
          mobile browser so alerts display on your phone when the portal checks your semester status.
        </p>
      </section>

      {/* 3. Password & Security */}
      <section className="card space-y-5 lg:col-span-2">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-slate-border bg-tint-slate text-slate-text">
            <IconLock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Password &amp; Security</h2>
            <p className="text-xs text-zinc-600">
              Update your portal password. Choose at least 8 characters.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
          <div>
            <label className="label" htmlFor="settings-new-pw">
              New password
            </label>
            <div className="relative">
              <input
                id="settings-new-pw"
                type={showPw ? 'text' : 'password'}
                className="input pr-12"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
                autoComplete="new-password"
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-0.5 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-600 hover:text-foreground"
              >
                {showPw ? <IconEyeSlash className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="settings-confirm-pw">
              Confirm password
            </label>
            <input
              id="settings-confirm-pw"
              type={showPw ? 'text' : 'password'}
              className="input"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={8}
              required
              autoComplete="new-password"
              placeholder="Re-enter password"
            />
          </div>

          {pwMsg && (
            <p
              role={pwMsg.type === 'err' ? 'alert' : 'status'}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs sm:col-span-2 ${
                pwMsg.type === 'err'
                  ? 'border-negative/40 bg-negative/10 text-negative'
                  : 'border-tint-sage-border bg-tint-sage text-positive'
              }`}
            >
              {pwMsg.type === 'err' ? (
                <IconWarningCircle className="h-4 w-4 shrink-0" />
              ) : (
                <IconCheckCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{pwMsg.text}</span>
            </p>
          )}

          <div className="sm:col-span-2">
            <button type="submit" className="btn" disabled={pwBusy}>
              {pwBusy ? 'Updating…' : 'Update password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
