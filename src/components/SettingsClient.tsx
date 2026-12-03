'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconBell,
  IconCheck,
  IconCheckCircle,
  IconEye,
  IconEyeSlash,
  IconLock,
  IconUser,
  IconWarningCircle,
} from '@/components/icons';
import { UserAvatar } from '@/components/UserAvatar';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { updateAvatarUrl, updateDisplayName } from '@/lib/actions/auth';
import { formatYearLevel, resizeAvatarToBlob } from '@/lib/avatar';
import { formatNameLive } from '@/lib/format-name';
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
  id: string;
  fullName: string;
  email: string;
  role: Role;
  studentNo: string | null;
  avatarUrl: string | null;
  programLabel: string | null;
  yearLevel: number | null;
  sectionLabel: string | null;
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

function StatusAlert({ msg }: { msg: { type: 'ok' | 'err'; text: string } | null }) {
  if (!msg) return null;
  return (
    <p
      role={msg.type === 'err' ? 'alert' : 'status'}
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
        msg.type === 'err'
          ? 'border-negative/40 bg-negative/10 text-negative'
          : 'border-tint-sage-border bg-tint-sage text-positive'
      }`}
    >
      {msg.type === 'err' ? (
        <IconWarningCircle className="h-4 w-4 shrink-0" />
      ) : (
        <IconCheckCircle className="h-4 w-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{msg.text}</span>
    </p>
  );
}

export function SettingsClient({ profile }: { profile: SettingsProfile }) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeEmpty, () => true, () => false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Avatar & profile form state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [avatarBusy, setAvatarBusy] = useState<'upload' | 'remove' | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [fullName, setFullName] = useState(profile.fullName);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Notification preferences state
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [prefsOverride, setPrefsOverride] = useState<NotificationPrefs | null>(null);
  const [notifMsg, setNotifMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);

  // Password & session security state
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [signOutOthersBusy, setSignOutOthersBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const supported = hydrated && 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = supported
    ? permissionOverride ?? Notification.permission
    : 'unsupported';
  const prefs = prefsOverride ?? (hydrated ? readNotificationPrefs() : DEFAULT_PREFS);

  const yearLabel = formatYearLevel(profile.yearLevel);
  const trimmedName = fullName.trim();
  const nameDirty = trimmedName.length > 0 && trimmedName !== profile.fullName;
  const passwordsMatch = confirm.length > 0 && password === confirm;
  const passwordMismatch = confirm.length > 0 && password !== confirm;

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || avatarBusy) return;

    setAvatarBusy('upload');
    setAvatarMsg(null);
    try {
      const { blob, contentType, ext } = await resizeAvatarToBlob(file);
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();

      const fileName = `avatar-${Date.now()}.${ext}`;
      const path = `${profile.id}/${fileName}`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(path, blob, { contentType, cacheControl: '3600', upsert: true });

      if (uploadErr) {
        setAvatarMsg({ type: 'err', text: uploadErr.message || 'Could not upload photo.' });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(path);

      const res = await updateAvatarUrl(publicUrl);
      if (!res.ok) {
        setAvatarMsg({ type: 'err', text: res.error ?? 'Could not save profile photo.' });
        return;
      }

      // Remove older avatar files in the user's folder so storage stays tidy.
      const { data: existingFiles } = await supabase.storage.from('avatars').list(profile.id);
      const stale = (existingFiles ?? [])
        .map((f) => f.name)
        .filter((name) => name !== fileName)
        .map((name) => `${profile.id}/${name}`);
      if (stale.length > 0) {
        await supabase.storage.from('avatars').remove(stale);
      }

      setAvatarUrl(publicUrl);
      setAvatarMsg({ type: 'ok', text: 'Profile photo updated.' });
      router.refresh();
    } catch (err: unknown) {
      setAvatarMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update profile photo.',
      });
    } finally {
      setAvatarBusy(null);
    }
  }

  async function handleRemoveAvatar() {
    if (!avatarUrl || avatarBusy) return;
    setAvatarBusy('remove');
    setAvatarMsg(null);
    try {
      const res = await updateAvatarUrl(null);
      if (!res.ok) {
        setAvatarMsg({ type: 'err', text: res.error ?? 'Could not remove profile photo.' });
        return;
      }
      setAvatarUrl(null);
      setAvatarMsg({ type: 'ok', text: 'Profile photo removed.' });
      router.refresh();
    } catch {
      setAvatarMsg({ type: 'err', text: 'Could not remove profile photo.' });
    } finally {
      setAvatarBusy(null);
    }
  }

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    if (!nameDirty) return;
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

  async function handleSignOutOtherDevices() {
    if (signOutOthersBusy) return;
    setSignOutOthersBusy(true);
    setPwMsg(null);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) {
        setPwMsg({ type: 'err', text: error.message });
      } else {
        setPwMsg({ type: 'ok', text: 'Signed out of all other browsers and devices.' });
      }
    } catch {
      setPwMsg({ type: 'err', text: 'Unable to sign out other sessions right now.' });
    } finally {
      setSignOutOthersBusy(false);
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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* 1. Profile & Institutional Details */}
      <section className="card min-w-0 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-maroon-border bg-tint-maroon text-primary">
              <IconUser className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Profile &amp; Account</h2>
              <p className="text-xs text-zinc-600">Your portal photo, name, and record.</p>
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

        {/* Profile photo uploader */}
        <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <UserAvatar
              name={trimmedName || profile.fullName}
              avatarUrl={avatarUrl}
              size={64}
              className="h-16 w-16 rounded-xl border border-tint-maroon-border bg-tint-maroon text-lg font-bold text-primary"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-semibold text-foreground">Profile photo</p>
              <p className="text-xs text-zinc-600">
                JPG, PNG, or WebP. Automatically cropped square for your portal sidebar.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleAvatarSelect}
                  aria-label="Choose profile photo file"
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={Boolean(avatarBusy)}
                  className="btn-outline min-h-11 px-3.5 py-2 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <ButtonContent busy={avatarBusy === 'upload'} busyLabel="Uploading…">
                    {avatarUrl ? 'Change photo' : 'Upload photo'}
                  </ButtonContent>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={Boolean(avatarBusy)}
                    className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent px-3 py-2 text-xs font-medium text-negative hover:bg-negative/10 disabled:opacity-50"
                  >
                    <ButtonContent busy={avatarBusy === 'remove'} busyLabel="Removing…">
                      Remove
                    </ButtonContent>
                  </button>
                )}
              </div>
            </div>
          </div>
          <StatusAlert msg={avatarMsg} />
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
              onChange={(e) => setFullName(formatNameLive(e.target.value))}
              onBlur={() => setFullName((prev) => formatNameLive(prev, true))}
              maxLength={120}
              required
            />
          </div>

          <StatusAlert msg={nameMsg} />

          <button type="submit" className="btn inline-flex items-center justify-center gap-1.5" disabled={nameBusy || !nameDirty}>
            <ButtonContent busy={nameBusy} busyLabel="Saving…">Save name</ButtonContent>
          </button>
        </form>

        <dl className="divide-y divide-border rounded-xl border border-border bg-background/60 px-4 text-xs">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="shrink-0 font-medium text-zinc-600">Email address</dt>
            <dd className="min-w-0 truncate font-medium text-foreground">{profile.email || 'Not on file'}</dd>
          </div>
          {profile.studentNo && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="shrink-0 font-medium text-zinc-600">Student ID</dt>
              <dd className="font-semibold text-foreground tabular-nums">{profile.studentNo}</dd>
            </div>
          )}
          {profile.programLabel && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="shrink-0 font-medium text-zinc-600">Degree program</dt>
              <dd className="min-w-0 text-right font-medium text-foreground">{profile.programLabel}</dd>
            </div>
          )}
          {yearLabel && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="shrink-0 font-medium text-zinc-600">Year level</dt>
              <dd className="font-medium text-foreground">{yearLabel}</dd>
            </div>
          )}
          {profile.sectionLabel && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="shrink-0 font-medium text-zinc-600">Set</dt>
              <dd className="font-medium text-foreground">{profile.sectionLabel}</dd>
            </div>
          )}
        </dl>
        <p className="text-[11px] text-zinc-600">
          Student ID, program, set, and role are managed by the college office.
        </p>
      </section>

      {/* 2. Phone & Browser Notifications */}
      <section className="card min-w-0 space-y-5">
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
            <div className="min-w-0">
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
              disabled={notifBusy || permission === 'unsupported' || permission === 'denied'}
              className={`min-h-11 shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                prefs.enabled && permission === 'granted'
                  ? 'border-tint-sage-border bg-tint-sage text-positive'
                  : 'border-border bg-card text-foreground hover:border-primary/40'
              }`}
            >
              {prefs.enabled && permission === 'granted' ? 'Enabled' : 'Turn on'}
            </button>
          </div>

          <label
            className={`flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2.5 ${
              permission === 'unsupported' || permission === 'denied'
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer hover:bg-muted/40'
            }`}
          >
            <span className="min-w-0 text-xs font-medium text-foreground">
              Notify when an evaluation window is open with pending subjects
            </span>
            <input
              type="checkbox"
              checked={prefs.windowOpen}
              disabled={permission === 'unsupported' || permission === 'denied'}
              onChange={() => handleToggleSubPref('windowOpen')}
              className="h-4 w-4 shrink-0 accent-primary"
            />
          </label>

          <label
            className={`flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2.5 ${
              permission === 'unsupported' || permission === 'denied'
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer hover:bg-muted/40'
            }`}
          >
            <span className="min-w-0 text-xs font-medium text-foreground">
              Remind when the closing deadline is within 3 days
            </span>
            <input
              type="checkbox"
              checked={prefs.deadlineSoon}
              disabled={permission === 'unsupported' || permission === 'denied'}
              onChange={() => handleToggleSubPref('deadlineSoon')}
              className="h-4 w-4 shrink-0 accent-primary"
            />
          </label>
        </div>

        <StatusAlert msg={notifMsg} />

        {permission === 'granted' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTestNotification}
              disabled={notifBusy}
              className="btn-outline inline-flex items-center justify-center gap-1.5"
            >
              <ButtonContent busy={notifBusy} busyLabel="Sending…">Send test notification</ButtonContent>
            </button>
          </div>
        ) : permission === 'denied' ? (
          <p className="rounded-lg border border-border bg-background/60 px-3 py-2 text-xs text-zinc-600">
            Browser notifications are blocked for this site. Open your browser site settings and allow notifications to turn them on.
          </p>
        ) : permission === 'unsupported' ? (
          <p className="rounded-lg border border-border bg-background/60 px-3 py-2 text-xs text-zinc-600">
            Notifications are unavailable in this in-app browser. Open the portal in Chrome or Safari to enable alerts.
          </p>
        ) : null}

        <p className="text-[11px] leading-relaxed text-zinc-600">
          On iPhone or Android, add this portal to your Home Screen or allow notifications in your
          mobile browser so alerts display on your phone when the portal checks your semester status.
        </p>
      </section>

      {/* 3. Password & Security */}
      <section className="card min-w-0 space-y-5 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-slate-border bg-tint-slate text-slate-text">
              <IconLock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Password &amp; Security</h2>
              <p className="text-xs text-zinc-600">
                Update your portal password or end sessions on other browsers.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-xs ${
              password.length >= 8 ? 'font-medium text-positive' : 'text-zinc-600'
            }`}
          >
            <IconCheck className="h-3.5 w-3.5 shrink-0" />
            <span>8+ characters</span>
          </span>
        </div>

        <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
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
                aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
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
              className={`input ${
                passwordMismatch ? 'border-negative focus:border-negative focus:ring-negative/25' : ''
              }`}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={8}
              required
              aria-invalid={passwordMismatch}
              aria-describedby={confirm.length > 0 ? 'settings-pw-match' : undefined}
              autoComplete="new-password"
              placeholder="Re-enter password"
            />
            {confirm.length > 0 && (
              <p
                id="settings-pw-match"
                className={`mt-1.5 text-xs ${passwordsMatch ? 'text-positive' : 'text-negative'}`}
              >
                {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <StatusAlert msg={pwMsg} />
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" className="btn inline-flex items-center justify-center gap-1.5" disabled={pwBusy}>
              <ButtonContent busy={pwBusy} busyLabel="Updating…">Update password</ButtonContent>
            </button>
            <button
              type="button"
              onClick={handleSignOutOtherDevices}
              disabled={signOutOthersBusy}
              className="btn-outline inline-flex items-center justify-center gap-1.5"
            >
              <ButtonContent busy={signOutOthersBusy} busyLabel="Signing out…">Sign out other devices</ButtonContent>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
