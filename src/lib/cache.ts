import { createClient } from '@/lib/supabase/server';
import type { Semester, SentimentDictionary, SentimentLanguage, SentimentTerm } from '@/lib/types';

/**
 * One Supabase round trip from this region costs ~280ms while the tables hold
 * tens of rows, so query *execution* is noise and the page budget is really
 * "how many round trips before first paint". Every dashboard needs the semester
 * list (and reports need the faculty picker) purely to decide what to ask for
 * next — that makes them a dependency edge in front of the interesting query.
 *
 * Memoising them collapses that edge to zero. Safe to share the entry across
 * signed-in users: both underlying policies are
 * `for select to authenticated using (true)` (0001_rls_and_functions.sql:52,
 * :70), so the row set cannot vary by caller. Rows that ARE caller-scoped
 * (evaluations, receipts, dashboards) must never go through here.
 *
 * Writes drop the memo. TTL is the backstop for a write that missed a drop.
 */
const TTL_MS = 60_000;

type Entry<T> = { at: number; value: T };
const memo = new Map<string, Entry<unknown>>();

function fresh<T>(key: string): T | undefined {
  const hit = memo.get(key) as Entry<T> | undefined;
  if (!hit || Date.now() - hit.at > TTL_MS) return undefined;
  return hit.value;
}

function remember<T>(key: string, value: T): T {
  memo.set(key, { at: Date.now(), value });
  return value;
}

/** Called by admin CRUD and submission paths after anything these lists show. */
export function dropListCache() {
  memo.clear();
}

export type FacultyOption = { id: string; full_name: string };

/** Newest-first semesters. `null` data plus a message mirrors the Supabase error shape. */
export async function getSemesters(): Promise<{ data: Semester[] | null; error: { message: string } | null }> {
  const hit = fresh<{ data: Semester[] | null; error: { message: string } | null }>('semesters');
  if (hit) return hit;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('semesters')
    .select('id, academic_year, term, is_current, is_open, manual_override, opens_at, closes_at')
    .order('academic_year', { ascending: false });
  if (error) return { data: null, error };
  return remember('semesters', { data: (data ?? []) as Semester[], error: null });
}

/** Faculty names for the report picker and the admin directory header count. */
export async function getFacultyOptions(): Promise<{ data: FacultyOption[] | null; error: { message: string } | null }> {
  const hit = fresh<{ data: FacultyOption[] | null; error: { message: string } | null }>('faculty');
  if (hit) return hit;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('role', 'faculty')
    .order('full_name');
  if (error) return { data: null, error };
  return remember('faculty', { data: (data ?? []) as FacultyOption[], error: null });
}

/** Curated sentiment languages and terms (safe cross-user cache: public to authenticated). */
export async function getSentimentDictionary(): Promise<{
  data: SentimentDictionary | null;
  error: { message: string } | null;
}> {
  const hit = fresh<{ data: SentimentDictionary | null; error: { message: string } | null }>('sentiment_dict');
  if (hit) return hit;
  const supabase = await createClient();
  const [langsRes, termsRes] = await Promise.all([
    supabase.from('sentiment_languages').select('id, name, slug').order('created_at'),
    supabase.from('sentiment_terms').select('id, language_id, term, polarity').order('term'),
  ]);
  if (langsRes.error) return { data: null, error: langsRes.error };
  if (termsRes.error) return { data: null, error: termsRes.error };
  return remember('sentiment_dict', {
    data: {
      languages: (langsRes.data ?? []) as SentimentLanguage[],
      terms: (termsRes.data ?? []) as SentimentTerm[],
    },
    error: null,
  });
}
