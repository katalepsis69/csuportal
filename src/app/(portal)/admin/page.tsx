import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';
import {
  createAssignment,
  createEnrollment,
  createProgram,
  createQuestion,
  createSection,
  createSemester,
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

type Tab = (typeof TABS)[number]['key'];

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole('admin');
  const sp = await searchParams;
  const tab: Tab = (typeof sp.tab === 'string' && TABS.some((t) => t.key === sp.tab)
    ? sp.tab
    : 'users') as Tab;

  const supabase = await createClient();
  const needSections = tab === 'sections' || tab === 'assignments' || tab === 'enrollments';
  const needPrograms = tab === 'programs' || tab === 'sections';
  const needSubjects = tab === 'subjects' || tab === 'assignments';
  const needAssignments = tab === 'assignments' || tab === 'enrollments';

  const [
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
    supabase.from('profiles').select('id, full_name, role, student_no, created_at').order('full_name'),
    supabase.from('semesters').select('*').order('academic_year', { ascending: false }),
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
  const profilesList = (allProfiles ?? []) as UserRow[];
  const faculty = profilesList.filter((p) => p.role === 'faculty');
  const students = profilesList.filter((p) => p.role === 'student');
  const studentCount = students.length;
  const facultyCount = faculty.length;
  const sems = (semesters ?? []) as unknown as Semester[];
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
      color: 'var(--primary)',
      icon: <IconGearLine className="h-4 w-4" />,
    },
  ];

  return (
    <StaffScaffold
      breadcrumb={['CSU CETC Portal', 'Administration', tab === 'users' ? 'Users Directory' : 'System Setup']}
      title="Administration & System Setup"
      subtitle="Manage user accounts, faculty assignments, curriculum structure, and evaluation periods."
      metrics={adminMetrics}
    >
      <div className="space-y-4">
        {/* Navigation Tabs Bar */}
        <div className="flex flex-wrap items-center gap-2 p-2.5 sm:p-3 border-b border-border bg-white/60 rounded-2xl overflow-x-auto">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/admin?tab=${t.key}`}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                t.key === tab
                  ? 'bg-primary text-primary-foreground border border-primary/30'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>

        {/* Tab 1: Users Directory (Default view from reference design) */}
        {tab === 'users' && <AdminUsersTable users={profilesList} />}

        {/* Tab 2: Semesters / Period */}
        {tab === 'semesters' && (
          <div className="p-3 sm:p-4 space-y-3">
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
                  {sems.map((s) => (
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
                        <div className="flex items-center gap-2">
                          {!s.is_current && (
                            <AdminForm action={setCurrentSemester}>
                              <input type="hidden" name="id" value={s.id} />
                              <button type="submit" className="text-xs text-cream-muted hover:underline">
                                Set current
                              </button>
                            </AdminForm>
                          )}
                          <AdminForm action={togglePeriod}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="open" value={(!semesterIsOpen(s)).toString()} />
                            <button type="submit" className="text-xs text-cream-muted hover:underline">
                              {semesterIsOpen(s) ? 'Close' : 'Open'}
                            </button>
                          </AdminForm>
                          <AdminDeleteButton table="semesters" id={s.id} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card">
              <h2 className="mb-3 text-sm font-semibold">Add semester</h2>
              <AdminForm action={createSemester} className="grid gap-3 sm:grid-cols-5">
                <div>
                  <label className="label" htmlFor="sem-academic-year">Academic Year</label>
                  <input id="sem-academic-year" name="academic_year" placeholder="2026-2027" className="input" required />
                </div>
                <div>
                  <label className="label" htmlFor="sem-term">Term</label>
                  <select id="sem-term" name="term" className="input" required>
                    <option value="1st">1st</option>
                    <option value="2nd">2nd</option>
                    <option value="midyear">Midyear</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="sem-opens-at">Opens at</label>
                  <input id="sem-opens-at" type="datetime-local" name="opens_at" className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="sem-closes-at">Closes at</label>
                  <input id="sem-closes-at" type="datetime-local" name="closes_at" className="input" />
                </div>
                <div className="flex items-end">
                  <button type="submit" className="btn">Add</button>
                </div>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 3: Programs */}
        {tab === 'programs' && (
          <div className="p-3 sm:p-4 space-y-3">
            <div className="card overflow-x-auto">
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
              <AdminForm action={createProgram} className="flex flex-wrap gap-3">
                <input name="code" placeholder="BSIT" aria-label="Program code" className="input w-28 uppercase" required />
                <input name="name" placeholder="BS Information Technology" aria-label="Program name" className="input flex-1 min-w-[200px]" required />
                <button type="submit" className="btn">Add</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 4: Sections */}
        {tab === 'sections' && (
          <div className="p-3 sm:p-4 space-y-3">
            <div className="card overflow-x-auto">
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
              <AdminForm action={createSection} className="flex flex-wrap gap-3">
                <select name="program_id" aria-label="Program" className="input w-48" required>
                  {(programs ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}
                    </option>
                  ))}
                </select>
                <input name="year_level" type="number" min={1} max={5} defaultValue={1} aria-label="Year level" className="input w-20" required />
                <input name="name" placeholder="Section name (e.g. A)" aria-label="Section name" className="input w-36" required />
                <button type="submit" className="btn">Add</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 5: Subjects */}
        {tab === 'subjects' && (
          <div className="p-3 sm:p-4 space-y-3">
            <div className="card overflow-x-auto">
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
              <AdminForm action={createSubject} className="flex flex-wrap gap-3">
                <input name="code" placeholder="IT101" aria-label="Subject code" className="input w-28 uppercase" required />
                <input name="name" placeholder="Introduction to Computing" aria-label="Subject name" className="input flex-1 min-w-[200px]" required />
                <button type="submit" className="btn">Add</button>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 6: Assignments */}
        {tab === 'assignments' && (
          <div className="p-3 sm:p-4 space-y-3">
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
                        <td className="td font-medium">{a.subject?.code} — {a.subject?.name}</td>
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
              <AdminForm action={createAssignment} className="grid gap-3 sm:grid-cols-5">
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
                    {(faculty ?? []).map((f) => (
                      <option key={f.id} value={f.id}>{f.full_name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button type="submit" className="btn">Add</button>
                </div>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 7: Questions */}
        {tab === 'questions' && (
          <div className="p-3 sm:p-4 space-y-3">
            <div className="card overflow-x-auto">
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
                          <div className="flex items-center gap-2">
                            <AdminForm action={toggleQuestion}>
                              <input type="hidden" name="id" value={q.id} />
                              <input type="hidden" name="active" value={(!q.active).toString()} />
                              <button type="submit" className="text-xs text-cream-muted hover:underline">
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
              <AdminForm action={createQuestion} className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="label" htmlFor="q-category">Category</label>
                  <input id="q-category" name="category" className="input" placeholder="Teaching" required />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="q-text">Question</label>
                  <input id="q-text" name="text" className="input" placeholder="Explains lessons clearly" required />
                </div>
                <div className="flex items-end gap-2">
                  <div>
                    <label className="label" htmlFor="q-order">Order</label>
                    <input id="q-order" name="sort_order" type="number" className="input w-16" defaultValue={10} />
                  </div>
                  <button type="submit" className="btn">Add</button>
                </div>
              </AdminForm>
            </div>
          </div>
        )}

        {/* Tab 8: Enrollments */}
        {tab === 'enrollments' && (
          <div className="p-3 sm:p-4 space-y-3">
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
              <AdminForm action={createEnrollment} className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor="enr-student">Student</label>
                  <select id="enr-student" name="student_id" className="input" required>
                    {(students ?? []).map((s) => (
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
              <p className="mt-4 text-xs text-muted-foreground">
                {secs.length} sections · {assigns.length} classes · {(students ?? []).length} registered students
              </p>
            </div>
          </div>
        )}
      </div>
    </StaffScaffold>
  );
}
