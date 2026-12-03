'use client';

import { useActionState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { SpinnerIcon } from '@/components/LoadingSkeletons';
import { adminDelete, type AdminActionResult } from '@/lib/actions/admin';

type AdminAction = (state: AdminActionResult, fd: FormData) => Promise<AdminActionResult>;

/**
 * Client wrapper for admin server actions: renders the action's error inline
 * and clears + confirms add forms on success so nothing fails or succeeds silently.
 */
export function AdminForm({
  action,
  children,
  className,
  showSuccess = true,
}: {
  action: AdminAction;
  children: ReactNode;
  className?: string;
  showSuccess?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {} as AdminActionResult);

  useEffect(() => {
    if (state?.ok && showSuccess) {
      formRef.current?.reset();
    }
  }, [state, showSuccess]);

  return (
    <form ref={formRef} action={formAction} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-full">
          {state.error}
        </p>
      )}
      {state?.ok && showSuccess && !pending && (
        <p role="status" className="text-xs font-medium text-positive sm:col-span-full">
          {state.message ?? 'Saved.'}
        </p>
      )}
      {pending && (
        <p role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground sm:col-span-full">
          <SpinnerIcon className="h-3.5 w-3.5 text-primary" />
          <span>Saving…</span>
        </p>
      )}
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
      <button type="submit" className="btn-danger min-h-11 inline-flex items-center gap-1.5" disabled={pending}>
        {pending && <SpinnerIcon className="h-3 w-3" />}
        <span>{pending ? 'Removing…' : 'Delete'}</span>
      </button>
      {state?.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}
