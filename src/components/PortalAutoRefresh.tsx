'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const FOCUS_COOLDOWN_MS = 5_000;
const POLL_INTERVAL_MS = 15_000;

function isBusyInForm(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('[role="dialog"], [role="listbox"], [aria-expanded="true"], [data-staging-form="true"], tbody form')) {
    return true;
  }
  const tag = document.activeElement?.tagName ?? '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function shouldSkipPath(pathname: string): boolean {
  return pathname.startsWith('/student/eval') || pathname.startsWith('/settings');
}

/**
 * Keeps open portal dashboards current without a manual browser reload:
 * refreshes on tab focus/visibility and every 15s while visible, skipping
 * active form inputs, open drawers, and in-progress evaluation forms.
 */
export function PortalAutoRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const lastRefreshAt = useRef(0);

  useEffect(() => {
    if (shouldSkipPath(pathname)) return;

    const triggerRefresh = (forceCooldownMs: number) => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (isBusyInForm()) return;

      const now = Date.now();
      if (now - lastRefreshAt.current < forceCooldownMs) return;
      lastRefreshAt.current = now;
      router.refresh();
    };

    const onFocusOrVisible = () => triggerRefresh(FOCUS_COOLDOWN_MS);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const timer = window.setInterval(() => {
      triggerRefresh(POLL_INTERVAL_MS - 1_000);
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(timer);
    };
  }, [pathname, router]);

  return null;
}
