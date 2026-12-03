'use client';

import React, { useActionState, useEffect, useMemo, useState } from 'react';
import { AdminDeleteButton, AdminForm, AdminSubmitButton } from '@/components/AdminForm';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { SoftSelect } from '@/components/SoftSelect';
import { IconSearchLine } from '@/components/dashboard/StaffScaffold';
import {
  createQuestion,
  toggleQuestion,
  updateProgram,
  updateQuestion,
  updateSection,
  updateSubject,
  type AdminActionResult,
} from '@/lib/actions/admin';

const DEFAULT_QUESTION_CATEGORIES = [
  'Teaching',
  'Assessment',
  'Management',
  'Mastery',
  'Professionalism',
  'Communication',
];

const CUSTOM_CATEGORY = '__custom__';

function QuestionCategoryPicker({
  id,
  categories,
  defaultValue = 'Teaching',
  disabled = false,
  className,
}: {
  id?: string;
  categories: string[];
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
}) {
  const choices = Array.from(new Set([...DEFAULT_QUESTION_CATEGORIES, ...categories])).filter(Boolean);
  const initialIsPreset = choices.includes(defaultValue);
  const [selected, setSelected] = useState(initialIsPreset ? defaultValue : CUSTOM_CATEGORY);
  const [customValue, setCustomValue] = useState(initialIsPreset ? '' : defaultValue);
  const effectiveValue = selected === CUSTOM_CATEGORY ? customValue : selected;

  return (
    <div className={`flex flex-col gap-2 ${className ?? ''}`}>
      <input type="hidden" name="category" value={effectiveValue} />
      <SoftSelect
        id={id}
        value={selected}
        onValueChange={setSelected}
        disabled={disabled}
        aria-label="Category"
        options={[
          ...choices.map((c) => ({ value: c, label: c })),
          { value: CUSTOM_CATEGORY, label: 'Custom category…' },
        ]}
      />
      {selected === CUSTOM_CATEGORY && (
        <input
          type="text"
          value={customValue}
          onChange={(e) => setCustomValue(e.target.value)}
          placeholder="Enter custom category"
          aria-label="Custom category name"
          disabled={disabled}
          className="input min-h-11"
          required
        />
      )}
    </div>
  );
}

type ProgramRow = { id: string; code: string; name: string };
type SectionRow = { id: string; program_id: string; year_level: number; name: string; program: { code: string; name: string } };
type SubjectRow = {
  id: string;
  code: string;
  name: string;
  program_id?: string | null;
  year_level?: number | null;
  program?: { code: string } | null;
};
type QuestionRow = { id: string; sort_order: number; category: string; text: string; active: boolean };

function useInlineEdit(action: (prev: AdminActionResult, fd: FormData) => Promise<AdminActionResult>) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: AdminActionResult, fd: FormData) => {
      const res = await action(prev, fd);
      if (res?.ok) setEditing(false);
      return res;
    },
    {} as AdminActionResult,
  );
  useEffect(() => {
    if (!editing) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setEditing(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);
  return { editing, setEditing, state, formAction, pending };
}

function ProgramEditRow({ p }: { p: ProgramRow }) {
  const { editing, setEditing, state, formAction, pending } = useInlineEdit(updateProgram);
  if (!editing) {
    return (
      <tr className="border-b border-subtle">
        <td className="td font-medium">{p.code}</td>
        <td className="td">{p.name}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn-outline min-h-11 px-3 py-1.5 text-xs">
              Edit
            </button>
            <AdminDeleteButton table="programs" id={p.id} />
          </div>
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-subtle bg-muted/40">
      <td className="td" colSpan={3}>
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={p.id} />
          <input name="code" defaultValue={p.code} aria-label="Program code" className="input min-h-11 w-28 uppercase" required />
          <input name="name" defaultValue={p.name} aria-label="Program name" className="input min-h-11 flex-1 min-w-[180px]" required />
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
            <ButtonContent busy={pending} busyLabel="Saving…">Save</ButtonContent>
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">Cancel</button>
          {state?.error && <p role="alert" className="w-full text-xs text-destructive">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function AdminProgramsTable({ programs }: { programs: ProgramRow[] }) {
  return (
    <>
      {programs.map((p) => (
        <ProgramEditRow key={p.id} p={p} />
      ))}
    </>
  );
}

function SectionEditRow({ s, programs }: { s: SectionRow; programs: ProgramRow[] }) {
  const { editing, setEditing, state, formAction, pending } = useInlineEdit(updateSection);
  if (!editing) {
    return (
      <tr className="border-b border-subtle">
        <td className="td font-medium">{s.program?.code}</td>
        <td className="td">{s.year_level}</td>
        <td className="td">{s.name}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn-outline min-h-11 px-3 py-1.5 text-xs">
              Edit
            </button>
            <AdminDeleteButton table="sections" id={s.id} />
          </div>
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-subtle bg-muted/40">
      <td className="td" colSpan={4}>
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={s.id} />
          <SoftSelect
            name="program_id"
            defaultValue={s.program_id}
            aria-label="Program"
            options={programs.map((p) => ({ value: p.id, label: p.code }))}
            className="w-36"
            required
          />
          <input name="year_level" type="number" min={1} max={5} defaultValue={s.year_level} aria-label="Year level" className="input min-h-11 w-24" required />
          <SoftSelect
            name="name"
            defaultValue={s.name}
            aria-label="Set"
            options={Array.from(new Set(['A', 'B', 'C', s.name])).map((n) => ({
              value: n,
              label: `Set ${n}`,
            }))}
            className="w-28"
            required
          />
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
            <ButtonContent busy={pending} busyLabel="Saving…">Save</ButtonContent>
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">Cancel</button>
          {state?.error && <p role="alert" className="w-full text-xs text-destructive">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function AdminSectionsTable({ sections, programs }: { sections: SectionRow[]; programs: ProgramRow[] }) {
  return (
    <>
      {sections.map((s) => (
        <SectionEditRow key={s.id} s={s} programs={programs} />
      ))}
    </>
  );
}

export function AdminSectionsPanel({ sections, programs }: { sections: SectionRow[]; programs: ProgramRow[] }) {
  const [programId, setProgramId] = useState('');
  const [yearLevel, setYearLevel] = useState('');

  const filtered = useMemo(() => {
    return sections.filter((s) => {
      if (programId && s.program_id !== programId) return false;
      if (yearLevel && String(s.year_level) !== yearLevel) return false;
      return true;
    });
  }, [sections, programId, yearLevel]);

  return (
    <div className="card space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground tabular-nums">
            Sets ({filtered.length}
            {filtered.length !== sections.length ? ` of ${sections.length}` : ''})
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Filter by degree program or year level to manage sets quickly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SoftSelect
            aria-label="Filter sets by program"
            value={programId}
            onValueChange={setProgramId}
            options={[
              { value: '', label: 'All programs' },
              ...programs.map((p) => ({ value: p.id, label: p.code })),
            ]}
            className="w-36"
          />
          <SoftSelect
            aria-label="Filter sets by year level"
            value={yearLevel}
            onValueChange={setYearLevel}
            options={[
              { value: '', label: 'All years' },
              { value: '1', label: '1st Year' },
              { value: '2', label: '2nd Year' },
              { value: '3', label: '3rd Year' },
              { value: '4', label: '4th Year' },
            ]}
            className="w-32"
          />
        </div>
      </div>

      <div className={`${sections.length > 8 ? 'h-[420px]' : 'max-h-[460px]'} overflow-auto`}>
        <table className="table">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-subtle">
              <th className="th w-40">Program</th>
              <th className="th w-24">Year</th>
              <th className="th w-28">Set</th>
              <th className="th w-44">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td className="td text-muted-foreground" colSpan={4}>
                  No sets match the current filter.
                </td>
              </tr>
            ) : (
              <AdminSectionsTable sections={filtered} programs={programs} />
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SubjectEditRow({ s, programs }: { s: SubjectRow; programs: ProgramRow[] }) {
  const { editing, setEditing, state, formAction, pending } = useInlineEdit(updateSubject);
  if (!editing) {
    return (
      <tr className="border-b border-subtle">
        <td className="td font-medium">{s.code}</td>
        <td className="td">{s.program?.code ?? 'Shared'}</td>
        <td className="td">{s.year_level ? `Year ${s.year_level}` : 'All'}</td>
        <td className="td">{s.name}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn-outline min-h-11 px-3 py-1.5 text-xs">
              Edit
            </button>
            <AdminDeleteButton table="subjects" id={s.id} />
          </div>
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-subtle bg-muted/40">
      <td className="td" colSpan={5}>
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={s.id} />
          <input name="code" defaultValue={s.code} aria-label="Subject code" className="input min-h-11 w-28 uppercase" required />
          <SoftSelect
            name="program_id"
            defaultValue={s.program_id ?? ''}
            aria-label="Program"
            options={[{ value: '', label: 'Shared' }, ...programs.map((p) => ({ value: p.id, label: p.code }))]}
            className="w-36"
          />
          <SoftSelect
            name="year_level"
            defaultValue={s.year_level ? String(s.year_level) : ''}
            aria-label="Year level"
            options={[
              { value: '', label: 'All' },
              { value: '1', label: '1st Year' },
              { value: '2', label: '2nd Year' },
              { value: '3', label: '3rd Year' },
              { value: '4', label: '4th Year' },
            ]}
            className="w-28"
          />
          <input name="name" defaultValue={s.name} aria-label="Subject title" className="input min-h-11 flex-1 min-w-[180px]" required />
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
            <ButtonContent busy={pending} busyLabel="Saving…">Save</ButtonContent>
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">Cancel</button>
          {state?.error && <p role="alert" className="w-full text-xs text-destructive">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function AdminSubjectsTable({ subjects, programs }: { subjects: SubjectRow[]; programs: ProgramRow[] }) {
  return (
    <>
      {subjects.map((s) => (
        <SubjectEditRow key={s.id} s={s} programs={programs} />
      ))}
    </>
  );
}

export function AdminSubjectsPanel({ subjects, programs }: { subjects: SubjectRow[]; programs: ProgramRow[] }) {
  const [query, setQuery] = useState('');
  const [programId, setProgramId] = useState('');
  const [yearLevel, setYearLevel] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return subjects.filter((s) => {
      if (programId === '__shared__' && s.program_id != null) return false;
      if (programId && programId !== '__shared__' && s.program_id !== programId) return false;
      if (yearLevel && String(s.year_level ?? '') !== yearLevel) return false;
      if (!q) return true;
      return `${s.code} ${s.name} ${s.program?.code ?? ''}`.toLowerCase().includes(q);
    });
  }, [subjects, query, programId, yearLevel]);

  return (
    <div className="card space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground tabular-nums">
            Subjects ({filtered.length}
            {filtered.length !== subjects.length ? ` of ${subjects.length}` : ''})
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Search by code or title, or filter by program and year level.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative flex-1 sm:flex-none">
            <IconSearchLine className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search subjects"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code or title…"
              className="input min-h-11 w-full sm:w-52 pl-8 text-xs"
            />
          </div>
          <SoftSelect
            aria-label="Filter subjects by program"
            value={programId}
            onValueChange={setProgramId}
            options={[
              { value: '', label: 'All programs' },
              { value: '__shared__', label: 'Shared / Any' },
              ...programs.map((p) => ({ value: p.id, label: p.code })),
            ]}
            className="w-36"
          />
          <SoftSelect
            aria-label="Filter subjects by year level"
            value={yearLevel}
            onValueChange={setYearLevel}
            options={[
              { value: '', label: 'All years' },
              { value: '1', label: '1st Year' },
              { value: '2', label: '2nd Year' },
              { value: '3', label: '3rd Year' },
              { value: '4', label: '4th Year' },
            ]}
            className="w-32"
          />
        </div>
      </div>

      <div className={`${subjects.length > 8 ? 'h-[420px]' : 'max-h-[460px]'} overflow-auto`}>
        <table className="table">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-subtle">
              <th className="th w-28">Code</th>
              <th className="th w-32">Program</th>
              <th className="th w-24">Year</th>
              <th className="th">Name</th>
              <th className="th w-44">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td className="td text-muted-foreground" colSpan={5}>
                  No subjects match the current filter.
                </td>
              </tr>
            ) : (
              <AdminSubjectsTable subjects={filtered} programs={programs} />
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function QuestionEditRow({ q, categories }: { q: QuestionRow; categories: string[] }) {
  const { editing, setEditing, state, formAction, pending } = useInlineEdit(updateQuestion);
  if (!editing) {
    return (
      <tr className="border-b border-subtle">
        <td className="td">{q.sort_order}</td>
        <td className="td">
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-zinc-600">{q.category}</span>
        </td>
        <td className="td whitespace-normal">{q.text}</td>
        <td className="td">{q.active ? 'Yes' : 'No'}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn-outline min-h-11 px-3 py-1.5 text-xs">
              Edit
            </button>
            <AdminForm action={toggleQuestion} showSuccess={false}>
              <input type="hidden" name="id" value={q.id} />
              <input type="hidden" name="active" value={(!q.active).toString()} />
              <AdminSubmitButton
                pendingLabel="Updating…"
                className="btn-outline min-h-11 px-3 py-1.5 text-xs"
              >
                {q.active ? 'Deactivate' : 'Activate'}
              </AdminSubmitButton>
            </AdminForm>
            <AdminDeleteButton table="questions" id={q.id} />
          </div>
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-subtle bg-muted/40">
      <td className="td" colSpan={5}>
        <form action={formAction} className="flex flex-wrap items-start gap-2">
          <input type="hidden" name="id" value={q.id} />
          <input name="sort_order" type="number" defaultValue={q.sort_order} aria-label="Order" className="input min-h-11 w-20" required />
          <QuestionCategoryPicker
            categories={categories}
            defaultValue={q.category}
            disabled={pending}
            className="w-44"
          />
          <input name="text" defaultValue={q.text} aria-label="Question text" className="input min-h-11 flex-1 min-w-[220px]" required />
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5">
            <ButtonContent busy={pending} busyLabel="Saving…">Save</ButtonContent>
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">Cancel</button>
          {state?.error && <p role="alert" className="w-full text-xs text-destructive">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function AdminQuestionsTable({ questions }: { questions: QuestionRow[] }) {
  const categories = questions.map((q) => q.category);
  return (
    <>
      {questions.map((q) => (
        <QuestionEditRow key={q.id} q={q} categories={categories} />
      ))}
    </>
  );
}

export function AddQuestionForm({
  categories,
  defaultOrder,
}: {
  categories: string[];
  defaultOrder: number;
}) {
  return (
    <div className="space-y-3">
      <AdminForm action={createQuestion} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-start">
        <div>
          <label className="label" htmlFor="q-category">Category</label>
          <QuestionCategoryPicker id="q-category" categories={categories} defaultValue="Teaching" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="q-text">Question</label>
          <input id="q-text" name="text" className="input min-h-11" placeholder="Explains lessons clearly" required />
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label className="label" htmlFor="q-order">Order</label>
            <input
              id="q-order"
              name="sort_order"
              type="number"
              className="input min-h-11 w-24"
              defaultValue={defaultOrder}
              aria-describedby="q-order-hint"
            />
          </div>
          <AdminSubmitButton pendingLabel="Adding…" className="btn min-h-11">
            Add question
          </AdminSubmitButton>
        </div>
      </AdminForm>
      <p id="q-order-hint" className="text-xs text-muted-foreground">
        Order sets the display position on the student evaluation form (lowest number appears first; e.g. 10, 20, 30 leaves room to insert questions in between).
      </p>
    </div>
  );
}
