-- 0021: Restore 0011 rpc_submit_evaluation validation & completeness guards
-- alongside 0020's auto_label capture on evaluation_comments.

create or replace function public.rpc_submit_evaluation(
  p_section_subject_id uuid,
  p_anonymous boolean,
  p_comment text,
  p_sentiment public.sentiment_label,
  p_sentiment_score numeric,
  p_signature jsonb,
  p_answers jsonb,
  p_payload_hash text default null
)
returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_enrollment public.enrollments;
  v_semester public.semesters;
  v_eval public.evaluations;
  v_count int;
  v_active_count int;
  v_submitted_count int;
begin
  if pg_column_size(p_signature) > 65536 then
    return jsonb_build_object('ok', false, 'error', 'signature_too_large');
  end if;

  if length(coalesce(p_comment, '')) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'comment_too_long');
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_answers');
  end if;

  select * into v_enrollment
  from public.enrollments
  where student_id = auth.uid() and section_subject_id = p_section_subject_id;

  if v_enrollment.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_enrolled');
  end if;

  select s.* into v_semester
  from public.semesters s
  join public.section_subjects ss on ss.semester_id = s.id
  where ss.id = p_section_subject_id;

  if v_semester.id is null or not public.sem_is_open(v_semester) then
    return jsonb_build_object('ok', false, 'error', 'period_closed');
  end if;

  select count(*) into v_count
  from public.evaluations
  where student_id = auth.uid() and section_subject_id = p_section_subject_id;

  if v_count > 0 then
    return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not coalesce(a->>'rating', '') ~ '^[1-5]$'
       or not coalesce(a->>'question_id', '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or not exists (
            select 1 from public.questions q
            where q.id = (a->>'question_id')::uuid and q.active
          )
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_answers');
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    group by a->>'question_id'
    having count(*) > 1
  ) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_answers');
  end if;

  select count(*)::int into v_active_count from public.questions where active;
  select count(distinct (a->>'question_id')::uuid)::int into v_submitted_count
  from jsonb_array_elements(p_answers) a;

  if v_active_count = 0 or v_submitted_count <> v_active_count then
    return jsonb_build_object('ok', false, 'error', 'incomplete_answers');
  end if;

  begin
    insert into public.evaluations (
      enrollment_id, student_id, section_subject_id, semester_id,
      anonymous, signature_points, payload_hash
    ) values (
      v_enrollment.id, auth.uid(), p_section_subject_id, v_semester.id,
      p_anonymous, p_signature, nullif(p_payload_hash, '')
    )
    returning * into v_eval;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end;

  if nullif(btrim(coalesce(p_comment, '')), '') is not null then
    insert into public.evaluation_comments
      (evaluation_id, section_subject_id, semester_id, comment,
       sentiment_label, auto_label, sentiment_score, submitted_at)
    values
      (v_eval.id, p_section_subject_id, v_semester.id, btrim(p_comment),
       coalesce(p_sentiment, 'neutral'), coalesce(p_sentiment, 'neutral'),
       coalesce(p_sentiment_score, 0), now());
  end if;

  insert into public.evaluation_answers (evaluation_id, question_id, rating)
  select v_eval.id,
         (a->>'question_id')::uuid,
         (a->>'rating')::int
  from jsonb_array_elements(p_answers) a;

  delete from public.drafts
  where student_id = auth.uid() and section_subject_id = p_section_subject_id;

  return jsonb_build_object('ok', true, 'evaluation_id', v_eval.id);
end $$;
grant execute on function public.rpc_submit_evaluation(uuid, boolean, text, public.sentiment_label, numeric, jsonb, jsonb, text) to authenticated;
