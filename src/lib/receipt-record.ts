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

export async function loadReceiptRecord(
  id: string,
): Promise<{ row: ReceiptRecord | null; error: { message: string } | null }> {
  const hit = memo.get(id);
  if (hit) return { row: hit, error: null };

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data, error } = await supabase.rpc('rpc_receipt_for', { p_evaluation_id: id });
  if (error) return { row: null, error };

  const row = data as ReceiptRecord | null;
  if (row?.evaluation_id) memo.set(id, row);
  return { row, error: null };
}
