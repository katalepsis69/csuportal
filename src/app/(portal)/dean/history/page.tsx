import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getSentimentDictionary } from '@/lib/cache';
import { requireRole } from '@/lib/auth';
import type { CommentRow, HistoryRow, SentimentLabel } from '@/lib/types';
import { CommentReviewCard } from '@/components/dashboard/CommentReviewCard';
import { DbNotice } from '@/components/DbNotice';

export const dynamic = 'force-dynamic';

type Level = 'years' | 'terms' | 'subjects' | 'faculty' | 'detail';

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const ay = typeof sp.ay === 'string' && sp.ay ? sp.ay : null;
  const term = typeof sp.term === 'string' && sp.term ? (sp.term as '1st' | '2nd' | 'midyear') : null;
  const subject = typeof sp.subject === 'string' && sp.subject ? sp.subject : null;
  const faculty = typeof sp.faculty === 'string' && sp.faculty ? sp.faculty : null;

  const supabase = await createClient();
  const [_profile, { data, error }, dictRes] = await Promise.all([
    requireRole('dean', 'admin'),
    supabase.rpc('rpc_history', {
      p_academic_year: ay,
      p_term: term,
      p_subject_id: subject,
      p_faculty_id: faculty,
    }),
    faculty ? getSentimentDictionary() : Promise.resolve({ data: null, error: null }),
  ]);
  void _profile;

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Evaluation History</h1>
        <DbNotice detail={error.message} />
      </div>
    );
  }
  const payload = (data ?? []) as unknown;
  const rows = Array.isArray(payload) ? (payload as HistoryRow[]) : [];
  const detail = !Array.isArray(payload)
    ? (payload as { per_question: HistoryRow[]; comments: HistoryRow[] })
    : { per_question: [], comments: [] };

  // Must mirror rpc_history's branch order in supabase/migrations/0007.
  const level: Level = !ay
    ? 'years'
    : !term
      ? 'terms'
      : faculty
        ? 'detail'
        : !subject
          ? 'subjects'
          : 'faculty';

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (ay) p.set('ay', ay);
    if (term) p.set('term', term);
    if (subject) p.set('subject', subject);
    for (const [k, v] of Object.entries(extra)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const s = p.toString();
    return s ? `/dean/history?${s}` : '/dean/history';
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-border pb-4">
        <span className="inline-flex items-center rounded-md border border-tint-gold-border bg-tint-gold px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-gold-text">
          Semester Archive
        </span>
        <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground">
          Evaluation History
        </h1>
        <nav aria-label="History breadcrumb" className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-zinc-600">
          <Link href="/dean/history" className="rounded-md bg-card border border-border px-2 py-0.5 hover:border-primary/40 hover:text-primary">
            Academic years
          </Link>
          {ay && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={qs({ term: '', subject: '', faculty: '' })} className="rounded-md bg-card border border-border px-2 py-0.5 hover:border-primary/40 hover:text-primary">
                {ay}
              </Link>
            </>
          )}
          {term && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={qs({ subject: '', faculty: '' })} className="rounded-md bg-card border border-border px-2 py-0.5 hover:border-primary/40 hover:text-primary">
                {term} semester
              </Link>
            </>
          )}
          {subject && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={qs({ faculty: '' })} className="rounded-md bg-card border border-border px-2 py-0.5 hover:border-primary/40 hover:text-primary">
                Subject {String(rows[0]?.code ?? subject).slice(0, 8)}
              </Link>
            </>
          )}
          {faculty && (
            <>
              <span aria-hidden="true">/</span>
              <span className="rounded-md border border-tint-maroon-border bg-tint-maroon px-2 py-0.5 font-semibold text-primary">
                Faculty detail
              </span>
            </>
          )}
        </nav>
      </div>

      {level !== 'detail' ? (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr className="border-b border-subtle">
                {level === 'years' && <th className="th">Academic year</th>}
                {level === 'terms' && <th className="th">Semester</th>}
                {(level === 'subjects' || level === 'faculty') && <th className="th">Code</th>}
                {level === 'subjects' && <th className="th">Subject</th>}
                {level === 'faculty' && <th className="th">Faculty / Section</th>}
                <th className="th">Evaluations</th>
                <th className="th">Average</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                let href: string;
                if (level === 'years') {
                  href = qs({ ay: String(r.academic_year), term: '', subject: '', faculty: '' });
                } else if (level === 'terms') {
                  href = qs({ term: String(r.term), subject: '', faculty: '' });
                } else if (level === 'subjects') {
                  href = qs({ subject: String(r.subject_id), faculty: '' });
                } else if (level === 'faculty') {
                  href = qs({ faculty: String(r.faculty_id) });
                }
                return (
                  <tr key={i} className="border-b border-subtle">
                    {level === 'years' && (
                      <td className="td">
                        <Link href={href!} className="font-medium text-cream hover:underline">
                          {String(r.academic_year)}
                        </Link>
                      </td>
                    )}
                    {level === 'terms' && (
                      <td className="td">
                        <Link href={href!} className="font-medium text-cream hover:underline">
                          {String(r.term)} semester
                        </Link>
                      </td>
                    )}
                    {level === 'subjects' && (
                      <>
                        <td className="td font-medium">{String(r.code)}</td>
                        <td className="td">
                          <Link href={href!} className="text-cream hover:underline">
                            {String(r.name)}
                          </Link>
                        </td>
                      </>
                    )}
                    {level === 'faculty' && (
                      <>
                        <td className="td font-medium">{String(r.code)}</td>
                        <td className="td">
                          <Link href={href!} className="text-cream hover:underline">
                            {String(r.full_name)} · {String(r.section_name)}
                          </Link>
                        </td>
                      </>
                    )}
                    <td className="td">{Number(r.evals ?? 0)}</td>
                    <td className="td font-medium">
                      {r.avg_rating != null ? Number(r.avg_rating).toFixed(2) : '—'}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && detail.per_question.length === 0 && (
                <tr>
                  <td
                    className="td text-muted-foreground"
                    colSpan={level === 'subjects' || level === 'faculty' ? 4 : 3}
                  >
                    No data at this level yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card overflow-x-auto">
            <h2 className="mb-3 text-sm font-semibold">Per-question averages</h2>
            <table className="table">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="th">Question</th>
                  <th className="th text-right">Average</th>
                </tr>
              </thead>
              <tbody>
                {detail.per_question.length === 0 ? (
                  <tr>
                    <td className="td text-muted-foreground" colSpan={2}>
                      No question data for this faculty and term.
                    </td>
                  </tr>
                ) : (
                  detail.per_question.map((r, i) => (
                    <tr key={i} className="border-b border-subtle">
                      <td className="td whitespace-normal">
                        <span className="mr-2 rounded bg-panel2 px-1.5 py-0.5 text-xs text-cream-muted">
                          {String(r.category)}
                        </span>
                        {String(r.text)}
                      </td>
                      <td className="td text-right font-medium">
                        {r.avg_rating != null ? Number(r.avg_rating).toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h2 className="mb-3 text-sm font-semibold">Comments</h2>
            <div className="space-y-3">
              {detail.comments.map((r, i) => {
                const row: CommentRow = {
                  id: r.id ? String(r.id) : undefined,
                  comment: String(r.comment ?? ''),
                  label: (r.label as SentimentLabel | null) ?? null,
                  auto_label: (r.auto_label as SentimentLabel | null) ?? null,
                  reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
                  suggested_label: (r.suggested_label as SentimentLabel | null) ?? null,
                  suggested_at: r.suggested_at ? String(r.suggested_at) : null,
                  at: String(r.at ?? ''),
                };
                return (
                  <CommentReviewCard
                    key={row.id ?? i}
                    comment={row}
                    mode="dean"
                    dictionary={dictRes.data}
                  />
                );
              })}
              {detail.comments.length === 0 && <p className="text-sm text-muted-foreground">No comments</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
