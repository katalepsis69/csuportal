'use client';

import React, { useActionState, useEffect, useState } from 'react';
import { AdminDeleteButton, AdminForm } from '@/components/AdminForm';
import { SoftSelect } from '@/components/SoftSelect';
import {
  toggleQuestion,
  updateProgram,
  updateQuestion,
  updateSection,
  updateSubject,
  type AdminActionResult,
} from '@/lib/actions/admin';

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
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs">{pending ? 'Saving…' : 'Save'}</button>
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
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs">{pending ? 'Saving…' : 'Save'}</button>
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
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs">{pending ? 'Saving…' : 'Save'}</button>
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

function QuestionEditRow({ q }: { q: QuestionRow }) {
  const { editing, setEditing, state, formAction, pending } = useInlineEdit(updateQuestion);
  if (!editing) {
    return (
      <tr className="border-b border-subtle">
        <td className="td">{q.sort_order}</td>
        <td className="td">
          <span className="rounded bg-panel2 px-1.5 py-0.5 text-xs text-cream-muted">{q.category}</span>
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
              <button type="submit" className="btn-outline min-h-11 px-3 py-1.5 text-xs">
                {q.active ? 'Deactivate' : 'Activate'}
              </button>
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
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={q.id} />
          <input name="sort_order" type="number" defaultValue={q.sort_order} aria-label="Order" className="input min-h-11 w-20" required />
          <input name="category" defaultValue={q.category} aria-label="Category" className="input min-h-11 w-36" required />
          <input name="text" defaultValue={q.text} aria-label="Question text" className="input min-h-11 flex-1 min-w-[220px]" required />
          <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs">{pending ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={() => setEditing(false)} disabled={pending} className="btn-outline min-h-11 px-3 py-1.5 text-xs">Cancel</button>
          {state?.error && <p role="alert" className="w-full text-xs text-destructive">{state.error}</p>}
        </form>
      </td>
    </tr>
  );
}

export function AdminQuestionsTable({ questions }: { questions: QuestionRow[] }) {
  return (
    <>
      {questions.map((q) => (
        <QuestionEditRow key={q.id} q={q} />
      ))}
    </>
  );
}
