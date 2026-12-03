import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';
import { semesterIsOpen, type StudentDashboard } from '@/lib/types';
import {
  IconChatText,
  IconClipboardText,
  IconClockHistory,
  IconHourglass,
  IconLock,
  IconSealCheck,
  IconShieldCheck,
} from '@/components/icons';
import { DbNotice } from '@/components/DbNotice';
import { NotificationWatcher } from '@/components/NotificationWatcher';
import { DeviceRemindersCard, JoinClassByCodeCard, ReceiptLookupCard } from '@/components/StudentDashboardWidgets';
import { StudentPortalTabs, StudentViewLink } from '@/components/StudentPortalTabs';

export const dynamic = 'force-dynamic';

function formatScheduleDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  });
}

function daysLeft(closesAt: string | null): string | null {
  if (!closesAt) return null;
  const ms = new Date(closesAt).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  const days = Math.ceil(ms / 86_400_000);
  if (days < 0) return null;
  return days === 0 ? 'closes today' : `${days} day${days === 1 ? '' : 's'} left`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createClient();
  const [{ submitted, h, r, view }, _profile, { data, error }] = await Promise.all([
    searchParams,
    requireRole('student'),
    supabase.rpc('rpc_student_dashboard'),
  ]);
  void _profile;
  const activeView = view === 'pending' ? 'pending' : view === 'completed' ? 'completed' : 'all';
  const hash = typeof h === 'string' && /^[0-9a-f]{6,64}$/i.test(h) ? h : null;
  const receiptId = typeof r === 'string' && UUID.test(r) ? r : null;

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-foreground">
          Faculty Evaluations
        </h1>
        <DbNotice detail={error.message} />
      </div>
    );
  }
  const dash = data as StudentDashboard | null;

  const subjects = dash?.subjects ?? [];
  const semester = dash?.current_semester ?? null;
  const open = semester ? semesterIsOpen(semester) : false;
  const pending = subjects.filter((s) => !s.completed);
  const done = subjects.filter((s) => s.completed);
  const latestReceiptId = done.find((s) => s.evaluation_id)?.evaluation_id ?? null;
  const opensLabel = formatScheduleDate(semester?.opens_at ?? null);
  const closesLabel = formatScheduleDate(semester?.closes_at ?? null);
  const window = semester ? daysLeft(semester.closes_at) : null;
  const semesterLabel = semester ? `${semester.academic_year} · ${semester.term} semester` : null;
  const semesterText = semesterLabel
    ? `${semesterLabel}${
        open ? (window ? ` · open, ${window}` : ' · open') : ' · evaluation period closed'
      }`
    : 'No active semester on record';

  const overviewNode = (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ['Pending', pending.length, 'Waiting for your feedback', 'bg-tint-gold text-gold-text border-tint-gold-border', IconHourglass, '/student?view=pending'],
                ['Completed', done.length, 'Confirmed with a receipt', 'bg-tint-sage text-positive border-tint-sage-border', IconSealCheck, '/student?view=completed'],
                ['Enrolled subjects', subjects.length, 'Assigned this semester', 'bg-tint-slate text-slate-text border-tint-slate-border', IconClipboardText, null],
              ] as const
            ).map(([label, value, sub, tone, Icon, href]) => (
              <div
                key={label}
                className="rounded-2xl border border-border bg-card p-5 flex items-center gap-4"
              >
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${tone}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {label}
                  </div>
                  <div className="text-2xl font-bold text-foreground font-display tabular-nums mt-0.5">
                    {value}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {href ? (
                      <StudentViewLink href={href} className="font-medium text-primary hover:underline">
                        {sub}
                      </StudentViewLink>
                    ) : (
                      sub
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {subjects.length > 0 && pending.length > 0 ? (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 p-4 px-5 border-b border-tint-gold-border bg-tint-gold">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Up next ({pending.length} pending)
                  </h2>
                  <p className="text-xs text-gold-text mt-0.5">
                    {done.length} of {subjects.length} enrolled subject{subjects.length === 1 ? '' : 's'} completed so far
                  </p>
                </div>
                <StudentViewLink
                  href="/student?view=pending"
                  className="inline-flex min-h-11 items-center rounded-xl border border-tint-gold-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:border-primary/50 transition-colors"
                >
                  View all pending
                </StudentViewLink>
              </div>
              <div className="divide-y divide-border">
                {pending.slice(0, 2).map((s) => (
                  <div
                    key={s.section_subject_id}
                    className="p-4 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-foreground text-sm">{s.subject_code}</span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-zinc-600 border border-border">
                          {s.section_name}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-foreground truncate">{s.subject_name}</div>
                      <div className="text-xs text-zinc-600">
                        Instructor: <span className="font-medium text-foreground">{s.faculty_name}</span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {s.is_open ? (
                        <Link
                          href={`/student/eval/${s.section_subject_id}`}
                          className="btn min-h-11 px-4 py-2 text-xs"
                        >
                          Start evaluation
                        </Link>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-tint-gold px-3 py-1 text-xs font-semibold text-gold-text border border-tint-gold-border">
                          Opens soon
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-foreground">
                  {subjects.length === 0
                    ? 'No subjects listed yet'
                    : 'All enrolled subjects evaluated'}
                </h2>
                <p className="text-xs text-zinc-600 max-w-xl">
                  {subjects.length === 0
                    ? 'You do not have any subjects assigned for this semester yet. Ask your class adviser or the college office to check your class list, or confirm your student number in your profile.'
                    : `You completed all ${done.length} assigned evaluation${done.length === 1 ? '' : 's'} for this semester.`}
                </p>
              </div>
              <div className="shrink-0 flex flex-wrap items-center gap-2">
                {subjects.length === 0 ? (
                  <Link href="/settings" className="btn-outline min-h-11 px-4 py-2 text-xs">
                    Check student profile
                  </Link>
                ) : (
                  <StudentViewLink href="/student?view=completed" className="btn-outline min-h-11 px-4 py-2 text-xs">
                    View my evaluations
                  </StudentViewLink>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-slate-border bg-tint-slate text-slate-text">
                      <IconClockHistory className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Evaluation schedule</h2>
                      <p className="text-xs text-zinc-600 mt-0.5">
                        {semester
                          ? `${semester.academic_year} · ${semester.term} semester`
                          : 'Waiting for the college office to set this semester'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      open
                        ? 'border-tint-sage-border bg-tint-sage text-positive'
                        : 'border-tint-gold-border bg-tint-gold text-gold-text'
                    }`}
                  >
                    {open ? (window ? `Open · ${window}` : 'Open now') : 'Closed'}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-border bg-background/70 p-3.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground font-medium">Opens</dt>
                    <dd className="mt-0.5 font-semibold text-foreground tabular-nums">
                      {opensLabel ?? (open ? 'Open now' : 'To be announced')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground font-medium">Closes</dt>
                    <dd className="mt-0.5 font-semibold text-foreground tabular-nums">
                      {closesLabel ?? (open ? 'Until closed by college office' : 'Closed for now')}
                    </dd>
                  </div>
                </dl>

                <p className="text-xs text-zinc-600">
                  Submit one review per assigned class while the period is open. Completed forms stay saved for your records.
                </p>
              </div>

              <DeviceRemindersCard />
              <JoinClassByCodeCard />
            </div>

            <div className="space-y-4">
              <ReceiptLookupCard latestReceiptId={latestReceiptId} />

              <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-tint-maroon-border bg-tint-maroon text-primary">
                    <IconShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">How your privacy works</h2>
                    <p className="text-xs text-zinc-600 mt-0.5">
                      Built so you can share honest feedback with peace of mind.
                    </p>
                  </div>
                </div>

                <ul className="space-y-3 text-xs text-zinc-600">
                  <li className="flex items-start gap-2.5">
                    <IconChatText className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong className="font-semibold text-foreground">Separate written comments:</strong>{' '}
                      Your name and student number are never attached to what you write.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <IconLock className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong className="font-semibold text-foreground">One final entry per class:</strong>{' '}
                      Submitted answers cannot be changed or removed afterward.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <IconSealCheck className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong className="font-semibold text-foreground">Combined class summaries:</strong>{' '}
                      Instructors only view overall scores and anonymous remarks, never who sent them.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </>
  );

  return (
    <div className="space-y-6">
      <NotificationWatcher
        semesterId={semester?.id ?? null}
        semesterLabel={semester ? `${semester.academic_year} ${semester.term}` : null}
        isOpen={open}
        pendingCount={pending.length}
        closesAt={semester?.closes_at ?? null}
      />
      {submitted === '1' && (
        <div className="rounded-2xl border border-positive/30 bg-positive/10 p-4 text-sm text-positive flex items-start gap-3">
          <IconSealCheck className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-foreground">Evaluation submitted</div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Your ratings are recorded and your comment is stored without any link to your account.
            </p>
            {hash && (
              <div className="mt-2 rounded-lg bg-card border border-positive/20 px-3 py-1.5 text-[11px] text-foreground break-all">
                <span className="text-muted-foreground mr-1.5">Confirmation code:</span>
                {hash}
              </div>
            )}
            {receiptId && (
              <Link
                href={`/verify/${receiptId}`}
                className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
              >
                View confirmation receipt
              </Link>
            )}
          </div>
        </div>
      )}

      <StudentPortalTabs
        initialView={activeView}
        semesterLabel={semesterLabel}
        semesterText={semesterText}
        open={open}
        hasSemester={Boolean(semester)}
        pendingCount={pending.length}
        overviewNode={overviewNode}
        pendingNode={
        <div className="space-y-6">
        <section id="pending" className="scroll-mt-20 rounded-2xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 px-6 border-b border-tint-gold-border bg-tint-gold">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-foreground">Pending ({pending.length})</h2>
          </div>
          <span className="text-xs font-medium text-gold-text">
            {pending.length > 0
              ? open
                ? 'Complete before the window closes'
                : 'Available once the window opens'
              : 'Current semester'}
          </span>
        </div>

        {pending.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-foreground">
              {subjects.length === 0
                ? 'No subjects assigned yet'
                : 'All enrolled subjects evaluated'}
            </p>
            <p className="text-xs text-zinc-600 mt-1 max-w-md mx-auto">
              {subjects.length === 0
                ? 'You have no subjects assigned for this semester. Ask your class adviser or the college office to confirm your class enrollment.'
                : 'You have completed every evaluation assigned for this semester.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {pending.map((s) => (
              <div
                key={s.section_subject_id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/60 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground text-sm">{s.subject_code}</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-zinc-600 border border-border">
                      {s.section_name}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-foreground">{s.subject_name}</div>
                  <div className="text-xs text-zinc-600 flex items-center gap-1.5 pt-0.5">
                    <span>Instructor:</span>
                    <span className="font-medium text-foreground">{s.faculty_name}</span>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2.5">
                  {s.is_open ? (
                    <Link
                      href={`/student/eval/${s.section_subject_id}`}
                      className="btn min-h-11 px-4 py-2 text-xs"
                    >
                      Start evaluation
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-tint-gold px-3 py-1 text-xs font-semibold text-gold-text border border-tint-gold-border">
                      Period closed
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <JoinClassByCodeCard />
        </div>
        }
        completedNode={
        <div className="space-y-6">
      <section id="completed" className="scroll-mt-20 rounded-2xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 px-6 border-b border-tint-sage-border bg-tint-sage">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Completed ({done.length})</h2>
          </div>
          <span className="text-xs text-positive font-medium">
            {done.length > 0 ? 'Receipt issued' : 'Confirmation receipts'}
          </span>
        </div>

        {done.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-foreground">No completed evaluations yet</p>
            <p className="text-xs text-zinc-600 mt-1 max-w-md mx-auto">
              Submitted evaluations and their confirmation receipts appear here once you complete a form.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {done.map((s) => (
              <div
                key={s.section_subject_id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/60 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground text-sm">{s.subject_code}</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-zinc-600 border border-border">
                      {s.section_name}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-foreground">{s.subject_name}</div>
                  <div className="text-xs text-zinc-600 flex items-center gap-1.5 pt-0.5">
                    <span>Instructor:</span>
                    <span className="font-medium text-foreground">{s.faculty_name}</span>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {s.evaluation_id ? (
                    <Link
                      href={`/verify/${s.evaluation_id}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-tint-sage px-3.5 py-1.5 text-xs font-semibold text-positive border border-tint-sage-border hover:border-positive/60 transition-colors"
                    >
                      Submitted · view receipt
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-tint-sage px-3 py-1 text-xs font-semibold text-positive border border-tint-sage-border">
                      Submitted
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {(dash?.past.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="p-4 px-6 border-b border-tint-slate-border bg-tint-slate">
            <h2 className="text-sm font-bold text-foreground">Past semesters</h2>
          </div>
          <div className="divide-y divide-border">
            {(dash?.past ?? []).map((p) => (
              <div
                key={p.semester_id}
                className="p-4 flex items-center justify-between text-xs text-muted-foreground"
              >
                <div className="font-medium text-foreground">
                  {p.academic_year} · {p.term} semester
                </div>
                <div className="tabular-nums">
                  <span className="font-semibold text-foreground">{p.completed}</span> of {p.total}{' '}
                  completed
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
        </div>
        }
      />
    </div>
  );
}
