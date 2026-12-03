/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@/lib/supabase/server';
import { getFacultyOptions, getSemesters } from '@/lib/cache';
import { requireRole } from '@/lib/auth';
import PdfDownloadButton from '@/components/PdfDownloadButton';
import { DbNotice } from '@/components/DbNotice';
import { ReportsFilterShell } from '@/components/ReportsFilterShell';
import { SoftSelect } from '@/components/SoftSelect';
import type { Semester } from '@/lib/types';

export const dynamic = 'force-dynamic';

function plural(n: number, singular: string, pluralWord = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

const TYPES = [
  { key: 'department', label: 'Department Overview' },
  { key: 'faculty_detailed', label: 'Faculty Detailed' },
  { key: 'subject', label: 'Subject Report' },
  { key: 'sentiment', label: 'Sentiment Analysis' },
  { key: 'trend', label: 'Semester Trend' },
] as const;

type ReportType = (typeof TYPES)[number]['key'];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const type: ReportType = (
    typeof sp.type === 'string' && TYPES.some((t) => t.key === sp.type) ? sp.type : 'department'
  ) as ReportType;
  const sem = typeof sp.sem === 'string' && sp.sem ? sp.sem : null;
  const facultyId = typeof sp.faculty === 'string' && sp.faculty ? sp.faculty : null;

  const supabase = await createClient();

  // The picker lists and the report used to be two sequential round trips: the
  // page fetched the semester list, picked one, then asked for its data. The
  // uuid-taking RPCs already resolve the current semester in SQL
  // (`coalesce(p_semester_id, (select id from semesters where is_current))`), so
  // the report can go out with the URL value as-is. `rpc_history` genuinely
  // needs a year/term pair, so only that branch chains off the list.
  const semestersP = getSemesters();
  const facultyP = getFacultyOptions();

  type RpcResult = { data: any; error: { message: string } | null };
  const historyTarget = async (): Promise<Semester | null> => {
    const { data: rows } = await semestersP;
    const list = rows ?? [];
    return (sem ? list.find((s) => s.id === sem) : null) ?? list.find((s) => s.is_current) ?? null;
  };
  // The PostgREST builder is thenable, not a real Promise, so the batch is typed
  // as PromiseLike and everything below just reads the settled result.
  const reportP: PromiseLike<RpcResult> =
    type === 'department'
      ? supabase.rpc('rpc_dean_overview', { p_semester_id: sem })
      : type === 'sentiment'
        ? supabase.rpc('rpc_sentiment_report', { p_semester_id: sem })
        : type === 'trend'
          ? supabase.rpc('rpc_semester_trend')
          : type === 'faculty_detailed'
            ? historyTarget().then((target) =>
                target && facultyId
                  ? supabase.rpc('rpc_history', {
                      p_academic_year: target.academic_year,
                      p_term: target.term,
                      p_subject_id: null,
                      p_faculty_id: facultyId,
                    })
                  : ({ data: null, error: null } as RpcResult),
              )
            : historyTarget().then((target) =>
                target
                  ? supabase.rpc('rpc_history', {
                      p_academic_year: target.academic_year,
                      p_term: target.term,
                    })
                  : ({ data: null, error: null } as RpcResult),
              );

  const [
    _profile,
    { data: semesters, error: semestersError },
    { data: faculty, error: facultyError },
    report,
  ] = await Promise.all([requireRole('dean', 'admin'), semestersP, facultyP, reportP]);
  void _profile;

  const listError = semestersError ?? facultyError;
  if (listError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Reports</h1>
        <DbNotice detail={listError.message} />
      </div>
    );
  }
  const sems = (semesters ?? []) as unknown as Semester[];
  const currentSemester = sems.find((s) => s.is_current) ?? null;
  const semester = sem ? (sems.find((s) => s.id === sem) ?? null) : currentSemester;

  let pdf: { type: string; data: any; filename: string } | null = null;
  let preview: React.ReactNode = null;
  let rpcError: string | null = null;

  if (type === 'department') {
    const { data, error } = report;
    if (error) rpcError = error.message;
    else {
      const label = semester ? `${semester.academic_year} ${semester.term}` : 'Current semester';
      pdf = { type: 'department', data: { overview: data, label }, filename: `department-overview.pdf` };
      const p = data?.participation ?? {};
      const facultyList = (data?.faculty ?? []) as {
        id: string;
        full_name: string;
        loads: number;
        evals: number;
        overall: number | null;
      }[];
      const totalEvals = Number(p.total_evals ?? 0);
      const submittedCount = Number(p.submitted ?? 0);
      const enrolledCount = Number(p.enrolled ?? 0);
      const rate = enrolledCount > 0 ? `${Math.round((submittedCount / enrolledCount) * 100)}%` : '—';
      preview = (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Participation</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">
                {submittedCount}/{enrolledCount}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{rate} completion</div>
            </div>
            <div className="card">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Evaluations</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">{totalEvals}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{plural(totalEvals, 'submission')} recorded</div>
            </div>
            <div className="card">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Faculty</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">{facultyList.length}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">Department overview · {label}</div>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <h2 className="mb-3 text-sm font-semibold">Faculty summary · {label}</h2>
            <table className="table">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="th">Faculty</th>
                  <th className="th">Classes</th>
                  <th className="th">Evals</th>
                  <th className="th">Avg rating</th>
                </tr>
              </thead>
              <tbody>
                {facultyList.length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={4}>
                      No faculty data recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  facultyList.map((f) => (
                    <tr key={f.id} className="border-b border-subtle">
                      <td className="td font-medium">{f.full_name}</td>
                      <td className="td tabular-nums">{f.loads}</td>
                      <td className="td tabular-nums">{f.evals}</td>
                      <td className="td tabular-nums font-semibold">
                        {f.overall != null ? Number(f.overall).toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
  } else if (type === 'faculty_detailed') {
    if (facultyId && semester) {
      const { data, error } = report;
      if (error) rpcError = error.message;
      else {
        const name = (faculty ?? []).find((f) => f.id === facultyId)?.full_name ?? 'Faculty';
        const label = `${semester.academic_year} ${semester.term}`;
        pdf = {
          type: 'faculty_detailed',
          data: { facultyName: name, semesterLabel: label, detail: data },
          filename: `faculty-detailed-${name.replace(/\s+/g, '-')}.pdf`,
        };
        const perQuestion = (data?.per_question ?? []) as {
          text: string;
          category: string;
          avg_rating: number | null;
          responses: number;
        }[];
        const commentCount = (data?.comments ?? []).length;
        preview = (
          <div className="card overflow-x-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {name} · {label}
              </h2>
              <p className="text-xs text-muted-foreground">
                {plural(perQuestion.length, 'question')} · {plural(commentCount, 'comment')}
              </p>
            </div>
            <table className="table">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="th">Category</th>
                  <th className="th">Question</th>
                  <th className="th">Responses</th>
                  <th className="th">Avg</th>
                </tr>
              </thead>
              <tbody>
                {perQuestion.length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={4}>
                      No question data recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  perQuestion.map((q, i) => (
                    <tr key={i} className="border-b border-subtle">
                      <td className="td">{q.category}</td>
                      <td className="td whitespace-normal">{q.text}</td>
                      <td className="td tabular-nums">{q.responses}</td>
                      <td className="td tabular-nums font-semibold">
                        {q.avg_rating != null ? Number(q.avg_rating).toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        );
      }
    } else {
      preview = (
        <div className="card text-sm text-zinc-600">
          Pick a semester and a faculty member above to generate the detailed report.
        </div>
      );
    }
  } else if (type === 'subject') {
    if (semester) {
      const { data, error } = report;
      if (error) rpcError = error.message;
      else {
        const label = `${semester.academic_year} ${semester.term}`;
        pdf = { type: 'subject', data: { rows: data, semesterLabel: label }, filename: 'subject-report.pdf' };
        preview = (
          <div className="card overflow-x-auto">
            <h2 className="mb-3 text-sm font-semibold">Subjects · {label}</h2>
            <table className="table">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="th">Code</th>
                  <th className="th">Subject</th>
                  <th className="th">Evals</th>
                  <th className="th">Avg</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={4}>
                      No subject data recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  (data ?? []).map((r: any, i: number) => (
                    <tr key={i} className="border-b border-subtle">
                      <td className="td font-medium">{r.code}</td>
                      <td className="td">{r.name}</td>
                      <td className="td">{r.evals}</td>
                      <td className="td">{r.avg_rating?.toFixed(2) ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        );
      }
    } else {
      preview = (
        <div className="card text-sm text-cream-muted">
          No current semester is set. Select a semester to generate the subject report.
        </div>
      );
    }
  } else if (type === 'sentiment') {
    const { data, error } = report;
    if (error) rpcError = error.message;
    else {
      const label = semester ? `${semester.academic_year} ${semester.term}` : 'Current semester';
      pdf = { type: 'sentiment', data: { report: data, label }, filename: 'sentiment-report.pdf' };
      const c = data?.counts ?? {};
      const comments = (data?.comments ?? []) as {
        comment: string;
        label: 'positive' | 'neutral' | 'negative' | null;
        faculty_name?: string;
        subject_code?: string;
      }[];
      preview = (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card border-tint-sage-border bg-tint-sage">
              <div className="text-xs font-semibold uppercase tracking-wider text-positive">Positive</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">{c.positive ?? 0}</div>
            </div>
            <div className="card border-tint-slate-border bg-tint-slate">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-text">Neutral</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">{c.neutral ?? 0}</div>
            </div>
            <div className="card border-tint-maroon-border bg-tint-maroon">
              <div className="text-xs font-semibold uppercase tracking-wider text-primary">Negative</div>
              <div className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums">{c.negative ?? 0}</div>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <h2 className="mb-3 text-sm font-semibold">
              Sentiment · {label} ({plural(comments.length, 'comment')})
            </h2>
            <table className="table">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="th">Tone</th>
                  <th className="th">Class</th>
                  <th className="th">Comment</th>
                </tr>
              </thead>
              <tbody>
                {comments.length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={3}>
                      No comment data recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  comments.map((cm, i) => (
                    <tr key={i} className="border-b border-subtle">
                      <td className="td capitalize">{cm.label ?? 'unclassified'}</td>
                      <td className="td">
                        {[cm.subject_code, cm.faculty_name].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="td whitespace-normal">{cm.comment}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
  } else if (type === 'trend') {
    const { data, error } = report;
    if (error) rpcError = error.message;
    else {
      pdf = { type: 'trend', data: { rows: data }, filename: 'semester-trend.pdf' };
      preview = (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 text-sm font-semibold">Semester trend</h2>
          <table className="table">
            <thead>
              <tr className="border-b border-subtle">
                <th className="th">Semester</th>
                <th className="th">Evals</th>
                <th className="th">Avg</th>
                <th className="th">Sentiment (+/−)</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).length === 0 ? (
                <tr>
                  <td className="td text-muted-foreground" colSpan={4}>
                    No semester data recorded yet.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((r: any, i: number) => (
                  <tr key={i} className="border-b border-subtle">
                    <td className="td font-medium">
                      {r.academic_year} {r.term}
                    </td>
                    <td className="td">{r.evals}</td>
                    <td className="td">{r.avg_rating?.toFixed(2) ?? '—'}</td>
                    <td className="td">
                      <span className="text-positive">{r.positive}</span> /{' '}
                      <span className="text-negative">{r.negative}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      );
    }
  }

  if (rpcError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Reports</h1>
        <DbNotice detail={rpcError} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <span className="inline-flex items-center rounded-md border border-tint-slate-border bg-tint-slate px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-text">
            PDF &amp; Live Summaries
          </span>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground">
            Reports
          </h1>
        </div>
        {pdf && <PdfDownloadButton type={pdf.type} data={pdf.data} filename={pdf.filename} />}
      </div>

      <ReportsFilterShell>
        <div>
          <label className="label" htmlFor="rep-type">Report type</label>
          <SoftSelect
            id="rep-type"
            name="type"
            defaultValue={type}
            autoSubmit
            options={TYPES.map((t) => ({ value: t.key, label: t.label }))}
            className="w-52"
          />
        </div>
        {type !== 'trend' && (
          <div>
            <label className="label" htmlFor="rep-sem">Semester</label>
            <SoftSelect
              id="rep-sem"
              name="sem"
              defaultValue={sem ?? ''}
              autoSubmit
              options={[
                { value: '', label: 'Current' },
                ...sems.map((s) => ({ value: s.id, label: `${s.academic_year} ${s.term}` })),
              ]}
              className="w-48"
            />
          </div>
        )}
        {type === 'faculty_detailed' && (
          <div>
            <label className="label" htmlFor="rep-faculty">Faculty</label>
            <SoftSelect
              id="rep-faculty"
              name="faculty"
              defaultValue={facultyId ?? ''}
              autoSubmit
              options={[
                { value: '', label: 'Select faculty' },
                ...(faculty ?? []).map((f) => ({ value: f.id, label: f.full_name })),
              ]}
              className="w-52"
            />
          </div>
        )}
        <div>
          <button type="submit" className="btn min-h-11">
            Generate
          </button>
        </div>
      </ReportsFilterShell>

      {preview}
    </div>
  );
}
