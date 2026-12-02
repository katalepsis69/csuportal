import Link from 'next/link';
import { redirect } from 'next/navigation';
import EvalForm from '@/components/EvalForm';
import { DbNotice } from '@/components/DbNotice';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Shape returned by rpc_eval_form (supabase/migrations/0013_eval_form_batch.sql). */
type EvalFormPayload = {
  class: {
    subject_code: string;
    subject_name: string;
    section_name: string;
    faculty_name: string;
    is_open: boolean;
    closes_at: string | null;
    evaluation_id: string | null;
  } | null;
  questions: { id: string; text: string; category: string }[] | null;
  draft: {
    answers: { question_id: string; rating: number }[];
    comment: string | null;
    anonymous: boolean;
  } | null;
};

export default async function EvalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) redirect('/student');
  const supabase = await createClient();

  // rpc_eval_form folds the class row, the active rubric and this student's
  // draft into one round trip. Three concurrent reads cost ~730ms here because
  // each opens its own TLS connection; one costs ~170ms. SECURITY INVOKER keeps
  // the caller's RLS active, so the draft is still only ever this student's.
  const [
    _profile,
    { data: payload, error: formError },
  ] = await Promise.all([
    requireRole('student'),
    supabase.rpc('rpc_eval_form', { p_section_subject_id: id }),
  ]);
  void _profile;

  const loadError = formError;
  if (loadError) {
    return (
      <div className="space-y-4 max-w-xl mx-auto">
        <h1 className="text-xl font-semibold">Faculty Evaluation</h1>
        <DbNotice detail={loadError.message} />
      </div>
    );
  }
  const form = payload as EvalFormPayload | null;
  const row = form?.class ?? null;
  const questionsData = form?.questions ?? null;
  const draft = form?.draft ?? null;

  if (row?.evaluation_id) redirect(`/verify/${row.evaluation_id}`);

  if (!row || !row.is_open) {
    return (
      <div className="card max-w-xl mx-auto text-center space-y-4 py-10">
        <h1 className="font-display text-lg font-semibold text-foreground">
          Evaluation unavailable
        </h1>
        <p className="text-xs text-zinc-600 max-w-md mx-auto">
          {row
            ? `The evaluation window for ${row.subject_code} (${row.subject_name}) is currently closed.`
            : 'This subject is not assigned to your account for the current semester.'}
        </p>
        <div>
          <Link href="/student" className="btn inline-flex">
            Back to evaluations
          </Link>
        </div>
      </div>
    );
  }

  const questions = (questionsData ?? []) as { id: string; text: string; category: string }[];

  if (questions.length === 0) {
    return (
      <div className="card text-center py-10 max-w-xl mx-auto">
        <p className="text-sm font-semibold text-foreground">This questionnaire is not configured</p>
        <p className="text-xs text-muted-foreground mt-1">
          No evaluation questions are active yet. The college office must publish the rubric before
          submissions can be accepted.
        </p>
      </div>
    );
  }

  return (
    <EvalForm
      sectionSubjectId={id}
      subjectCode={row.subject_code}
      subjectName={row.subject_name}
      sectionName={row.section_name}
      facultyName={row.faculty_name}
      closesAt={row.closes_at}
      questions={questions}
      draft={draft ?? null}
    />
  );
}
