/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@/lib/supabase/server';
import { getSemesters } from '@/lib/cache';
import { requireRole } from '@/lib/auth';
import { AvgBar, SentimentPie, TrendChart } from '@/components/Charts.client';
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
  { key: 'department', label: 'Department Summary' },
  { key: 'subject', label: 'Subject Report' },
  { key: 'trend', label: 'Semester Trend' },
] as const;

type ReportType = (typeof TYPES)[number]['key'];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  // Backward-compatible alias: old ?type=sentiment URLs land on Department Summary, which now includes Sentiment.
  const rawType = typeof sp.type === 'string' ? sp.type : 'department';
  const type: ReportType = (
    TYPES.some((t) => t.key === rawType) ? rawType : 'department'
  ) as ReportType;
  const sem = typeof sp.sem === 'string' && sp.sem ? sp.sem : null;

  const supabase = await createClient();

  const semestersP = getSemesters();

  type RpcResult = { data: any; error: { message: string } | null };
  const historyTarget = async (): Promise<Semester | null> => {
    const { data: rows } = await semestersP;
    const list = rows ?? [];
    return (sem ? list.find((s) => s.id === sem) : null) ?? list.find((s) => s.is_current) ?? null;
  };
  const reportP: PromiseLike<RpcResult> =
    type === 'department'
      ? supabase.rpc('rpc_dean_overview', { p_semester_id: sem })
      : type === 'trend'
        ? supabase.rpc('rpc_semester_trend')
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
    report,
  ] = await Promise.all([requireRole('dean', 'admin'), semestersP, reportP]);
  void _profile;

  if (semestersError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Reports</h1>
        <DbNotice detail={semestersError.message} />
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
      pdf = { type: 'department', data: { overview: data, label }, filename: 'department-summary.pdf' };
      const p = data?.participation ?? {};
      const facultyList = (data?.faculty ?? []) as {
        id: string;
        full_name: string;
        loads: number;
        evals: number;
        overall: number | null;
      }[];
      const perCriterion = (data?.per_criterion ?? []) as {
        category: string;
        avg_rating: number | null;
      }[];
      const sentiment = {
        positive: Number(data?.sentiment?.positive ?? 0),
        neutral: Number(data?.sentiment?.neutral ?? 0),
        negative: Number(data?.sentiment?.negative ?? 0),
      };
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
              <div className="mt-0.5 text-xs text-muted-foreground">Department summary · {label}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card space-y-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Criteria averages</h2>
                <p className="text-xs text-muted-foreground">Mean rating across evaluation categories · {label}</p>
              </div>
              <AvgBar data={perCriterion.map((c) => ({ name: c.category, value: c.avg_rating }))} />
            </div>
            <div className="card space-y-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Sentiment breakdown</h2>
                <p className="text-xs text-muted-foreground">
                  {sentiment.positive} positive · {sentiment.neutral} neutral · {sentiment.negative} critical
                </p>
              </div>
              <SentimentPie counts={sentiment} />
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
  } else if (type === 'subject') {
    if (semester) {
      const { data, error } = report;
      if (error) rpcError = error.message;
      else {
        const label = `${semester.academic_year} ${semester.term}`;
        const rows = (data ?? []) as { code: string; name: string; evals: number; avg_rating: number | null }[];
        pdf = { type: 'subject', data: { rows, semesterLabel: label }, filename: 'subject-report.pdf' };
        preview = (
          <div className="space-y-4">
            <div className="card space-y-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Subject rating comparison · {label}</h2>
                <p className="text-xs text-muted-foreground">Average rating per evaluated subject</p>
              </div>
              <AvgBar data={rows.map((r) => ({ name: r.code, value: r.avg_rating ?? null }))} />
            </div>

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
                  {rows.length === 0 ? (
                    <tr>
                      <td className="td text-muted-foreground" colSpan={4}>
                        No subject data recorded for this selection.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, i) => (
                      <tr key={i} className="border-b border-subtle">
                        <td className="td font-medium">{r.code}</td>
                        <td className="td">{r.name}</td>
                        <td className="td tabular-nums">{r.evals}</td>
                        <td className="td tabular-nums font-semibold">{r.avg_rating?.toFixed(2) ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      }
    } else {
      preview = (
        <div className="card text-sm text-zinc-600">
          No current semester is set. Select a semester to generate the subject report.
        </div>
      );
    }
  } else if (type === 'trend') {
    const { data, error } = report;
    if (error) rpcError = error.message;
    else {
      const rows = (data ?? []) as {
        academic_year: string;
        term: string;
        evals: number;
        avg_rating: number | null;
        positive: number;
        negative: number;
      }[];
      pdf = { type: 'trend', data: { rows }, filename: 'semester-trend.pdf' };
      preview = (
        <div className="space-y-4">
          <div className="card space-y-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Average rating across semesters</h2>
              <p className="text-xs text-muted-foreground">College-wide rating trajectory over recorded academic terms</p>
            </div>
            <TrendChart
              data={rows.map((r) => ({
                label: `${r.academic_year} ${r.term}`,
                avg: r.avg_rating ?? null,
                evals: Number(r.evals ?? 0),
                positive: Number(r.positive ?? 0),
                negative: Number(r.negative ?? 0),
              }))}
            />
          </div>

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
                {rows.length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={4}>
                      No semester data recorded yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={i} className="border-b border-subtle">
                      <td className="td font-medium">
                        {r.academic_year} {r.term}
                      </td>
                      <td className="td tabular-nums">{r.evals}</td>
                      <td className="td tabular-nums font-semibold">{r.avg_rating?.toFixed(2) ?? '—'}</td>
                      <td className="td tabular-nums">
                        <span className="text-positive">{r.positive}</span> /{' '}
                        <span className="text-red-700">{r.negative}</span>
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
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Reports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live summaries and printable PDF exports by department, subject, and semester trend.
          </p>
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
        <noscript>
          <button type="submit" className="btn min-h-11">
            Apply
          </button>
        </noscript>
      </ReportsFilterShell>

      {preview}
    </div>
  );
}
