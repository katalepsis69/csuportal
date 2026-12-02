'use client';

export type NotificationPrefs = {
  enabled: boolean;
  windowOpen: boolean;
  deadlineSoon: boolean;
};

const PREFS_KEY = 'cetc_notification_prefs';
const SENT_PREFIX = 'cetc_notification_sent_';

export const DEFAULT_PREFS: NotificationPrefs = {
  enabled: false,
  windowOpen: true,
  deadlineSoon: true,
};

export function readNotificationPrefs(): NotificationPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: Boolean(parsed.enabled),
      windowOpen: parsed.windowOpen !== false,
      deadlineSoon: parsed.deadlineSoon !== false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writeNotificationPrefs(prefs: NotificationPrefs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export async function ensureNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return await navigator.serviceWorker.ready.catch(() => reg);
  } catch {
    return null;
  }
}

export async function showDeviceNotification(
  title: string,
  body: string,
  opts: { tag?: string; url?: string } = {},
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const payload: NotificationOptions = {
    body,
    icon: '/csu-cetc-logo-96.png',
    badge: '/csu-cetc-logo-96.png',
    tag: opts.tag ?? 'cetc-portal',
    data: { url: opts.url ?? '/student' },
  };

  // Mobile browsers (Android Chrome / iOS home-screen web apps) require ServiceWorker.showNotification.
  const reg = await ensureNotificationWorker();
  if (reg && 'showNotification' in reg) {
    await reg.showNotification(title, payload);
    return true;
  }

  try {
    new Notification(title, payload);
    return true;
  } catch {
    return false;
  }
}

export function wasNotifiedToday(key: string): boolean {
  if (typeof window === 'undefined') return true;
  const today = new Date().toISOString().slice(0, 10);
  return window.localStorage.getItem(`${SENT_PREFIX}${key}`) === today;
}

export function markNotifiedToday(key: string) {
  if (typeof window === 'undefined') return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    window.localStorage.setItem(`${SENT_PREFIX}${key}`, today);
  } catch {
    // Ignore storage quota errors
  }
}
