'use client';

import type { ReactNode } from 'react';

/** Auto-submits report filters on change so conditional controls (e.g. Faculty) appear immediately. */
export function ReportsFilterShell({ children }: { children: ReactNode }) {
  return (
    <form
      method="get"
      onChange={(e) => e.currentTarget.requestSubmit()}
      className="card flex flex-wrap items-end gap-3"
    >
      {children}
    </form>
  );
}
