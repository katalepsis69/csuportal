-- 0013_eval_form_batch.sql
-- One round trip instead of three for the student evaluation form.
--
-- Measured here: a single Supabase read is 131-168ms on a warm connection, but
-- the eval page's three reads together cost ~730ms, because concurrent requests
-- to the origin each open their own TLS connection rather than reusing one.
-- Collapsing them into a single call removes two handshakes from first paint.
--
-- SECURITY INVOKER is deliberate: the function runs under the calling student's
-- RLS, so the drafts policy (student_id = auth.uid(), 0004_drafts_and_hash.sql:25)
-- still applies and one student can never read another's draft. student_evals is
-- already self-filtering on en.student_id = auth.uid() (0006_light_stack.sql:85).

create or replace function public.rpc_eval_form(p_section_subject_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'class', (
      select to_jsonb(v)
      from public.student_evals v
      where v.section_subject_id = p_section_subject_id
      limit 1
    ),
    'questions', coalesce((
      select jsonb_agg(
             jsonb_build_object('id', q.id, 'text', q.text, 'category', q.category)
             order by q.sort_order
           )
      from public.questions q
      where q.active
    ), '[]'::jsonb),
    'draft', (
      select jsonb_build_object(
             'answers', d.answers,
             'comment', d.comment,
             'anonymous', d.anonymous
           )
      from public.drafts d
      where d.section_subject_id = p_section_subject_id
      limit 1
    )
  );
$$;

revoke execute on function public.rpc_eval_form(uuid) from public, anon;
grant execute on function public.rpc_eval_form(uuid) to authenticated;
