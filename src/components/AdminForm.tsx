'use client';

import { createContext, useActionState, useContext, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { adminDelete, type AdminActionResult } from '@/lib/actions/admin';

type AdminAction = (state: AdminActionResult, fd: FormData) => Promise<AdminActionResult>;
const AdminFormPendingContext = createContext(false);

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
    <AdminFormPendingContext.Provider value={pending}>
      <form ref={formRef} action={formAction} className={className}>
        {children}
        {state?.error && (
          <p role="alert" className="w-full basis-full text-sm text-destructive sm:col-span-full">
            {state.error}
          </p>
        )}
        {state?.ok && showSuccess && !pending && (
          <p role="status" className="w-full basis-full text-xs font-medium text-positive sm:col-span-full">
            {state.message ?? 'Saved.'}
          </p>
        )}
      </form>
    </AdminFormPendingContext.Provider>
  );
}

/** Submit button for AdminForm that shows its loading spinner in place. */
export function AdminSubmitButton({
  children,
  pendingLabel = 'Saving…',
  className = 'btn min-h-11',
  disabled = false,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const formPending = useContext(AdminFormPendingContext);
  const { pending: statusPending } = useFormStatus();
  const pending = formPending || statusPending;
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`inline-flex items-center justify-center gap-1.5 ${className}`}
    >
      <ButtonContent busy={pending} busyLabel={pendingLabel}>
        {children}
      </ButtonContent>
    </button>
  );
}

/** Delete control for the admin allowlisted tables, with inline wrapped errors. */
export function AdminDeleteButton({ table, id }: { table: string; id: string }) {
  const [state, formAction, pending] = useActionState(adminDelete, {} as AdminActionResult);
  return (
    <form action={formAction} className="inline-flex flex-col items-start gap-1">
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="btn-danger min-h-11 inline-flex items-center gap-1.5" disabled={pending}>
        <ButtonContent busy={pending} busyLabel="Removing…">
          Delete
        </ButtonContent>
      </button>
      {state?.error && (
        <span role="alert" className="max-w-xs whitespace-normal text-left text-xs text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}
