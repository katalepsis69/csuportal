'use client';

import React, { useActionState, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdminDeleteButton } from '@/components/AdminForm';
import { ButtonContent } from '@/components/LoadingSkeletons';
import { SoftSelect } from '@/components/SoftSelect';
import type { AssignmentRowItem } from '@/components/dashboard/AdminAssignmentsTable';
import { IconSearchLine } from '@/components/dashboard/StaffScaffold';
import type { UserRow } from '@/components/dashboard/AdminUsersTable';
import { createEnrollment, type AdminActionResult } from '@/lib/actions/admin';
import type { Semester } from '@/lib/types';

export type EnrollmentListRow = {
  id: string;
  student_id: string;
  section_subject_id: string;
  student: {
    full_name: string;
    student_no: string | null;
    year_level?: number | null;
    program?: { code: string } | { code: string }[] | null;
    section?: { year_level: number; name: string } | { year_level: number; name: string }[] | null;
  } | null;
  section_subject: {
    semester_id: string;
    semester: { academic_year: string; term: string } | null;
    section: { year_level: number; name: string; program: { code: string } | null } | null;
    subject: { code: string; name: string } | null;
    faculty: { full_name: string } | null;
  } | null;
};

type ProgramRow = { id: string; code: string; name: string };
type SectionRow = {
  id: string;
  program_id: string;
  year_level: number;
  name: string;
  program?: { code: string } | null;
};

function relFirst<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function formatStudentProgramSet(
  student:
    | Pick<UserRow, 'year_level' | 'program' | 'section'>
    | EnrollmentListRow['student'],
): string {
  if (!student) return 'No set assigned';
  const prog = relFirst(student.program);
  const sec = relFirst(student.section);
  if (prog?.code && sec) return `${prog.code} ${sec.year_level}-${sec.name}`;
  if (prog?.code && student.year_level) return `${prog.code} · Year ${student.year_level}`;
  if (prog?.code) return prog.code;
  if (sec) return `${sec.year_level}-${sec.name}`;
  if (student.year_level) return `Year ${student.year_level}`;
  return 'No set assigned';
}

function SemesterBadge({ isCurrent }: { isCurrent: boolean }) {
  return isCurrent ? (
    <span className="inline-flex items-center rounded-md border border-tint-sage-border bg-tint-sage px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-positive">
      Current
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md border border-tint-gold-border bg-tint-gold px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold-text">
      Not current
    </span>
  );
}

const YEAR_OPTIONS = [
  { value: '', label: 'All years' },
  { value: '1', label: '1st Year' },
  { value: '2', label: '2nd Year' },
  { value: '3', label: '3rd Year' },
  { value: '4', label: '4th Year' },
];

export function AdminEnrollPanel({
  enrollments,
  students,
  assigns,
  semesters,
  currentSemesterId,
  programs,
  sections,
}: {
  enrollments: EnrollmentListRow[];
  students: UserRow[];
  assigns: AssignmentRowItem[];
  semesters: Semester[];
  currentSemesterId: string | null;
  programs: ProgramRow[];
  sections: SectionRow[];
}) {
  const router = useRouter();

  // Top table filters
  const [tableSearch, setTableSearch] = useState('');
  const [tableScope, setTableScope] = useState<'all' | 'current' | 'not_current'>('all');

  // Batch enroll filters + selections
  const [semesterId, setSemesterId] = useState<string>(
    currentSemesterId ?? semesters[0]?.id ?? '',
  );
  const [programId, setProgramId] = useState('');
  const [yearLevel, setYearLevel] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [matchStudentFilter, setMatchStudentFilter] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [classQuery, setClassQuery] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(() => new Set());
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(() => new Set());

  const [state, formAction, pending] = useActionState(
    async (prev: AdminActionResult, fd: FormData) => {
      const res = await createEnrollment(prev, fd);
      if (res?.ok) {
        setSelectedStudentIds(new Set());
        setSelectedClassIds(new Set());
        router.refresh();
      }
      return res;
    },
    {} as AdminActionResult,
  );

  const selectedSemester = useMemo(
    () => semesters.find((s) => s.id === semesterId) ?? null,
    [semesters, semesterId],
  );

  const existingPairs = useMemo(() => {
    const set = new Set<string>();
    for (const e of enrollments) {
      set.add(`${e.student_id}:${e.section_subject_id}`);
    }
    return set;
  }, [enrollments]);

  const filteredEnrollments = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return enrollments.filter((e) => {
      const isCur = Boolean(currentSemesterId && e.section_subject?.semester_id === currentSemesterId);
      if (tableScope === 'current' && !isCur) return false;
      if (tableScope === 'not_current' && isCur) return false;
      if (!q) return true;
      const stuText = `${e.student?.full_name ?? ''} ${e.student?.student_no ?? ''} ${formatStudentProgramSet(e.student)}`.toLowerCase();
      const clsText = `${e.section_subject?.subject?.code ?? ''} ${e.section_subject?.subject?.name ?? ''} ${e.section_subject?.section?.program?.code ?? ''} ${e.section_subject?.section?.year_level ?? ''}-${e.section_subject?.section?.name ?? ''} ${e.section_subject?.faculty?.full_name ?? ''}`.toLowerCase();
      return stuText.includes(q) || clsText.includes(q);
    });
  }, [enrollments, tableSearch, tableScope, currentSemesterId]);

  const sectionById = useMemo(
    () => new Map(sections.map((sec) => [sec.id, sec])),
    [sections],
  );

  const counts = useMemo(() => {
    const stuBySec = new Map<string, number>();
    const stuByProg = new Map<string, number>();
    for (const s of students) {
      if (s.section_id) stuBySec.set(s.section_id, (stuBySec.get(s.section_id) ?? 0) + 1);
      if (s.program_id) stuByProg.set(s.program_id, (stuByProg.get(s.program_id) ?? 0) + 1);
    }
    const clsBySec = new Map<string, number>();
    const clsByProg = new Map<string, number>();
    for (const a of assigns) {
      if (semesterId && a.semester_id !== semesterId) continue;
      clsBySec.set(a.section_id, (clsBySec.get(a.section_id) ?? 0) + 1);
      const secProgId = sectionById.get(a.section_id)?.program_id ?? null;
      if (secProgId) clsByProg.set(secProgId, (clsByProg.get(secProgId) ?? 0) + 1);
    }
    return { stuBySec, stuByProg, clsBySec, clsByProg };
  }, [students, assigns, semesterId, sectionById]);

  const scopedSections = useMemo(() => {
    const matching = sections.filter((sec) => {
      if (programId && sec.program_id !== programId) return false;
      if (yearLevel && String(sec.year_level) !== yearLevel) return false;
      return true;
    });
    const populated = matching.filter(
      (sec) => (counts.stuBySec.get(sec.id) ?? 0) > 0 || (counts.clsBySec.get(sec.id) ?? 0) > 0,
    );
    return populated.length > 0 ? populated : matching;
  }, [sections, programId, yearLevel, counts]);

  const handleProgramChange = (nextProgramId: string) => {
    setProgramId(nextProgramId);
    if (sectionId) {
      const sec = sectionById.get(sectionId);
      if (nextProgramId && sec && sec.program_id !== nextProgramId) {
        setSectionId('');
      }
    }
  };

  const handleYearChange = (nextYearLevel: string) => {
    setYearLevel(nextYearLevel);
    if (sectionId) {
      const sec = sectionById.get(sectionId);
      if (nextYearLevel && sec && String(sec.year_level) !== nextYearLevel) {
        setSectionId('');
      }
    }
  };

  const handleSetChange = (nextSectionId: string) => {
    setSectionId(nextSectionId);
    if (!nextSectionId) return;
    const sec = sectionById.get(nextSectionId);
    if (!sec) return;
    if (sec.program_id) setProgramId(sec.program_id);
    if (sec.year_level != null) setYearLevel(String(sec.year_level));
  };

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (programId && s.program_id !== programId) return false;
      const effectiveYear = relFirst(s.section)?.year_level ?? s.year_level;
      if (yearLevel && String(effectiveYear ?? '') !== yearLevel) return false;
      if (sectionId && s.section_id !== sectionId) return false;
      if (!q) return true;
      const hay = `${s.full_name} ${s.student_no ?? ''} ${formatStudentProgramSet(s)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [students, programId, yearLevel, sectionId, studentQuery]);

  const filteredClasses = useMemo(() => {
    const q = classQuery.trim().toLowerCase();
    const selectedProgCode = programs.find((p) => p.id === programId)?.code ?? null;
    const selectedSec = sectionId ? (sectionById.get(sectionId) ?? null) : null;

    const list = assigns.filter((a) => {
      if (semesterId && a.semester_id !== semesterId) return false;
      if (matchStudentFilter) {
        if (selectedProgCode && a.section?.program?.code && a.section.program.code !== selectedProgCode) {
          return false;
        }
        if (yearLevel && a.section?.year_level && String(a.section.year_level) !== yearLevel) {
          return false;
        }
        if (selectedSec && a.section_id !== selectedSec.id) return false;
      }
      if (!q) return true;
      const hay = `${a.subject?.code ?? ''} ${a.subject?.name ?? ''} ${a.section?.program?.code ?? ''} ${a.section?.year_level ?? ''}-${a.section?.name ?? ''} ${a.faculty?.full_name ?? ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (!matchStudentFilter && (programId || yearLevel || sectionId)) {
      const score = (a: AssignmentRowItem) => {
        if (selectedSec && a.section_id === selectedSec.id) return 0;
        const progMatch = selectedProgCode && a.section?.program?.code === selectedProgCode;
        const yearMatch = yearLevel && String(a.section?.year_level ?? '') === yearLevel;
        if (progMatch && yearMatch) return 1;
        if (progMatch) return 2;
        if (yearMatch) return 3;
        return 4;
      };
      return [...list].sort((a, b) => score(a) - score(b));
    }
    return list;
  }, [
    assigns,
    semesterId,
    programId,
    yearLevel,
    sectionId,
    matchStudentFilter,
    classQuery,
    programs,
    sectionById,
  ]);

  function toggleStudent(id: string) {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleClass(id: string) {
    setSelectedClassIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisibleStudents() {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      for (const s of filteredStudents) next.add(s.id);
      return next;
    });
  }

  function selectAllVisibleClasses() {
    setSelectedClassIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredClasses) next.add(c.id);
      return next;
    });
  }

  const studentCount = selectedStudentIds.size;
  const classCount = selectedClassIds.size;

  return (
    <div className="space-y-4">
      {/* 1. Enrollments table with search + Current / Not current toggle */}
      <div className="card space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Enrollments ({filteredEnrollments.length}
              {filteredEnrollments.length !== enrollments.length ? ` of ${enrollments.length}` : ''})
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Student course/set and semester status are shown on every row.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <IconSearchLine className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label="Search enrollments"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search student, ID, subject..."
                className="input min-h-11 w-full sm:w-56 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter enrollments by semester status">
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
                  aria-pressed={tableScope === key}
                  onClick={() => setTableScope(key)}
                  className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    tableScope === key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${enrollments.length > 8 ? 'h-[420px]' : 'max-h-[460px]'} overflow-auto`}>
          <table className="table">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b border-subtle">
                <th className="th">Student</th>
                <th className="th w-48">Semester</th>
                <th className="th">Class</th>
                <th className="th w-40">Faculty</th>
                <th className="th w-28">Actions</th>
              </tr>
            </thead>
            <tbody>
              {enrollments.length === 0 ? (
                <tr>
                  <td className="td text-muted-foreground" colSpan={5}>
                    No enrollments yet — enroll a student below.
                  </td>
                </tr>
              ) : filteredEnrollments.length === 0 ? (
                <tr>
                  <td className="td text-muted-foreground" colSpan={5}>
                    No enrollments match the current filter.
                  </td>
                </tr>
              ) : (
                filteredEnrollments.map((e) => {
                  const isCurrent = Boolean(
                    currentSemesterId && e.section_subject?.semester_id === currentSemesterId,
                  );
                  const programSet = formatStudentProgramSet(e.student);
                  return (
                    <tr key={e.id} className="border-b border-subtle">
                      <td className="td">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">
                            {e.student?.full_name ?? '—'}
                          </span>
                          {e.student?.student_no && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                              ({e.student.student_no})
                            </span>
                          )}
                          <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                            {programSet}
                          </span>
                        </div>
                      </td>
                      <td className="td">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            {e.section_subject?.semester?.academic_year} {e.section_subject?.semester?.term}
                          </span>
                          <SemesterBadge isCurrent={isCurrent} />
                        </div>
                      </td>
                      <td className="td">
                        {e.section_subject?.subject?.code} ·{' '}
                        {e.section_subject?.section?.program?.code
                          ? `${e.section_subject.section.program.code} ${e.section_subject.section.year_level}-${e.section_subject.section.name}`
                          : e.section_subject?.section?.name}
                      </td>
                      <td className="td">{e.section_subject?.faculty?.full_name ?? '—'}</td>
                      <td className="td">
                        <AdminDeleteButton table="enrollments" id={e.id} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Fast Batch Enrollment Form */}
      <div className="card space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Enroll students in subjects
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Filter by program, year, or set, then check multiple students and classes to enroll in one click.
            </p>
          </div>
          {selectedSemester && <SemesterBadge isCurrent={selectedSemester.is_current} />}
        </div>

        {students.length === 0 || assigns.length === 0 ? (
          <p className="text-xs text-zinc-600">
            {students.length === 0
              ? 'No student accounts are registered yet.'
              : 'No class assignments exist yet. '}
            {assigns.length === 0 && (
              <Link href="/admin?tab=assignments" className="font-semibold text-primary hover:underline">
                Create a class assignment first.
              </Link>
            )}
          </p>
        ) : (
          <form action={formAction} className="space-y-4">
            {/* Hidden batch inputs */}
            {[...selectedStudentIds].map((id) => (
              <input key={`stu-${id}`} type="hidden" name="student_ids" value={id} />
            ))}
            {[...selectedClassIds].map((id) => (
              <input key={`cls-${id}`} type="hidden" name="section_subject_ids" value={id} />
            ))}

            {/* Filter bar */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="label" htmlFor="enr-semester">Semester</label>
                <SoftSelect
                  id="enr-semester"
                  value={semesterId}
                  onValueChange={(val) => {
                    setSemesterId(val);
                    setSelectedClassIds(new Set());
                  }}
                  options={semesters.map((s) => ({
                    value: s.id,
                    label: `${s.academic_year} ${s.term} · ${s.is_current ? 'Current' : 'Not current'}`,
                  }))}
                />
              </div>
              <div>
                <label className="label" htmlFor="enr-program">Program</label>
                <SoftSelect
                  id="enr-program"
                  value={programId}
                  onValueChange={handleProgramChange}
                  options={[
                    { value: '', label: 'All programs' },
                    ...programs.map((p) => {
                      const stu = counts.stuByProg.get(p.id) ?? 0;
                      const cls = counts.clsByProg.get(p.id) ?? 0;
                      const detail = [
                        stu > 0 ? `${stu} stu` : '',
                        cls > 0 ? `${cls} cls` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return {
                        value: p.id,
                        label: detail ? `${p.code} — ${p.name} (${detail})` : `${p.code} — ${p.name}`,
                      };
                    }),
                  ]}
                />
              </div>
              <div>
                <label className="label" htmlFor="enr-year">Year level</label>
                <SoftSelect
                  id="enr-year"
                  value={yearLevel}
                  onValueChange={handleYearChange}
                  options={YEAR_OPTIONS}
                />
              </div>
              <div>
                <label className="label" htmlFor="enr-set">Set</label>
                <SoftSelect
                  id="enr-set"
                  value={sectionId}
                  onValueChange={handleSetChange}
                  options={[
                    { value: '', label: 'All sets' },
                    ...scopedSections.map((sec) => {
                      const name = sec.program?.code
                        ? `${sec.program.code} ${sec.year_level}-${sec.name}`
                        : `${sec.year_level}-${sec.name}`;
                      const stu = counts.stuBySec.get(sec.id) ?? 0;
                      const cls = counts.clsBySec.get(sec.id) ?? 0;
                      const detail = [
                        stu > 0 ? `${stu} stu` : '',
                        cls > 0 ? `${cls} cls` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return {
                        value: sec.id,
                        label: detail ? `${name} (${detail})` : name,
                      };
                    }),
                  ]}
                />
              </div>
            </div>

            {selectedSemester && !selectedSemester.is_current && (
              <p
                role="note"
                className="rounded-xl border border-tint-gold-border bg-tint-gold px-3 py-2 text-xs font-medium text-gold-text"
              >
                Selected semester ({selectedSemester.academic_year} {selectedSemester.term}) is Not current.
              </p>
            )}

            {/* Two-column multi-select checklists */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Students checklist */}
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    1. Students ({selectedStudentIds.size} selected of {filteredStudents.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllVisibleStudents}
                      disabled={filteredStudents.length === 0}
                      className="min-h-11 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedStudentIds(new Set())}
                      disabled={selectedStudentIds.size === 0}
                      className="min-h-11 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="enr-student-search" className="sr-only">
                    Search students by name, ID, or program
                  </label>
                  <input
                    id="enr-student-search"
                    type="search"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Filter students by name, ID, or course..."
                    className="input min-h-11 bg-card text-xs"
                  />
                </div>

                <div className="max-h-72 overflow-y-auto rounded-xl border border-border bg-card divide-y divide-border">
                  {filteredStudents.length === 0 ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      No students match this filter.
                    </p>
                  ) : (
                    filteredStudents.map((s) => {
                      const checked = selectedStudentIds.has(s.id);
                      const progSet = formatStudentProgramSet(s);
                      const hasSet = progSet !== 'No set assigned';
                      return (
                        <label
                          key={s.id}
                          className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                            checked ? 'bg-tint-maroon/60' : 'hover:bg-muted/60'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStudent(s.id)}
                              className="h-4 w-4 shrink-0 accent-primary"
                            />
                            <span className="truncate font-medium text-foreground">
                              {s.full_name}
                              {s.student_no ? (
                                <span className="ml-1 font-normal text-muted-foreground tabular-nums">
                                  ({s.student_no})
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              hasSet
                                ? 'border-border bg-muted text-foreground'
                                : 'border-border bg-card text-muted-foreground'
                            }`}
                          >
                            {progSet}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Classes checklist */}
              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    2. Classes ({selectedClassIds.size} selected of {filteredClasses.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllVisibleClasses}
                      disabled={filteredClasses.length === 0}
                      className="min-h-11 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedClassIds(new Set())}
                      disabled={selectedClassIds.size === 0}
                      className="min-h-11 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="enr-class-search" className="sr-only">
                    Filter classes by subject, set, or faculty
                  </label>
                  <input
                    id="enr-class-search"
                    type="search"
                    value={classQuery}
                    onChange={(e) => setClassQuery(e.target.value)}
                    placeholder="Filter classes by subject, set, or faculty..."
                    className="input min-h-11 bg-card text-xs"
                  />
                </div>

                {(programId || yearLevel || sectionId) && (
                  <label className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={matchStudentFilter}
                      onChange={(e) => setMatchStudentFilter(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-primary"
                    />
                    Only show classes matching student Program / Year / Set filter
                  </label>
                )}

                <div className="max-h-72 overflow-y-auto rounded-xl border border-border bg-card divide-y divide-border">
                  {filteredClasses.length === 0 ? (
                    <div className="p-4 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">
                        {matchStudentFilter
                          ? 'No classes match the selected Program / Year / Set filter in this semester.'
                          : 'No classes match the selected semester and search.'}
                      </p>
                      {matchStudentFilter && (
                        <button
                          type="button"
                          onClick={() => setMatchStudentFilter(false)}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Show all classes in this semester
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredClasses.map((a) => {
                      const checked = selectedClassIds.has(a.id);
                      const isCur = Boolean(currentSemesterId && a.semester_id === currentSemesterId);
                      const secLabel = a.section?.program?.code
                        ? `${a.section.program.code} ${a.section.year_level}-${a.section.name}`
                        : a.section
                          ? `${a.section.year_level}-${a.section.name}`
                          : '';
                      let enrolledCount = 0;
                      if (studentCount > 0) {
                        for (const sid of selectedStudentIds) {
                          if (existingPairs.has(`${sid}:${a.id}`)) enrolledCount++;
                        }
                      }
                      return (
                        <label
                          key={a.id}
                          className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                            checked ? 'bg-tint-maroon/60' : 'hover:bg-muted/60'
                          }`}
                        >
                          <span className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleClass(a.id)}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-foreground">
                                {a.subject?.code ?? '—'} · {a.subject?.name ?? ''}
                              </span>
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {[secLabel, a.faculty?.full_name].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {studentCount > 0 && enrolledCount === studentCount && (
                              <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                Already enrolled
                              </span>
                            )}
                            {studentCount > 0 && enrolledCount > 0 && enrolledCount < studentCount && (
                              <span className="rounded-md border border-tint-gold-border bg-tint-gold px-2 py-0.5 text-[10px] font-medium text-gold-text">
                                {enrolledCount}/{studentCount} enrolled
                              </span>
                            )}
                            <SemesterBadge isCurrent={isCur} />
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-muted-foreground">
                {sections.length} sets · {assigns.length} classes · {students.length} registered students
              </p>
              <button
                type="submit"
                disabled={pending || studentCount === 0 || classCount === 0}
                className="btn min-h-11 inline-flex items-center justify-center gap-1.5"
              >
                <ButtonContent busy={pending} busyLabel="Enrolling…">
                  {studentCount === 0 || classCount === 0
                    ? 'Select students and classes'
                    : `Enroll ${studentCount} student${studentCount === 1 ? '' : 's'} in ${classCount} class${classCount === 1 ? '' : 'es'}`}
                </ButtonContent>
              </button>
            </div>

            {state?.error && (
              <p role="alert" className="text-sm text-destructive">
                {state.error}
              </p>
            )}
            {state?.ok && !pending && (
              <p role="status" className="text-xs font-medium text-positive">
                {state.message ?? 'Enrolled.'}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
