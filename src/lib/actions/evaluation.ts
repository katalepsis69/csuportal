'use server';

import { revalidatePath } from 'next/cache';
import { getSentimentDictionary } from '@/lib/cache';
import { z } from 'zod';

export type SubmitInput = {
  sectionSubjectId: string;
  anonymous: boolean;
  comment: string;
  signaturePoints: { x: number; y: number }[][];
  answers: { question_id: string; rating: number }[];
  payloadHash?: string;
};

export type DraftInput = {
  sectionSubjectId: string;
  anonymous: boolean;
  comment: string;
  answers: { question_id: string; rating: number }[];
};

export type SubmitResult = { ok: boolean; error?: string; evaluationId?: string };

// trust boundary schemas (client payloads are untrusted by definition)
const SubmitSchema = z.object({
  sectionSubjectId: z.string().uuid(),
  anonymous: z.boolean(),
  comment: z.string().max(2000, 'Comment is too long (max 2,000 characters).'),
  signaturePoints: z
    .array(z.array(z.object({ x: z.number(), y: z.number() })))
    .max(200, 'Signature has too many strokes.'),
  answers: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        rating: z.number().int().min(1).max(5),
      }),
    )
    .max(200),
  payloadHash: z.string().max(128).optional(),
});

const DraftSchema = z.object({
  sectionSubjectId: z.string().uuid(),
  anonymous: z.boolean(),
  comment: z.string().max(2000, 'Comment is too long (max 2,000 characters).'),
  answers: z
    .array(z.object({ question_id: z.string().uuid(), rating: z.number().int().min(1).max(5) }))
    .max(200),
});

const FRIENDLY: Record<string, string> = {
  not_enrolled: 'You are not enrolled in this subject.',
  period_closed: 'The evaluation period is closed.',
  already_submitted: 'You already submitted an evaluation for this subject.',
  comment_too_long: 'Comment is too long (max 2,000 characters).',
  payload_too_large: 'Draft is too large.',
  signature_too_large: 'Signature is too large. Please clear and draw a simpler signature.',
  invalid_answers: 'One or more question ratings are invalid.',
  duplicate_answers: 'Duplicate ratings were submitted for a question.',
  incomplete_answers: 'Please rate all active questions.',
};

async function getClient() {
  const { createClient } = await import('@/lib/supabase/server');
  return createClient();
}

/**
 * Submits through rpc_submit_evaluation — one atomic transaction.
 * RLS re-checks ownership on every insert (invoker rights), so even a
 * tampered client can only submit its own enrolled subjects.
 */
export async function submitEvaluation(input: SubmitInput): Promise<SubmitResult> {
  const supabase = await getClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, error: 'Please sign in again.' };

  // trust boundary: validate shape before it reaches the RPC
  const parsed = SubmitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Invalid submission payload.' };
  const valid = parsed.data;

  if (valid.signaturePoints.length === 0) {
    return { ok: false, error: 'Signature is required.' };
  }
  if (valid.answers.length === 0) {
    return { ok: false, error: 'Please rate all questions.' };
  }

  // server-side lexicon is authoritative; the client tag is display-only
  const [{ classifyComment }, dictRes] = await Promise.all([
    import('@/lib/sentiment'),
    getSentimentDictionary(),
  ]);
  const sentiment = await classifyComment(valid.comment, dictRes.data);

  const { data, error } = await supabase.rpc('rpc_submit_evaluation', {
    p_section_subject_id: valid.sectionSubjectId,
    p_anonymous: valid.anonymous,
    p_comment: valid.comment,
    p_sentiment: sentiment?.label ?? 'neutral',
    p_sentiment_score: sentiment?.score ?? 0,
    p_signature: valid.signaturePoints,
    p_answers: valid.answers,
    p_payload_hash: valid.payloadHash ?? null,
  });

  if (error) return { ok: false, error: error.message };

  const result = data as { ok: boolean; error?: string; evaluation_id?: string };
  if (!result?.ok) {
    return { ok: false, error: FRIENDLY[result?.error ?? ''] ?? 'Submission failed.' };
  }
  revalidatePath('/student');
  revalidatePath('/faculty');
  revalidatePath('/dean');
  revalidatePath('/reports');
  return { ok: true, evaluationId: result.evaluation_id };
}

/** Upserts the student's draft for one subject (RLS: own drafts only). */
export async function saveDraft(input: DraftInput): Promise<SubmitResult> {
  const supabase = await getClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, error: 'Please sign in again.' };

  // trust boundary: validate shape before it reaches the RPC
  const parsed = DraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Could not save draft.' };
  const valid = parsed.data;

  const { data, error } = await supabase.rpc('rpc_save_draft', {
    p_section_subject_id: valid.sectionSubjectId,
    p_answers: valid.answers,
    p_comment: valid.comment,
    p_anonymous: valid.anonymous,
  });

  if (error) return { ok: false, error: error.message };

  const result = data as SubmitResult;
  if (!result?.ok) {
    return { ok: false, error: FRIENDLY[result?.error ?? ''] ?? 'Could not save draft.' };
  }
  return { ok: true };
}

export type JoinClassResult = {
  ok: boolean;
  error?: string;
  alreadyEnrolled?: boolean;
  classLabel?: string;
};

/** Enrolls the signed-in student into a current-semester class by its join code. */
export async function joinClassByCode(code: string): Promise<JoinClassResult> {
  const normalized = code.trim().toUpperCase();
  if (normalized.length < 4 || normalized.length > 24) {
    return { ok: false, error: 'Enter the class join code from your instructor or college office.' };
  }

  const supabase = await getClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, error: 'Please sign in again.' };

  const { data, error } = await supabase.rpc('rpc_join_class_by_code', {
    p_code: normalized,
  });
  if (error) return { ok: false, error: error.message };

  const res = data as {
    ok?: boolean;
    error?: string;
    already_enrolled?: boolean;
    class_section?: string;
    class?: {
      subject_code?: string;
      subject_name?: string;
      section_name?: string;
      faculty_name?: string;
    };
  } | null;

  if (!res?.ok) {
    if (res?.error === 'invalid_code') {
      return { ok: false, error: 'No active class matches that code for the current semester.' };
    }
    if (res?.error === 'profile_incomplete') {
      return {
        ok: false,
        error: 'Set your program, year level, and set in Settings before joining a class with a code.',
      };
    }
    if (res?.error === 'section_mismatch') {
      return {
        ok: false,
        error: `This join code belongs to ${res.class_section ?? 'another set or program'}. You can only join classes for your own set.`,
      };
    }
    if (res?.error === 'forbidden') {
      return {
        ok: false,
        error: 'Only student accounts can join with a code (another browser tab may be signed in as Dean or Faculty).',
      };
    }
    if (res?.error === 'unauthenticated') {
      return { ok: false, error: 'Please sign in again.' };
    }
    return { ok: false, error: 'Could not join class right now.' };
  }

  revalidatePath('/student');
  const label = res.class
    ? `${res.class.subject_code} (${res.class.section_name}) · ${res.class.faculty_name}`
    : 'class';
  return {
    ok: true,
    alreadyEnrolled: Boolean(res.already_enrolled),
    classLabel: label,
  };
}
