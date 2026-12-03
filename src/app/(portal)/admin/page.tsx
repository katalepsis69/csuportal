import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getSemesters, getSentimentDictionary } from '@/lib/cache';
import { requireRole } from '@/lib/auth';
import {
  createEnrollment,
  createProgram,
  createQuestion,
  createSection,
  createSubject,
  importAssignmentsCsv,
  importEnrollmentsCsv,
  setCurrentSemester,
  togglePeriod,
} from '@/lib/actions/admin';
import type { DeanCommentQueueRow, Semester, SentimentDictionary } from '@/lib/types';
import { semesterIsOpen } from '@/lib/types';
import { StaffScaffold, IconUsersLine, IconBookLine, IconGearLine, IconChartLine } from '@/components/dashboard/StaffScaffold';
import { AddSemesterForm } from '@/components/dashboard/AddSemesterForm';
import {
  AdminAssignmentsTable,
  AssignFacultyForm,
  type AssignmentRowItem,
} from '@/components/dashboard/AdminAssignmentsTable';
import {
  AdminProgramsTable,
  AdminQuestionsTable,
  AdminSectionsTable,
  AdminSubjectsTable,
} from '@/components/dashboard/AdminCatalogTables';
import { AdminCsvImportCard } from '@/components/dashboard/AdminCsvImportCard';
import { AdminUsersTable, type UserRow } from '@/components/dashboard/AdminUsersTable';
import { SentimentDictionaryCard } from '@/components/dashboard/SentimentDictionaryCard';
import { StaffProvisionCard } from '@/components/dashboard/StaffProvisionCard';
import { AdminDeleteButton, AdminForm } from '@/components/AdminForm';
import { DbNotice } from '@/components/DbNotice';
import { SoftSelect } from '@/components/SoftSelect';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'users', label: 'Users & Accounts' },
  { key: 'semesters', label: 'Semesters / Period' },
  { key: 'programs', label: 'Programs' },
  { key: 'sections', label: 'Sets' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'questions', label: 'Questions' },
  { key: 'enrollments', label: 'Enrollments' },
  { key: 'sentiment', label: 'Sentiment Dictionary' },
] as const;

const CURRICULUM_TABS = TABS.filter((t) => t.key !== 'users' && t.key !== 'semesters');

type Tab = (typeof TABS)[number]['key'];

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const tab: Tab = (typeof sp.tab === 'string' && TABS.some((t) => t.key === sp.tab)
    ? sp.tab
    : 'users') as Tab;

  const supabase = await createClient();
  const needSections = tab === 'users' || tab === 'sections' || tab === 'assignments' || tab === 'enrollments';
  const needPrograms = tab === 'users' || tab === 'programs' || tab === 'sections' || tab === 'subjects';
  const needSubjects = tab === 'users' || tab === 'subjects' || tab === 'assignments';
  const needAssignments = tab === 'users' || tab === 'assignments' || tab === 'enrollments';

  const [
    _profile,
    { data: allProfiles, error: profilesError },
    { data: semesters, error: semestersError },
    { count: assignmentCount, error: assignCountError },
    programsRes,
    sectionsRes,
    subjectsRes,
    assignmentsRes,
    questionsRes,
    enrollmentsRes,
    sentimentDictRes,
    commentQueueRes,
  ] = await Promise.all([
    requireRole('dean', 'admin'),
    supabase
      .from('profiles')
      .select(
        'id, full_name, role, student_no, program_id, year_level, section_id, avatar_url, created_at, program:programs(code), section:sections(year_level, name)',
      )
      .order('full_name'),
    getSemesters(),
    supabase.from('section_subjects').select('id', { count: 'exact', head: true }),
    needPrograms ? supabase.from('programs').select('*').order('code') : Promise.resolve({ data: null, error: null }),
    needSections
      ? supabase.from('sections').select('*, program:programs(code, name)').order('year_level')
      : Promise.resolve({ data: null, error: null }),
    needSubjects
      ? supabase.from('subjects').select('*, program:programs(code)').order('code')
      : Promise.resolve({ data: null, error: null }),
    needAssignments
      ? supabase
          .from('section_subjects')
          .select(
            '*, semester:semesters(academic_year, term), section:sections(year_level, name, program:programs(code)), subject:subjects(code, name), faculty:profiles(full_name), join_code:class_join_codes(code)',
          )
          .order('id')
      : Promise.resolve({ data: null, error: null }),
    tab === 'questions'
      ? supabase.from('questions').select('*').order('sort_order')
      : Promise.resolve({ data: null, error: null }),
    tab === 'enrollments'
      ? supabase
          .from('enrollments')
          .select(
            'id, student:profiles(full_name, student_no), section_subject:section_subjects(semester_id, semester:semesters(academic_year, term), section:sections(year_level, name, program:programs(code)), subject:subjects(code, name), faculty:profiles(full_name))',
          )
          .order('created_at', { ascending: false })
          .limit(500)
      : Promise.resolve({ data: null, error: null }),
    tab === 'sentiment'
      ? getSentimentDictionary()
      : Promise.resolve({ data: null, error: null }),
    tab === 'sentiment'
      ? supabase.rpc('rpc_dean_comment_queue', { p_semester_id: null })
      : Promise.resolve({ data: null, error: null }),
  ]);
  void _profile;

  const loadError =
    profilesError ??
    semestersError ??
    assignCountError ??
    programsRes.error ??
    sectionsRes.error ??
    subjectsRes.error ??
    assignmentsRes.error ??
    questionsRes.error ??
    enrollmentsRes.error ??
    sentimentDictRes.error ??
    commentQueueRes.error;

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold font-display tracking-tight text-foreground">
          Administration &amp; system setup
        </h1>
        <DbNotice detail={loadError.message} />
      </div>
    );
  }

  const programs = programsRes.data;
  const sections = sectionsRes.data;
  const subjects = subjectsRes.data;
  const assignments = assignmentsRes.data;
  const questions = questionsRes.data;
  const profilesList = (allProfiles ?? []) as unknown as UserRow[];
  const faculty = profilesList.filter((p) => p.role === 'faculty');
  const students = profilesList.filter((p) => p.role === 'student');
  const studentCount = students.length;
  const facultyCount = faculty.length;
  const sems = (semesters ?? []) as unknown as Semester[];
  const currentSem = sems.find((s) => s.is_current) ?? null;
  const secs = (sections ?? []) as unknown as {
    id: string;
    program_id: string;
    name: string;
    year_level: number;
    program: { code: string; name: string };
  }[];
  const assigns = ((assignments ?? []) as unknown as AssignmentRowItem[]).slice().sort((a, b) => {
    const semA = `${a.semester?.academic_year ?? ''} ${a.semester?.term ?? ''}`;
    const semB = `${b.semester?.academic_year ?? ''} ${b.semester?.term ?? ''}`;
    if (semA !== semB) return semB.localeCompare(semA);
    const secA = `${a.section?.program?.code ?? ''} ${a.section?.year_level ?? ''}-${a.section?.name ?? ''}`;
    const secB = `${b.section?.program?.code ?? ''} ${b.section?.year_level ?? ''}-${b.section?.name ?? ''}`;
    if (secA !== secB) return secA.localeCompare(secB);
    return (a.subject?.code ?? '').localeCompare(b.subject?.code ?? '');
  });
  const subjectsList = (subjects ?? []) as unknown as {
    id: string;
    code: string;
    name: string;
    program_id?: string | null;
    year_level?: number | null;
    program?: { code: string } | null;
  }[];
  const enrollmentsList = (enrollmentsRes.data ?? []) as unknown as {
    id: string;
    student: { full_name: string; student_no: string | null } | null;
    section_subject: {
      semester_id: string;
      semester: { academic_year: string; term: string } | null;
      section: { year_level: number; name: string; program: { code: string } | null } | null;
      subject: { code: string; name: string } | null;
      faculty: { full_name: string } | null;
    } | null;
  }[];
  const totalAssignments = assignmentCount ?? assigns.length;

  const adminMetrics = [
    {
      label: 'Total accounts',
      value: String(profilesList.length),
      sublabel: 'Profiles in the directory',
      color: 'var(--primary)',
      icon: <IconUsersLine className="h-4 w-4" />,
    },
    {
      label: 'Students',
      value: String(studentCount),
      sublabel: 'Can submit evaluations',
      color: 'var(--positive)',
      icon: <IconBookLine className="h-4 w-4" />,
    },
    {
      label: 'Faculty',
      value: String(facultyCount),
      sublabel: `${totalAssignments} class assignment${totalAssignments === 1 ? '' : 's'}`,
      color: 'var(--gold)',
      icon: <IconChartLine className="h-4 w-4" />,
    },
    {
      label: 'Open semester',
      value: sems.filter((s) => semesterIsOpen(s)).length ? 'Yes' : 'No',
      sublabel: `${sems.length} semester${sems.length === 1 ? '' : 's'} on record`,
      color: 'var(--slate-text)',
      icon: <IconGearLine className="h-4 w-4" />,
    },
  ];

  const currentTabLabel = TABS.find((t) => t.key === tab)?.label ?? 'College Setup';
  const inCurriculum = CURRICULUM_TABS.some((t) => t.key === tab);

  return (
    <StaffScaffold
      breadcrumb={['CSU CETC Portal', 'College Setup', currentTabLabel]}
      title="College Setup & Directory"
      subtitle="Manage user accounts, faculty assignments, curriculum structure, and evaluation periods."
      metrics={adminMetrics}
    >
      <div className="space-y-4">
        {/* Curriculum & Setup sub-tabs (shown only when inside Curriculum & Setup) */}
        {inCurriculum && (
          <div className="flex flex-wrap items-center gap-2 p-2.5 sm:p-3 border border-border bg-card rounded-2xl">
            {CURRICULUM_TABS.map((t) => (
              <Link
                key={t.key}
                href={`/admin?tab=${t.key}`}
                className={`inline-flex min-h-11 items-center rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  t.key === tab
                    ? 'bg-primary text-primary-foreground border border-primary/30'
                    : 'text-zinc-600 hover:text-foreground hover:bg-muted'
                }`}
              >
                {t.label}
              </Link>
            ))}
          </div>
        )}

        {/* Tab 1: Users Directory + Staff Provisioning */}
        {tab === 'users' && (
          <div className="space-y-4">
            <StaffProvisionCard
              programs={(programs ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name }))}
              sections={secs}
              subjects={subjectsList}
              currentSemester={
                currentSem
                  ? { id: currentSem.id, academic_year: currentSem.academic_year, term: currentSem.term }
                  : null
              }
              existingLoads={assigns.map((a) => ({
                semester_id: a.semester_id,
                section_id: a.section_id,
                subject_id: a.subject_id,
                faculty: a.faculty,
              }))}
            />

            <AdminUsersTable
              users={profilesList}
              programs={(programs ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name }))}
              sections={secs}
              subjects={subjectsList}
              currentSemesterId={currentSem?.id ?? null}
              currentLoads={assigns.map((a) => ({
                semester_id: a.semester_id,
                section_id: a.section_id,
                subject_id: a.subject_id,
                faculty_id: a.faculty_id,
                faculty: a.faculty,
              }))}
              currentUserId={_profile.id}
            />
          </div>
        )}

        {/* Tab 2: Semesters / Period */}
        {tab === 'semesters' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Semesters &amp; evaluation period</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    A semester can be active for classes and enrollments while evaluations stay closed. Use Force end sem to open evaluations immediately.
                  </p>
                </div>
              </div>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">AY</th>
                    <th className="th">Term</th>
                    <th className="th">Status</th>
                    <th className="th">Eval window</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sems.length === 0 ? (
                    <tr>
                      <td className="td text-muted-foreground" colSpan={5}>
                        No semesters yet — add one below.
                      </td>
                    </tr>
                  ) : (
                    [...sems]
                      .sort((a, b) => Number(b.is_current) - Number(a.is_current))
                      .map((s) => (
                      <tr
                        key={s.id}
                        className={`border-b border-subtle ${s.is_current ? 'bg-tint-maroon/40' : ''}`}
                      >
                        <td className="td font-medium">{s.academic_year}</td>
                        <td className="td">{s.term}</td>
                        <td className="td">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {s.is_current && <span className="badge-brand">Current</span>}
                            {semesterIsOpen(s) ? (
                              <span className="badge-positive">Eval open</span>
                            ) : (
                              <span className="badge-gold">Eval closed</span>
                            )}
                            {s.manual_override === 'open' && (
                              <span className="text-[11px] text-muted-foreground">Forced</span>
                            )}
                          </div>
                        </td>
                        <td className="td text-xs text-cream-muted">
                          {s.opens_at
                            ? new Date(s.opens_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })
                            : '—'}{' '}
                          →{' '}
                          {s.closes_at
                            ? new Date(s.closes_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })
                            : '—'}
                        </td>
                        <td className="td">
                          <div className="flex flex-wrap items-center gap-2">
                            {!s.is_current && (
                              <AdminForm action={setCurrentSemester} showSuccess={false}>
                                <input type="hidden" name="id" value={s.id} />
                                <button type="submit" className="btn-outline min-h-11 px-3 py-1.5 text-xs">
                                  Set current
                                </button>
                              </AdminForm>
                            )}
                            <AdminForm action={togglePeriod} showSuccess={false}>
                              <input type="hidden" name="id" value={s.id} />
                              <input type="hidden" name="open" value={(!semesterIsOpen(s)).toString()} />
                              <button
                                type="submit"
                                className={`${s.is_current ? 'btn' : 'btn-outline'} min-h-11 px-3 py-1.5 text-xs`}
                              >
                                {semesterIsOpen(s) ? 'Close eval' : 'Force end sem (Open eval)'}
                              </button>
                            </AdminForm>
                            {s.manual_override !== null && s.opens_at && s.closes_at && (
                              <AdminForm action={togglePeriod} showSuccess={false}>
                                <input type="hidden" name="id" value={s.id} />
                                <input type="hidden" name="open" value="auto" />
                                <button type="submit" className="btn-outline min-h-11 px-3 py-1.5 text-xs">
                                  Use schedule
                                </button>
                              </AdminForm>
                            )}
                            <AdminDeleteButton table="semesters" id={s.id} />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="card">
              <h2 className="mb-1 text-sm font-semibold">Add semester</h2>
              <p className="mb-3 text-xs text-muted-foreground">
                New semesters start with evaluations closed. Pick &ldquo;Closed until opened&rdquo; to open later via Force end sem, or choose a quick schedule.
              </p>
              <AddSemesterForm
                academicYears={(() => {
                  const y = Number(
                    new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Manila' }).format(
                      new Date(),
                    ),
                  );
                  return Array.from({ length: 6 }, (_, i) => `${y - 1 + i}-${y + i}`);
                })()}
                defaultAcademicYear={(() => {
                  const y = Number(
                    new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Manila' }).format(
                      new Date(),
                    ),
                  );
                  return `${y}-${y + 1}`;
                })()}
              />
            </div>
          </div>
        )}

        {/* Tab 3: Programs */}
        {tab === 'programs' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Programs</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Code</th>
                    <th className="th">Name</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(programs ?? []).length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={3}>No programs yet — add one below.</td></tr>
                  ) : (
                    <AdminProgramsTable programs={programs ?? []} />
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add program</h2>
              <AdminForm action={createProgram} className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="label" htmlFor="prog-code">Code</label>
                  <input id="prog-code" name="code" placeholder="BSIT" className="input min-h-11 w-28 uppercase" required />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="label" htmlFor="prog-name">Program name</label>
                  <input id="prog-name" name="name" placeholder="BS Information Technology" className="input min-h-11" required />
                </div>
                <button type="submit" className="btn min-h-11">Add program</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 4: Sets */}
        {tab === 'sections' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Sets</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Program</th>
                    <th className="th">Year</th>
                    <th className="th">Set</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {secs.length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={4}>No sets yet — add one below.</td></tr>
                  ) : (
                    <AdminSectionsTable sections={secs} programs={programs ?? []} />
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add set</h2>
              {(programs ?? []).length === 0 ? (
                <p className="text-xs text-zinc-600">
                  Add a degree program in{' '}
                  <Link href="/admin?tab=programs" className="font-semibold text-primary hover:underline">
                    Programs
                  </Link>{' '}
                  before creating sets.
                </p>
              ) : (
                <AdminForm action={createSection} className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="label" htmlFor="sec-program">Program</label>
                    <SoftSelect
                      id="sec-program"
                      name="program_id"
                      options={(programs ?? []).map((p) => ({ value: p.id, label: p.code }))}
                      className="w-48"
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="sec-year">Year level</label>
                    <input id="sec-year" name="year_level" type="number" min={1} max={5} defaultValue={1} className="input min-h-11 w-24" required />
                  </div>
                  <div>
                    <label className="label" htmlFor="sec-name">Set</label>
                    <SoftSelect
                      id="sec-name"
                      name="name"
                      defaultValue="A"
                      options={[
                        { value: 'A', label: 'Set A' },
                        { value: 'B', label: 'Set B' },
                        { value: 'C', label: 'Set C' },
                      ]}
                      className="w-32"
                      required
                    />
                  </div>
                  <button type="submit" className="btn min-h-11">Add set</button>
                </AdminForm>
              )}
            </div>
          </div>
        )}

        {/* Tab 5: Subjects */}
        {tab === 'subjects' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Subjects</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Code</th>
                    <th className="th">Program</th>
                    <th className="th">Year</th>
                    <th className="th">Name</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectsList.length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={5}>No subjects yet — add one below.</td></tr>
                  ) : (
                    <AdminSubjectsTable subjects={subjectsList} programs={programs ?? []} />
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add subject</h2>
              <AdminForm action={createSubject} className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="label" htmlFor="sub-code">Code</label>
                  <input id="sub-code" name="code" placeholder="CS101" className="input min-h-11 w-28 uppercase" required />
                </div>
                <div>
                  <label className="label" htmlFor="sub-program">Program</label>
                  <SoftSelect
                    id="sub-program"
                    name="program_id"
                    defaultValue=""
                    options={[
                      { value: '', label: 'Shared / Any' },
                      ...(programs ?? []).map((p) => ({ value: p.id, label: p.code })),
                    ]}
                    className="w-40"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="sub-year">Year</label>
                  <SoftSelect
                    id="sub-year"
                    name="year_level"
                    defaultValue=""
                    options={[
                      { value: '', label: 'All' },
                      { value: '1', label: '1st Year' },
                      { value: '2', label: '2nd Year' },
                      { value: '3', label: '3rd Year' },
                      { value: '4', label: '4th Year' },
                    ]}
                    className="w-28"
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="label" htmlFor="sub-name">Subject title</label>
                  <input id="sub-name" name="name" placeholder="Discrete Structures" className="input min-h-11" required />
                </div>
                <button type="submit" className="btn min-h-11">Add subject</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 6: Assignments */}
        {tab === 'assignments' && (
          <div className="space-y-4">
            {assigns.length === 0 ? (
              <div className="card overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr className="border-b border-subtle">
                      <th className="th">Semester</th>
                      <th className="th">Set</th>
                      <th className="th">Subject</th>
                      <th className="th">Faculty</th>
                      <th className="th">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td className="td text-muted-foreground" colSpan={5}>No class assignments yet — assign one below.</td></tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <AdminAssignmentsTable
                assignments={assigns}
                semesters={sems.map((s) => ({
                  id: s.id,
                  academic_year: s.academic_year,
                  term: s.term,
                  is_current: s.is_current,
                }))}
                sections={secs}
                subjects={subjectsList}
                faculty={faculty.map((f) => {
                  const prog = Array.isArray(f.program) ? f.program[0] : f.program;
                  return {
                    id: f.id,
                    full_name: f.full_name,
                    program_id: f.program_id ?? null,
                    program_code: prog?.code ?? null,
                  };
                })}
              />
            )}
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Assign faculty to subject</h2>
              {sems.length === 0 || secs.length === 0 || subjectsList.length === 0 || faculty.length === 0 ? (
                <p className="text-xs text-zinc-600">
                  Make sure at least one{' '}
                  <Link href="/admin?tab=semesters" className="font-semibold text-primary hover:underline">semester</Link>,{' '}
                  <Link href="/admin?tab=sections" className="font-semibold text-primary hover:underline">set</Link>,{' '}
                  <Link href="/admin?tab=subjects" className="font-semibold text-primary hover:underline">subject</Link>, and faculty account exist before creating a class assignment.
                </p>
              ) : (
                <AssignFacultyForm
                  semesters={sems.map((s) => ({
                    id: s.id,
                    academic_year: s.academic_year,
                    term: s.term,
                    is_current: s.is_current,
                  }))}
                  currentSemesterId={currentSem?.id ?? null}
                  sections={secs}
                  subjects={subjectsList}
                  faculty={faculty.map((f) => {
                    const prog = Array.isArray(f.program) ? f.program[0] : f.program;
                    return {
                      id: f.id,
                      full_name: f.full_name,
                      program_id: f.program_id ?? null,
                      program_code: prog?.code ?? null,
                    };
                  })}
                />
              )}
            </div>
            <AdminCsvImportCard
              title="Bulk import assignments (CSV)"
              description="Columns: section, subject_code, faculty (name or email), and optional semester (defaults to current semester)."
              example={'section,subject_code,faculty\nBSCS 4-A,CS401,Dr. Sheldon mohammad\nBSCS 4-A,CS402,Dr. Sheldon mohammad'}
              action={importAssignmentsCsv}
              inputId="csv-assignments"
            />
          </div>
        )}

        {/* Tab 7: Questions */}
        {tab === 'questions' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Evaluation questions</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">#</th>
                    <th className="th">Category</th>
                    <th className="th">Question</th>
                    <th className="th">Active</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(questions ?? []).length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={5}>No questions yet — add one below.</td></tr>
                  ) : (
                    <AdminQuestionsTable questions={questions ?? []} />
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add question</h2>
              <AdminForm action={createQuestion} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
                <div>
                  <label className="label" htmlFor="q-category">Category</label>
                  <input id="q-category" name="category" className="input min-h-11" placeholder="Teaching" required />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="q-text">Question</label>
                  <input id="q-text" name="text" className="input min-h-11" placeholder="Explains lessons clearly" required />
                </div>
                <div className="flex items-end gap-2">
                  <div>
                    <label className="label" htmlFor="q-order">Order</label>
                    <input id="q-order" name="sort_order" type="number" className="input min-h-11 w-20" defaultValue={10} />
                  </div>
                  <button type="submit" className="btn min-h-11">Add question</button>
                </div>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 8: Enrollments */}
        {tab === 'enrollments' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Enrollments</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Student</th>
                    <th className="th">Semester</th>
                    <th className="th">Class</th>
                    <th className="th">Faculty</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollmentsList.length === 0 ? (
                    <tr>
                      <td className="td text-muted-foreground" colSpan={5}>
                        No enrollments yet — enroll a student below.
                      </td>
                    </tr>
                  ) : (
                    enrollmentsList.map((e) => (
                      <tr key={e.id} className="border-b border-subtle">
                        <td className="td font-medium">
                          {e.student?.full_name ?? '—'}{' '}
                          {e.student?.student_no ? (
                            <span className="text-xs text-muted-foreground">({e.student.student_no})</span>
                          ) : null}
                        </td>
                        <td className="td">
                          {e.section_subject?.semester?.academic_year} {e.section_subject?.semester?.term}
                          {currentSem && e.section_subject?.semester_id !== currentSem.id && (
                            <span className="ml-1.5 text-[11px] font-medium text-gold-text">
                              (Not current)
                            </span>
                          )}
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Enroll student in subject</h2>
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
                <AdminForm action={createEnrollment} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="label" htmlFor="enr-student">Student</label>
                    <SoftSelect
                      id="enr-student"
                      name="student_id"
                      options={students.map((s) => ({
                        value: s.id,
                        label: `${s.full_name}${s.student_no ? ` (${s.student_no})` : ''}`,
                      }))}
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="enr-class">Class (semester · set · subject · faculty)</label>
                    <SoftSelect
                      id="enr-class"
                      name="section_subject_id"
                      defaultValue={assigns.find((a) => a.semester_id === currentSem?.id)?.id ?? ''}
                      options={assigns.map((a) => {
                        const secText = a.section?.program?.code
                          ? `${a.section.program.code} ${a.section.year_level}-${a.section.name}`
                          : (a.section?.name ?? '');
                        return {
                          value: a.id,
                          label: `${a.semester?.academic_year ?? ''} ${a.semester?.term ?? ''}${
                            a.semester_id === currentSem?.id ? ' (Current)' : ' (Not current)'
                          } · ${secText} · ${a.subject?.code ?? ''} · ${a.faculty?.full_name ?? ''}`,
                        };
                      })}
                      required
                    />
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className="btn min-h-11">Enroll</button>
                  </div>
                </AdminForm>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                {secs.length} sets · {assigns.length} classes · {students.length} registered students
              </p>
            </div>
            <AdminCsvImportCard
              title="Bulk import enrollments (CSV)"
              description="Columns: student_id_or_name, section, subject_code, and optional semester (defaults to current semester)."
              example={'student_id,section,subject_code\n2350086,BSCS 4-A,CS401\n2350281,BSCS 4-A,CS401'}
              action={importEnrollmentsCsv}
              inputId="csv-enrollments"
            />
          </div>
        )}

        {/* Sentiment Dictionary & Comment Review */}
        {tab === 'sentiment' && (
          <SentimentDictionaryCard
            initialDictionary={(sentimentDictRes.data ?? { languages: [], terms: [] }) as SentimentDictionary}
            queueComments={(commentQueueRes.data ?? []) as DeanCommentQueueRow[]}
          />
        )}
      </div>
    </StaffScaffold>
  );
}
