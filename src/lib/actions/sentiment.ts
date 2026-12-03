'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { dropListCache } from '@/lib/cache';
import { createClient } from '@/lib/supabase/server';
import type { SentimentLabel } from '@/lib/types';

export type SentimentActionResult = { ok?: boolean; error?: string; message?: string };

const VALID_LABELS = new Set<SentimentLabel>(['positive', 'neutral', 'negative']);

function refreshSentimentViews() {
  revalidatePath('/admin');
  revalidatePath('/dean');
  revalidatePath('/dean/history');
  revalidatePath('/faculty');
  revalidatePath('/reports');
  dropListCache();
}

function slugifyLanguage(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function auditDeanAction(
  supabase: Awaited<ReturnType<typeof createClient>>,
  action: string,
  details: Record<string, unknown>,
  error: string | null,
) {
  await supabase.from('admin_audit').insert({ action, details, error });
  refreshSentimentViews();
}

/** Add a new language box (e.g. Maguindanaon, Cebuano, Hiligaynon). Dean/admin only. */
export async function addSentimentLanguage(name: string): Promise<SentimentActionResult> {
  const user = await requireRole('dean', 'admin');
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 40) {
    return { error: 'Language name must be 2-40 characters.' };
  }
  const slug = slugifyLanguage(clean);
  if (!slug) return { error: 'Use letters or numbers in the language name.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('sentiment_languages')
    .insert({ name: clean, slug, created_by: user.id });

  const errMsg = error
    ? error.message.includes('duplicate') || error.code === '23505'
      ? `"${clean}" already exists.`
      : error.message
    : null;
  await auditDeanAction(supabase, 'sentiment_language_add', { name: clean, slug }, errMsg);
  return errMsg ? { error: errMsg } : { ok: true, message: `${clean} added.` };
}

/** Add or update a word or phrase inside a language + polarity box. Dean/admin only. */
export async function saveSentimentTerm(input: {
  languageId: string;
  term: string;
  polarity: SentimentLabel;
}): Promise<SentimentActionResult> {
  const user = await requireRole('dean', 'admin');
  if (!VALID_LABELS.has(input.polarity)) return { error: 'Invalid polarity.' };
  const normalized = input.term.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized.length < 2 || normalized.length > 80) {
    return { error: 'Word or phrase must be 2-80 characters.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('sentiment_terms').upsert(
    {
      language_id: input.languageId,
      term: normalized,
      polarity: input.polarity,
      added_by: user.id,
    },
    { onConflict: 'language_id,term' },
  );

  const errMsg = error?.message ?? null;
  await auditDeanAction(
    supabase,
    'sentiment_term_save',
    { language_id: input.languageId, term: normalized, polarity: input.polarity },
    errMsg,
  );
  return errMsg ? { error: errMsg } : { ok: true, message: `"${normalized}" saved.` };
}

/** Batch add or update multiple words/phrases in one request. Dean/admin only. */
export async function saveSentimentTermsBatch(
  items: { languageId: string; term: string; polarity: SentimentLabel }[],
): Promise<SentimentActionResult> {
  const user = await requireRole('dean', 'admin');
  if (!Array.isArray(items) || items.length === 0) {
    return { error: 'Pick at least one word to save.' };
  }

  const deduped = new Map<string, { language_id: string; term: string; polarity: SentimentLabel; added_by: string }>();
  for (const item of items) {
    if (!VALID_LABELS.has(item.polarity)) return { error: 'Invalid polarity.' };
    const normalized = item.term.trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalized.length < 2 || normalized.length > 80) {
      return { error: `"${normalized || item.term}" must be 2-80 characters.` };
    }
    deduped.set(`${item.languageId}:${normalized}`, {
      language_id: item.languageId,
      term: normalized,
      polarity: item.polarity,
      added_by: user.id,
    });
  }

  const rows = [...deduped.values()];
  const supabase = await createClient();
  const { error } = await supabase
    .from('sentiment_terms')
    .upsert(rows, { onConflict: 'language_id,term' });

  const errMsg = error?.message ?? null;
  await auditDeanAction(
    supabase,
    'sentiment_terms_batch_save',
    { count: rows.length, terms: rows.map((r) => ({ term: r.term, polarity: r.polarity })) },
    errMsg,
  );
  return errMsg ? { error: errMsg } : { ok: true, message: `${rows.length} word${rows.length === 1 ? '' : 's'} saved.` };
}

/** Remove a word or phrase from the sentiment dictionary. Dean/admin only. */
export async function deleteSentimentTerm(termId: string): Promise<SentimentActionResult> {
  await requireRole('dean', 'admin');
  const supabase = await createClient();
  const { error } = await supabase.from('sentiment_terms').delete().eq('id', termId);
  const errMsg = error?.message ?? null;
  await auditDeanAction(supabase, 'sentiment_term_delete', { term_id: termId }, errMsg);
  return errMsg ? { error: errMsg } : { ok: true, message: 'Word removed.' };
}

/** Faculty flag a comment for Dean review without changing their own published scores. */
export async function suggestCommentSentiment(
  commentId: string,
  label: SentimentLabel,
): Promise<SentimentActionResult> {
  await requireRole('faculty');
  if (!VALID_LABELS.has(label)) return { error: 'Invalid sentiment label.' };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('rpc_suggest_comment_sentiment', {
    p_comment_id: commentId,
    p_label: label,
  });
  if (error) return { error: error.message };
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) return { error: res?.error ?? 'Could not send suggestion.' };
  refreshSentimentViews();
  return { ok: true, message: 'Suggestion sent to Dean for review.' };
}

/** Dean confirms or corrects a comment's whole sentiment label (updates charts immediately). */
export async function reviewCommentSentiment(
  commentId: string,
  label: SentimentLabel,
): Promise<SentimentActionResult> {
  await requireRole('dean', 'admin');
  if (!VALID_LABELS.has(label)) return { error: 'Invalid sentiment label.' };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('rpc_review_comment_sentiment', {
    p_comment_id: commentId,
    p_label: label,
  });
  if (error) return { error: error.message };
  const res = data as { ok?: boolean; error?: string } | null;
  const errMsg = res?.ok ? null : (res?.error ?? 'Could not save review.');
  await auditDeanAction(supabase, 'sentiment_comment_review', { comment_id: commentId, label }, errMsg);
  return errMsg ? { error: errMsg } : { ok: true, message: 'Comment sentiment updated.' };
}
