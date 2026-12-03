import { createClient } from '@supabase/supabase-js';

export type ReceiptRecord = {
  evaluation_id: string;
  payload_hash: string | null;
  submitted_at: string | null;
  section_subject_id: string;
  semester_id: string;
};

/**
 * Reads the non-identifying receipt columns through rpc_receipt_for under the
 * anon role — a SECURITY DEFINER function that returns no student identity and
 * no comment text, so the service role is never needed here.
 *
 * The row is memoised for the process lifetime because a receipt cannot change:
 * `evaluations` has no UPDATE or DELETE policy (0001_rls_and_functions.sql), so
 * this is an exact cache, not a TTL guess. A miss is never stored.
 */
const memo = new Map<string, ReceiptRecord>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH_RE = /^[0-9a-f]{12,64}$/i;

export async function loadReceiptRecord(
  rawId: string,
): Promise<{ row: ReceiptRecord | null; error: { message: string } | null }> {
  const id = rawId.trim().toLowerCase();
  const hit = memo.get(id);
  if (hit) return { row: hit, error: null };

  if (!UUID_RE.test(id) && !HASH_RE.test(id)) {
    return { row: null, error: null };
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data, error } = UUID_RE.test(id)
    ? await supabase.rpc('rpc_receipt_for', { p_evaluation_id: id })
    : await supabase.rpc('rpc_receipt_by_code', { p_code: id });
  if (error) return { row: null, error };

  const row = data as ReceiptRecord | null;
  if (row?.evaluation_id) {
    memo.set(id, row);
    if (id !== row.evaluation_id) memo.set(row.evaluation_id.toLowerCase(), row);
  }
  return { row, error: null };
}
