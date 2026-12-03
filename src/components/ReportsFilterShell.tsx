'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Auto-submits report filters via client soft-navigation (`scroll: false`) so
 * switching report types or semesters updates in place without a full reload jump.
 */
export function ReportsFilterShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  function navigateFromForm(form: HTMLFormElement) {
    const fd = new FormData(form);
    const params = new URLSearchParams();
    for (const [k, v] of fd.entries()) {
      const val = String(v).trim();
      if (val) params.set(k, val);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <form
      method="get"
      onChange={(e) => navigateFromForm(e.currentTarget)}
      onSubmit={(e) => {
        e.preventDefault();
        navigateFromForm(e.currentTarget);
      }}
      className="card flex flex-wrap items-end gap-3"
    >
      {children}
    </form>
  );
}
