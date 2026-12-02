'use client';

import { useEffect } from 'react';
import {
  markNotifiedToday,
  readNotificationPrefs,
  showDeviceNotification,
  wasNotifiedToday,
} from '@/lib/notifications';

export function NotificationWatcher({
  semesterId,
  semesterLabel,
  isOpen,
  pendingCount,
  closesAt,
}: {
  semesterId: string | null;
  semesterLabel: string | null;
  isOpen: boolean;
  pendingCount: number;
  closesAt: string | null;
}) {
  useEffect(() => {
    if (!semesterId || !isOpen || pendingCount <= 0) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const prefs = readNotificationPrefs();
    if (!prefs.enabled) return;

    const daysRemaining = closesAt
      ? Math.ceil((new Date(closesAt).getTime() - Date.now()) / 86_400_000)
      : null;
    const isUrgent =
      daysRemaining != null && !Number.isNaN(daysRemaining) && daysRemaining >= 0 && daysRemaining <= 3;

    if (isUrgent && prefs.deadlineSoon && !wasNotifiedToday(`deadline_${semesterId}`)) {
      markNotifiedToday(`deadline_${semesterId}`);
      const when =
        daysRemaining === 0
          ? 'closes today'
          : `closes in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;
      void showDeviceNotification(
        `Evaluation ${when}`,
        `${pendingCount} pending evaluation${pendingCount === 1 ? '' : 's'} left for ${semesterLabel ?? 'this semester'}.`,
        { tag: `cetc-deadline-${semesterId}`, url: '/student?view=pending' },
      );
      return;
    }

    if (prefs.windowOpen && !wasNotifiedToday(`open_${semesterId}`)) {
      markNotifiedToday(`open_${semesterId}`);
      void showDeviceNotification(
        'Faculty evaluations are open',
        `You have ${pendingCount} pending evaluation${pendingCount === 1 ? '' : 's'} for ${semesterLabel ?? 'this semester'}.`,
        { tag: `cetc-open-${semesterId}`, url: '/student?view=pending' },
      );
    }
  }, [semesterId, semesterLabel, isOpen, pendingCount, closesAt]);

  return null;
}
