'use client';

import { useActionState } from 'react';
import type { ReactNode } from 'react';
import { adminDelete, type AdminActionResult } from '@/lib/actions/admin';

type AdminAction = (state: AdminActionResult, fd: FormData) => Promise<AdminActionResult>;

/**
 * Client wrapper for admin server actions: renders the action's error inline
 * so a failed mutation is never a silent no-op.
 */
export function AdminForm({
  action,
  children,
  className,
}: {
  action: AdminAction;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {} as AdminActionResult);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-full">
          {state.error}
        </p>
      )}
      {pending && <p className="text-xs text-muted-foreground sm:col-span-full">Working…</p>}
    </form>
  );
}

/** Delete control for the admin allowlisted tables, with inline errors. */
export function AdminDeleteButton({ table, id }: { table: string; id: string }) {
  const [state, formAction, pending] = useActionState(adminDelete, {} as AdminActionResult);
  return (
    <form action={formAction} className="inline-flex items-center gap-1.5">
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="btn-danger" disabled={pending}>
        Delete
      </button>
      {state?.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}
