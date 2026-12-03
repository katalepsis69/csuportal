'use client';

import React, { useActionState, useEffect, useMemo, useState } from 'react';
import { AdminDeleteButton, AdminForm, AdminSubmitButton } from '@/components/AdminForm';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { SoftSelect } from '@/components/SoftSelect';
import { IconSearchLine } from '@/components/dashboard/StaffScaffold';
import { createAssignment, updateAssignment, type AdminActionResult } from '@/lib/actions/admin';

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

type SemesterOption = { id: string; academic_year: string; term: string; is_current?: boolean };
type SectionOption = {
  id: string;
  program_id?: string;
  year_level: number;
  name: string;
  program: { code: string };
};
type SubjectOption = {
  id: string;
  code: string;
  name: string;
  program_id?: string | null;
  year_level?: number | null;
};
type FacultyOption = {
  id: string;
  full_name: string;
  program_id?: string | null;
  program_code?: string | null;
};

function formatSection(sec: AssignmentRowItem['section']): string {
  if (!sec) return '—';
  return sec.program?.code ? `${sec.program.code} ${sec.year_level}-${sec.name}` : `${sec.year_level}-${sec.name}`;
}

function filterByFacultyProgram(
  facultyId: string,
  sectionId: string,
  faculty: FacultyOption[],
  sections: SectionOption[],
  subjects: SubjectOption[],
  allowCrossProgram = false,
) {
  const programId = allowCrossProgram ? null : (faculty.find((f) => f.id === facultyId)?.program_id ?? null);
  const scopedSections = programId ? sections.filter((s) => s.program_id === programId) : sections;
  const activeSection = scopedSections.find((s) => s.id === sectionId) ?? scopedSections[0] ?? null;
  const targetProgramId = allowCrossProgram ? (activeSection?.program_id ?? null) : programId;
  const progSubjects = targetProgramId
    ? subjects.filter((s) => s.program_id == null || s.program_id === targetProgramId)
    : subjects;
  const scopedSubjects = activeSection
    ? progSubjects.filter((s) => s.year_level == null || s.year_level === activeSection.year_level)
    : progSubjects;
  return {
    programId,
    sections: scopedSections,
    subjects: scopedSubjects,
  };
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
  const [facultyId, setFacultyId] = useState(assignment.faculty_id);
  const [sectionId, setSectionId] = useState(assignment.section_id);
  const [subjectId, setSubjectId] = useState(assignment.subject_id);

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

  const scoped = filterByFacultyProgram(facultyId, sectionId, faculty, sections, subjects);

  function handleFacultyChange(nextFacultyId: string) {
    setFacultyId(nextFacultyId);
    const next = filterByFacultyProgram(nextFacultyId, sectionId, faculty, sections, subjects);
    const resolvedSectionId = next.sections.some((s) => s.id === sectionId)
      ? sectionId
      : (next.sections[0]?.id ?? '');
    setSectionId(resolvedSectionId);
    const afterSec = filterByFacultyProgram(nextFacultyId, resolvedSectionId, faculty, sections, subjects);
    if (!afterSec.subjects.some((s) => s.id === subjectId)) {
      setSubjectId(afterSec.subjects[0]?.id ?? '');
    }
  }

  function handleSectionChange(nextSectionId: string) {
    setSectionId(nextSectionId);
    const next = filterByFacultyProgram(facultyId, nextSectionId, faculty, sections, subjects);
    if (!next.subjects.some((s) => s.id === subjectId)) {
      setSubjectId(next.subjects[0]?.id ?? '');
    }
  }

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
              onClick={() => {
                setFacultyId(assignment.faculty_id);
                setSectionId(assignment.section_id);
                setSubjectId(assignment.subject_id);
                setEditing(true);
              }}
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
          <SoftSelect
            name="semester_id"
            defaultValue={assignment.semester_id}
            aria-label="Semester"
            disabled={pending}
            options={semesters.map((s) => ({ value: s.id, label: `${s.academic_year} ${s.term}` }))}
            required
          />
          <SoftSelect
            name="faculty_id"
            value={facultyId}
            onValueChange={handleFacultyChange}
            aria-label="Faculty"
            disabled={pending}
            options={faculty.map((f) => ({
              value: f.id,
              label: f.program_code ? `${f.full_name} (${f.program_code})` : f.full_name,
            }))}
            required
          />
          <SoftSelect
            name="section_id"
            value={sectionId}
            onValueChange={handleSectionChange}
            aria-label="Set"
            disabled={pending}
            options={scoped.sections.map((s) => ({
              value: s.id,
              label: `${s.program?.code ?? ''} ${s.year_level}-${s.name}`.trim(),
            }))}
            required
          />
          <SoftSelect
            name="subject_id"
            value={subjectId}
            onValueChange={setSubjectId}
            aria-label="Subject"
            disabled={pending}
            options={scoped.subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
            required
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={pending}
              className="btn min-h-11 px-3 py-1.5 text-xs inline-flex items-center justify-center gap-1.5"
            >
              <ButtonContent busy={pending} busyLabel="Saving…">
                Save
              </ButtonContent>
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

export function AssignFacultyForm({
  semesters,
  currentSemesterId,
  sections,
  subjects,
  faculty,
}: {
  semesters: SemesterOption[];
  currentSemesterId: string | null;
  sections: SectionOption[];
  subjects: SubjectOption[];
  faculty: FacultyOption[];
}) {
  const [semesterId, setSemesterId] = useState(currentSemesterId ?? semesters[0]?.id ?? '');
  const [facultyId, setFacultyId] = useState(faculty[0]?.id ?? '');
  const [allowCrossProgram, setAllowCrossProgram] = useState(false);
  const initialScoped = filterByFacultyProgram(facultyId, '', faculty, sections, subjects, allowCrossProgram);
  const [sectionId, setSectionId] = useState(() => initialScoped.sections[0]?.id ?? '');
  const scoped = filterByFacultyProgram(facultyId, sectionId, faculty, sections, subjects, allowCrossProgram);
  const [subjectId, setSubjectId] = useState(() => scoped.subjects[0]?.id ?? '');

  function handleFacultyChange(nextFacultyId: string) {
    setFacultyId(nextFacultyId);
    const next = filterByFacultyProgram(nextFacultyId, '', faculty, sections, subjects, allowCrossProgram);
    const nextSecId = next.sections[0]?.id ?? '';
    setSectionId(nextSecId);
    const afterSec = filterByFacultyProgram(nextFacultyId, nextSecId, faculty, sections, subjects, allowCrossProgram);
    setSubjectId(afterSec.subjects[0]?.id ?? '');
  }

  function handleSectionChange(nextSectionId: string) {
    setSectionId(nextSectionId);
    const next = filterByFacultyProgram(facultyId, nextSectionId, faculty, sections, subjects, allowCrossProgram);
    if (!next.subjects.some((s) => s.id === subjectId)) {
      setSubjectId(next.subjects[0]?.id ?? '');
    }
  }

  function handleToggleCrossProgram(checked: boolean) {
    setAllowCrossProgram(checked);
    const next = filterByFacultyProgram(facultyId, sectionId, faculty, sections, subjects, checked);
    const resolvedSecId = next.sections.some((s) => s.id === sectionId)
      ? sectionId
      : (next.sections[0]?.id ?? '');
    setSectionId(resolvedSecId);
    const afterSec = filterByFacultyProgram(facultyId, resolvedSecId, faculty, sections, subjects, checked);
    if (!afterSec.subjects.some((s) => s.id === subjectId)) {
      setSubjectId(afterSec.subjects[0]?.id ?? '');
    }
  }

  return (
    <AdminForm action={createAssignment} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
      <div className="sm:col-span-5 flex items-center justify-between gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={allowCrossProgram}
            onChange={(e) => handleToggleCrossProgram(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          <span>Allow assigning across other programs&apos; sets and subjects (e.g. BSCS faculty teaching a BSIT set)</span>
        </label>
      </div>
      <div>
        <label className="label" htmlFor="asg-semester">Semester</label>
        <SoftSelect
          id="asg-semester"
          name="semester_id"
          value={semesterId}
          onValueChange={setSemesterId}
          options={semesters.map((s) => ({
            value: s.id,
            label: `${s.academic_year} ${s.term}${s.is_current ? ' (Current)' : ''}`,
          }))}
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="asg-faculty">Faculty</label>
        <SoftSelect
          id="asg-faculty"
          name="faculty_id"
          value={facultyId}
          onValueChange={handleFacultyChange}
          options={faculty.map((f) => ({
            value: f.id,
            label: f.program_code ? `${f.full_name} (${f.program_code})` : f.full_name,
          }))}
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="asg-section">Set</label>
        <SoftSelect
          id="asg-section"
          name="section_id"
          value={sectionId}
          onValueChange={handleSectionChange}
          placeholder={scoped.sections.length === 0 ? 'No matching sets' : 'Select set…'}
          options={scoped.sections.map((s) => ({
            value: s.id,
            label: `${s.program?.code ?? ''} ${s.year_level}-${s.name}`.trim(),
          }))}
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="asg-subject">Subject</label>
        <SoftSelect
          id="asg-subject"
          name="subject_id"
          value={subjectId}
          onValueChange={setSubjectId}
          placeholder={scoped.subjects.length === 0 ? 'No matching subjects' : 'Select subject…'}
          options={scoped.subjects.map((s) => ({
            value: s.id,
            label: `${s.code} · ${s.name}`,
          }))}
          required
        />
      </div>
      <div className="flex items-end">
        <AdminSubmitButton pendingLabel="Adding…" className="btn min-h-11">
          Add
        </AdminSubmitButton>
      </div>
    </AdminForm>
  );
}

export function AdminAssignmentsTable({
  assignments,
  semesters,
  currentSemesterId = null,
  sections,
  subjects,
  faculty,
}: {
  assignments: AssignmentRowItem[];
  semesters: SemesterOption[];
  currentSemesterId?: string | null;
  sections: SectionOption[];
  subjects: SubjectOption[];
  faculty: FacultyOption[];
}) {
  const [query, setQuery] = useState('');
  const [programCode, setProgramCode] = useState('');
  const [scope, setScope] = useState<'all' | 'current' | 'not_current'>('all');

  const programCodes = useMemo(
    () =>
      Array.from(
        new Set(
          assignments
            .map((a) => a.section?.program?.code ?? '')
            .filter(Boolean),
        ),
      ).sort(),
    [assignments],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assignments.filter((a) => {
      const isCur = Boolean(currentSemesterId && a.semester_id === currentSemesterId);
      if (scope === 'current' && !isCur) return false;
      if (scope === 'not_current' && isCur) return false;
      if (programCode && a.section?.program?.code !== programCode) return false;
      if (!q) return true;
      const code = getJoinCode(a.join_code) ?? '';
      const hay = `${a.semester?.academic_year ?? ''} ${a.semester?.term ?? ''} ${formatSection(a.section)} ${a.subject?.code ?? ''} ${a.subject?.name ?? ''} ${a.faculty?.full_name ?? ''} ${code}`.toLowerCase();
      return hay.includes(q);
    });
  }, [assignments, currentSemesterId, scope, programCode, query]);

  return (
    <div className="card space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground tabular-nums">
            Class assignments ({filtered.length}
            {filtered.length !== assignments.length ? ` of ${assignments.length}` : ''})
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Filter by semester status, program, or search by subject, faculty, set, or join code.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative flex-1 sm:flex-none">
            <IconSearchLine className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search class assignments"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search subject, faculty, code…"
              className="input min-h-11 w-full sm:w-52 pl-8 text-xs"
            />
          </div>
          {programCodes.length > 1 && (
            <SoftSelect
              aria-label="Filter assignments by program"
              value={programCode}
              onValueChange={setProgramCode}
              options={[
                { value: '', label: 'All programs' },
                ...programCodes.map((c) => ({ value: c, label: c })),
              ]}
              className="w-36"
            />
          )}
          {currentSemesterId && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter assignments by semester status">
              {(
                [
                  ['all', 'All semesters'],
                  ['current', 'Current only'],
                  ['not_current', 'Not current'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={scope === key}
                  onClick={() => setScope(key)}
                  className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    scope === key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className={`${assignments.length > 8 ? 'h-[420px]' : 'max-h-[460px]'} overflow-auto`}>
        <table className="table">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-subtle">
              <th className="th w-36">Semester</th>
              <th className="th w-28">Set</th>
              <th className="th">Subject</th>
              <th className="th w-40">Faculty</th>
              <th className="th w-28">Join code</th>
              <th className="th w-44">Actions</th>
            </tr>
          </thead>
          <tbody>
            {assignments.length === 0 ? (
              <tr>
                <td className="td text-muted-foreground" colSpan={6}>
                  No class assignments yet — assign one above.
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td className="td text-muted-foreground" colSpan={6}>
                  No class assignments match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((a) => (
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
    </div>
  );
}
