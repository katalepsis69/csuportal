'use client';

import React, { useActionState, useState } from 'react';
import { createSemester, type AdminActionResult } from '@/lib/actions/admin';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { SoftSelect } from '@/components/SoftSelect';

type WindowPreset = 'closed' | '7d' | '14d' | 'custom';

function manilaDateOffset(days: number): string {
  const target = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(target);
}

export function AddSemesterForm({
  academicYears,
  defaultAcademicYear,
}: {
  academicYears: string[];
  defaultAcademicYear: string;
}) {
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear);
  const [term, setTerm] = useState<'1st' | '2nd' | 'midyear'>('1st');
  const [preset, setPreset] = useState<WindowPreset>('closed');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [state, formAction, pending] = useActionState(
    async (prev: AdminActionResult, fd: FormData) => {
      const res = await createSemester(prev, fd);
      if (res?.ok) {
        setPreset('closed');
        setStartDate('');
        setEndDate('');
      }
      return res;
    },
    {} as AdminActionResult,
  );

  const opensAt =
    preset === '7d' || preset === '14d'
      ? `${manilaDateOffset(0)}T00:00`
      : preset === 'custom' && startDate
        ? `${startDate}T00:00`
        : '';

  const closesAt =
    preset === '7d'
      ? `${manilaDateOffset(7)}T23:59`
      : preset === '14d'
        ? `${manilaDateOffset(14)}T23:59`
        : preset === 'custom' && endDate
          ? `${endDate}T23:59`
          : '';

  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
      <input type="hidden" name="opens_at" value={opensAt} />
      <input type="hidden" name="closes_at" value={closesAt} />

      <div>
        <label className="label" htmlFor="sem-academic-year">Academic Year</label>
        <SoftSelect
          id="sem-academic-year"
          name="academic_year"
          value={academicYear}
          onValueChange={setAcademicYear}
          options={academicYears.map((ay) => ({ value: ay, label: ay }))}
          required
        />
      </div>

      <div>
        <label className="label" htmlFor="sem-term">Term</label>
        <SoftSelect
          id="sem-term"
          name="term"
          value={term}
          onValueChange={(v) => setTerm(v as '1st' | '2nd' | 'midyear')}
          options={[
            { value: '1st', label: '1st' },
            { value: '2nd', label: '2nd' },
            { value: 'midyear', label: 'Midyear' },
          ]}
          required
        />
      </div>

      <div>
        <label className="label" htmlFor="sem-window-preset">Evaluation schedule</label>
        <SoftSelect
          id="sem-window-preset"
          value={preset}
          onValueChange={(v) => setPreset(v as WindowPreset)}
          options={[
            { value: 'closed', label: 'Closed until opened' },
            { value: '7d', label: 'Open today (7 days)' },
            { value: '14d', label: 'Open today (14 days)' },
            { value: 'custom', label: 'Choose custom dates…' },
          ]}
        />
      </div>

      <div className="flex items-end">
        <button
          type="submit"
          disabled={pending}
          className="btn min-h-11 w-full sm:w-auto px-5 inline-flex items-center justify-center gap-1.5"
        >
          <ButtonContent busy={pending} busyLabel="Adding…">
            Add semester
          </ButtonContent>
        </button>
      </div>

      {preset === 'custom' && (
        <div className="sm:col-span-2 lg:col-span-4 grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-border bg-muted/40 p-3">
          <div>
            <label className="label" htmlFor="sem-opens-at">Eval start date</label>
            <input
              id="sem-opens-at"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input min-h-11"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="sem-closes-at">Eval end date</label>
            <input
              id="sem-closes-at"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              min={startDate || undefined}
              className="input min-h-11"
              required
            />
          </div>
        </div>
      )}

      {state?.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-full">
          {state.error}
        </p>
      )}
      {state?.ok && !pending && (
        <p role="status" className="text-xs font-medium text-positive sm:col-span-full">
          Semester added.
        </p>
      )}
    </form>
  );
}
