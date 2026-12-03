'use client';

import React from 'react';
import { AdminForm, AdminSubmitButton } from '@/components/AdminForm';
import type { AdminActionResult } from '@/lib/actions/admin';

export function AdminCsvImportCard({
  title,
  description,
  example,
  action,
  inputId,
}: {
  title: string;
  description: string;
  example: string;
  action: (state: AdminActionResult, fd: FormData) => Promise<AdminActionResult>;
  inputId: string;
}) {
  return (
    <div className="card space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
      <pre className="rounded-xl border border-border bg-muted/50 px-3 py-2 font-mono text-[11px] text-foreground overflow-x-auto">
        {example}
      </pre>
      <AdminForm action={action} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-start">
          <div>
            <label htmlFor={`${inputId}-file`} className="label">
              Upload CSV file
            </label>
            <input
              id={`${inputId}-file`}
              name="csv_file"
              type="file"
              accept=".csv,text/csv"
              className="input min-h-11 py-2 text-xs file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-medium"
            />
          </div>
          <div>
            <label htmlFor={`${inputId}-text`} className="label">
              Or paste CSV rows
            </label>
            <textarea
              id={`${inputId}-text`}
              name="csv_text"
              rows={3}
              placeholder={example}
              className="input min-h-[84px] font-mono text-xs"
            />
          </div>
        </div>
        <AdminSubmitButton pendingLabel="Importing…" className="btn min-h-11 px-4 py-2 text-xs">
          Import CSV
        </AdminSubmitButton>
      </AdminForm>
    </div>
  );
}
