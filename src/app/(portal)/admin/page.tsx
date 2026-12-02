import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getSemesters } from '@/lib/cache';
import { requireRole } from '@/lib/auth';
import {
  createAssignment,
  createEnrollment,
  createProgram,
  createQuestion,
  createSection,
  createSemester,
  createStaffAccount,
  createSubject,
  setCurrentSemester,
  togglePeriod,
  toggleQuestion,
} from '@/lib/actions/admin';
import type { Semester } from '@/lib/types';
import { semesterIsOpen } from '@/lib/types';
import { StaffScaffold, IconUsersLine, IconBookLine, IconGearLine, IconChartLine } from '@/components/dashboard/StaffScaffold';
import { AdminUsersTable, type UserRow } from '@/components/dashboard/AdminUsersTable';
import { AdminDeleteButton, AdminForm } from '@/components/AdminForm';
import { DbNotice } from '@/components/DbNotice';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'users', label: 'Users & Accounts' },
  { key: 'semesters', label: 'Semesters / Period' },
  { key: 'programs', label: 'Programs' },
  { key: 'sections', label: 'Sections' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'questions', label: 'Questions' },
  { key: 'enrollments', label: 'Enrollments' },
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
  const needPrograms = tab === 'users' || tab === 'programs' || tab === 'sections';
  const needSubjects = tab === 'users' || tab === 'subjects' || tab === 'assignments';
  const needAssignments = tab === 'assignments' || tab === 'enrollments';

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
  ] = await Promise.all([
    requireRole('dean', 'admin'),
    supabase
      .from('profiles')
      .select('id, full_name, role, student_no, program_id, avatar_url, created_at, program:programs(code)')
      .order('full_name'),
    getSemesters(),
    supabase.from('section_subjects').select('id', { count: 'exact', head: true }),
    needPrograms ? supabase.from('programs').select('*').order('code') : Promise.resolve({ data: null, error: null }),
    needSections
      ? supabase.from('sections').select('*, program:programs(code, name)').order('year_level')
      : Promise.resolve({ data: null, error: null }),
    needSubjects ? supabase.from('subjects').select('*').order('code') : Promise.resolve({ data: null, error: null }),
    needAssignments
      ? supabase
          .from('section_subjects')
          .select(
            '*, semester:semesters(academic_year, term), section:sections(name), subject:subjects(code, name), faculty:profiles(full_name)',
          )
          .order('created_at')
      : Promise.resolve({ data: null, error: null }),
    tab === 'questions'
      ? supabase.from('questions').select('*').order('sort_order')
      : Promise.resolve({ data: null, error: null }),
    tab === 'enrollments'
      ? supabase
          .from('enrollments')
          .select(
            'id, student:profiles(full_name, student_no), section_subject:section_subjects(semester:semesters(academic_year, term), section:sections(name), subject:subjects(code, name), faculty:profiles(full_name))',
          )
          .order('created_at', { ascending: false })
          .limit(500)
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
    enrollmentsRes.error;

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
    name: string;
    year_level: number;
    program: { code: string; name: string };
  }[];
  const assigns = (assignments ?? []) as unknown as {
    id: string;
    semester: { academic_year: string; term: string } | null;
    section: { name: string } | null;
    subject: { code: string; name: string } | null;
    faculty: { full_name: string } | null;
  }[];
  const enrollmentsList = (enrollmentsRes.data ?? []) as unknown as {
    id: string;
    student: { full_name: string; student_no: string | null } | null;
    section_subject: {
      semester: { academic_year: string; term: string } | null;
      section: { name: string } | null;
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
            <div className="card space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Provision staff account</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Create faculty or dean accounts. Staff sign in under the Faculty &amp; Staff tab with their email and password.
                </p>
              </div>
              <AdminForm
                action={createStaffAccount}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
              >
                <div>
                  <label htmlFor="staff-name" className="label">Full name</label>
                  <input
                    id="staff-name"
                    name="full_name"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g. Dr. Elena Reyes"
                    className="input min-h-11"
                  />
                </div>
                <div>
                  <label htmlFor="staff-email" className="label">Email</label>
                  <input
                    id="staff-email"
                    name="email"
                    type="email"
                    required
                    placeholder="faculty@gmail.com"
                    className="input min-h-11"
                  />
                </div>
                <div>
                  <label htmlFor="staff-role" className="label">Role</label>
                  <select id="staff-role" name="role" defaultValue="faculty" className="input min-h-11">
                    <option value="faculty">Faculty</option>
                    <option value="dean">Dean</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="staff-program" className="label">Designated program / course</label>
                  <select id="staff-program" name="program_id" defaultValue="" className="input min-h-11">
                    <option value="">None / College-wide</option>
                    {(programs ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="staff-password" className="label">Temporary password</label>
                  <input
                    id="staff-password"
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="At least 8 characters"
                    className="input min-h-11"
                  />
                </div>

                {currentSem && secs.length > 0 && (subjects ?? []).length > 0 && (
                  <>
                    <input type="hidden" name="semester_id" value={currentSem.id} />
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label htmlFor="staff-section" className="label">
                        Initial class section (optional · {currentSem.academic_year} {currentSem.term})
                      </label>
                      <select id="staff-section" name="section_id" defaultValue="" className="input min-h-11">
                        <option value="">Assign later</option>
                        {secs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.program?.code} {s.year_level}-{s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label htmlFor="staff-subject" className="label">Initial subject (optional · Faculty only)</label>
                      <select id="staff-subject" name="subject_id" defaultValue="" className="input min-h-11">
                        <option value="">Assign later</option>
                        {(subjects ?? []).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">
                    Extra classes or subjects can also be added anytime under Curriculum &amp; Setup → Assignments.
                  </span>
                  <button type="submit" className="btn min-h-11 px-4 py-2 text-xs">
                    Create staff account
                  </button>
                </div>
              </AdminForm>
            </div>

            <AdminUsersTable
              users={profilesList}
              programs={(programs ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name }))}
              currentUserId={_profile.id}
            />
          </div>
        )}

        {/* Tab 2: Semesters / Period */}
        {tab === 'semesters' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Semesters</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">AY</th>
                    <th className="th">Term</th>
                    <th className="th">Status</th>
                    <th className="th">Window</th>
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
                    sems.map((s) => (
                      <tr key={s.id} className="border-b border-subtle">
                        <td className="td font-medium">{s.academic_year}</td>
                        <td className="td">{s.term}</td>
                        <td className="td">
                          {s.is_current && <span className="badge-brand mr-2">Current</span>}
                          {semesterIsOpen(s) ? <span className="badge-positive">Open</span> : <span className="badge-gold">Closed</span>}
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
                              <button type="submit" className="btn-outline min-h-11 px-3 py-1.5 text-xs">
                                {semesterIsOpen(s) ? 'Close period' : 'Open period'}
                              </button>
                            </AdminForm>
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
              <h2 className="mb-3 text-sm font-semibold">Add semester</h2>
              <AdminForm action={createSemester} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                <div>
                  <label className="label" htmlFor="sem-academic-year">Academic Year</label>
                  <input id="sem-academic-year" name="academic_year" placeholder="2026-2027" className="input min-h-11" required />
                </div>
                <div>
                  <label className="label" htmlFor="sem-term">Term</label>
                  <select id="sem-term" name="term" className="input min-h-11" required>
                    <option value="1st">1st</option>
                    <option value="2nd">2nd</option>
                    <option value="midyear">Midyear</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="sem-opens-at">Opens at</label>
                  <input id="sem-opens-at" type="datetime-local" name="opens_at" className="input min-h-11" />
                </div>
                <div>
                  <label className="label" htmlFor="sem-closes-at">Closes at</label>
                  <input id="sem-closes-at" type="datetime-local" name="closes_at" className="input min-h-11" />
                </div>
                <div className="flex items-end">
                  <button type="submit" className="btn min-h-11">Add semester</button>
                </div>
              </AdminForm>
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
                    (programs ?? []).map((p) => (
                      <tr key={p.id} className="border-b border-subtle">
                        <td className="td font-medium">{p.code}</td>
                        <td className="td">{p.name}</td>
                        <td className="td">
                          <AdminDeleteButton table="programs" id={p.id} />
                        </td>
                      </tr>
                    ))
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

        {/* Tab 4: Sections */}
        {tab === 'sections' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <h2 className="mb-3 text-sm font-semibold">Sections</h2>
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Program</th>
                    <th className="th">Year</th>
                    <th className="th">Section</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {secs.length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={4}>No sections yet — add one below.</td></tr>
                  ) : (
                    secs.map((s) => (
                      <tr key={s.id} className="border-b border-subtle">
                        <td className="td font-medium">{s.program?.code}</td>
                        <td className="td">{s.year_level}</td>
                        <td className="td">{s.name}</td>
                        <td className="td">
                          <AdminDeleteButton table="sections" id={s.id} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add section</h2>
              {(programs ?? []).length === 0 ? (
                <p className="text-xs text-zinc-600">
                  Add a degree program in{' '}
                  <Link href="/admin?tab=programs" className="font-semibold text-primary hover:underline">
                    Programs
                  </Link>{' '}
                  before creating sections.
                </p>
              ) : (
                <AdminForm action={createSection} className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="label" htmlFor="sec-program">Program</label>
                    <select id="sec-program" name="program_id" className="input min-h-11 w-48" required>
                      {(programs ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="sec-year">Year level</label>
                    <input id="sec-year" name="year_level" type="number" min={1} max={5} defaultValue={1} className="input min-h-11 w-24" required />
                  </div>
                  <div>
                    <label className="label" htmlFor="sec-name">Section name</label>
                    <input id="sec-name" name="name" placeholder="e.g. A" className="input min-h-11 w-36" required />
                  </div>
                  <button type="submit" className="btn min-h-11">Add section</button>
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
                    <th className="th">Name</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(subjects ?? []).length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={3}>No subjects yet — add one below.</td></tr>
                  ) : (
                    (subjects ?? []).map((s) => (
                      <tr key={s.id} className="border-b border-subtle">
                        <td className="td font-medium">{s.code}</td>
                        <td className="td">{s.name}</td>
                        <td className="td">
                          <AdminDeleteButton table="subjects" id={s.id} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add subject</h2>
              <AdminForm action={createSubject} className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="label" htmlFor="sub-code">Code</label>
                  <input id="sub-code" name="code" placeholder="IT101" className="input min-h-11 w-28 uppercase" required />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="label" htmlFor="sub-name">Subject title</label>
                  <input id="sub-name" name="name" placeholder="Introduction to Computing" className="input min-h-11" required />
                </div>
                <button type="submit" className="btn min-h-11">Add subject</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 6: Assignments */}
        {tab === 'assignments' && (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <table className="table">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="th">Semester</th>
                    <th className="th">Section</th>
                    <th className="th">Subject</th>
                    <th className="th">Faculty</th>
                    <th className="th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assigns.length === 0 ? (
                    <tr><td className="td text-muted-foreground" colSpan={5}>No class assignments yet — assign one below.</td></tr>
                  ) : (
                    assigns.map((a) => (
                      <tr key={a.id} className="border-b border-subtle">
                        <td className="td">{a.semester?.academic_year} {a.semester?.term}</td>
                        <td className="td">{a.section?.name}</td>
                        <td className="td font-medium">{a.subject?.code} · {a.subject?.name}</td>
                        <td className="td">{a.faculty?.full_name}</td>
                        <td className="td"><AdminDeleteButton table="section_subjects" id={a.id} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Assign faculty to subject</h2>
              {sems.length === 0 || secs.length === 0 || (subjects ?? []).length === 0 || faculty.length === 0 ? (
                <p className="text-xs text-zinc-600">
                  Make sure at least one{' '}
                  <Link href="/admin?tab=semesters" className="font-semibold text-primary hover:underline">semester</Link>,{' '}
                  <Link href="/admin?tab=sections" className="font-semibold text-primary hover:underline">section</Link>,{' '}
                  <Link href="/admin?tab=subjects" className="font-semibold text-primary hover:underline">subject</Link>, and faculty account exist before creating a class assignment.
                </p>
              ) : (
                <AdminForm action={createAssignment} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <div>
                    <label className="label" htmlFor="asg-semester">Semester</label>
                    <select id="asg-semester" name="semester_id" className="input" required>
                      {sems.map((s) => (
                        <option key={s.id} value={s.id}>{s.academic_year} {s.term}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="asg-section">Section</label>
                    <select id="asg-section" name="section_id" className="input" required>
                      {secs.map((s) => (
                        <option key={s.id} value={s.id}>{s.program?.code} {s.year_level}-{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="asg-subject">Subject</label>
                    <select id="asg-subject" name="subject_id" className="input" required>
                      {(subjects ?? []).map((s) => (
                        <option key={s.id} value={s.id}>{s.code}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="asg-faculty">Faculty</label>
                    <select id="asg-faculty" name="faculty_id" className="input" required>
                      {faculty.map((f) => (
                        <option key={f.id} value={f.id}>{f.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className="btn">Add</button>
                  </div>
                </AdminForm>
              )}
            </div>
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
                    (questions ?? []).map((q) => (
                      <tr key={q.id} className="border-b border-subtle">
                        <td className="td">{q.sort_order}</td>
                        <td className="td">
                          <span className="rounded bg-panel2 px-1.5 py-0.5 text-xs text-cream-muted">
                            {q.category}
                          </span>
                        </td>
                        <td className="td whitespace-normal">{q.text}</td>
                        <td className="td">{q.active ? 'Yes' : 'No'}</td>
                        <td className="td">
                          <div className="flex flex-wrap items-center gap-2">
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
                    ))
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
                        </td>
                        <td className="td">
                          {e.section_subject?.subject?.code} · {e.section_subject?.section?.name}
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
                    <select id="enr-student" name="student_id" className="input" required>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} {s.student_no ? `(${s.student_no})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="enr-class">Class (semester · section · subject · faculty)</label>
                    <select id="enr-class" name="section_subject_id" className="input" required>
                      {assigns.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.semester?.academic_year} {a.semester?.term} · {a.section?.name} · {a.subject?.code} · {a.faculty?.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className="btn">Enroll</button>
                  </div>
                </AdminForm>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                {secs.length} sections · {assigns.length} classes · {students.length} registered students
              </p>
            </div>
          </div>
        )}
      </div>
    </StaffScaffold>
  );
}
