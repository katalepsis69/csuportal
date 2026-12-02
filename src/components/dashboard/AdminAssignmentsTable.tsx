'use client';

import React, { useActionState, useEffect, useState } from 'react';
import { AdminDeleteButton } from '@/components/AdminForm';
import { updateAssignment, type AdminActionResult } from '@/lib/actions/admin';

export type AssignmentRowItem = {
  id: string;
  semester_id: string;
  section_id: string;
  subject_id: string;
  faculty_id: string;
  semester: { academic_year: string; term: string } | null;
  section: { year_level: number; name: string; program: { code: string } | null } | null;
  subject: { code: string; name: string } | null;
  faculty: { full_name: string } | null;
  join_code?: { code: string } | { code: string }[] | null;
};

function getJoinCode(jc: AssignmentRowItem['join_code']): string | null {
  const row = Array.isArray(jc) ? jc[0] : jc;
  return row?.code ?? null;
}

type SemesterOption = { id: string; academic_year: string; term: string };
type SectionOption = { id: string; year_level: number; name: string; program: { code: string } };
type SubjectOption = { id: string; code: string; name: string };
type FacultyOption = { id: string; full_name: string };

function formatSection(sec: AssignmentRowItem['section']): string {
  if (!sec) return '—';
  return sec.program?.code ? `${sec.program.code} ${sec.year_level}-${sec.name}` : `${sec.year_level}-${sec.name}`;
}

function AssignmentRow({
  assignment,
  semesters,
  sections,
  subjects,
  faculty,
}: {
  assignment: AssignmentRowItem;
  semesters: SemesterOption[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  faculty: FacultyOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: AdminActionResult, fd: FormData) => {
      const res = await updateAssignment(prev, fd);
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

  if (!editing) {
    const code = getJoinCode(assignment.join_code);
    return (
      <tr className="border-b border-subtle">
        <td className="td">
          {assignment.semester?.academic_year} {assignment.semester?.term}
        </td>
        <td className="td">{formatSection(assignment.section)}</td>
        <td className="td font-medium">
          {assignment.subject?.code} · {assignment.subject?.name}
        </td>
        <td className="td">{assignment.faculty?.full_name}</td>
        <td className="td">
          {code ? (
            <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-semibold tabular-nums">
              {code}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Edit ${assignment.subject?.code ?? 'assignment'} for ${formatSection(assignment.section)}`}
              className="btn-outline min-h-11 px-3 py-1.5 text-xs"
            >
              Edit
            </button>
            <AdminDeleteButton table="section_subjects" id={assignment.id} />
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-b border-subtle bg-muted/40">
      <td className="td" colSpan={6}>
        <form action={formAction} className="grid grid-cols-1 gap-2 sm:grid-cols-5 items-center">
          <input type="hidden" name="id" value={assignment.id} />
          <select
            name="semester_id"
            defaultValue={assignment.semester_id}
            aria-label="Semester"
            disabled={pending}
            className="input min-h-11"
            required
          >
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.academic_year} {s.term}
              </option>
            ))}
          </select>
          <select
            name="section_id"
            defaultValue={assignment.section_id}
            aria-label="Section"
            disabled={pending}
            className="input min-h-11"
            required
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.program?.code} {s.year_level}-{s.name}
              </option>
            ))}
          </select>
          <select
            name="subject_id"
            defaultValue={assignment.subject_id}
            aria-label="Subject"
            disabled={pending}
            className="input min-h-11"
            required
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
          <select
            name="faculty_id"
            defaultValue={assignment.faculty_id}
            aria-label="Faculty"
            disabled={pending}
            className="input min-h-11"
            required
          >
            {faculty.map((f) => (
              <option key={f.id} value={f.id}>
                {f.full_name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={pending} className="btn min-h-11 px-3 py-1.5 text-xs">
              {pending ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={pending}
              className="btn-outline min-h-11 px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
          </div>
          {state?.error && (
            <p role="alert" className="text-xs text-destructive sm:col-span-5">
              {state.error}
            </p>
          )}
        </form>
      </td>
    </tr>
  );
}

export function AdminAssignmentsTable({
  assignments,
  semesters,
  sections,
  subjects,
  faculty,
}: {
  assignments: AssignmentRowItem[];
  semesters: SemesterOption[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  faculty: FacultyOption[];
}) {
  return (
    <div className="card overflow-x-auto">
      <h2 className="mb-3 text-sm font-semibold">Class assignments</h2>
      <table className="table">
        <thead>
          <tr className="border-b border-subtle">
            <th className="th">Semester</th>
            <th className="th">Section</th>
            <th className="th">Subject</th>
            <th className="th">Faculty</th>
            <th className="th">Join code</th>
            <th className="th">Actions</th>
          </tr>
        </thead>
        <tbody>
          {assignments.length === 0 ? (
            <tr>
              <td className="td text-muted-foreground" colSpan={6}>
                No class assignments yet — assign one below.
              </td>
            </tr>
          ) : (
            assignments.map((a) => (
              <AssignmentRow
                key={a.id}
                assignment={a}
                semesters={semesters}
                sections={sections}
                subjects={subjects}
                faculty={faculty}
              />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
