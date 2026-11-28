-- 0011: audit remediation (2026-11-28)
-- 1) profiles.year_level + handle_new_user persistence
-- 2) rpc_public_programs for anon-safe student signup catalog
-- 3) rpc_set_current_semester for atomic single-current flip
-- 4) rpc_submit_evaluation safe UUID validation + completeness check
-- 5) rpc_faculty_overview per_subject scoped by section_subject + bounded comment lists

-- ── 1. profiles.year_level ──────────────────────────────────────────────────

alter table public.profiles add column if not exists year_level integer
  check (year_level between 1 and 5);

create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name, student_no, year_level)
  values (
    new.id,
    'student',
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    nullif(new.raw_user_meta_data->>'student_no', ''),
    case
      when coalesce(new.raw_user_meta_data->>'year_level', '') ~ '^[1-5]$'
        then (new.raw_user_meta_data->>'year_level')::int
      else null
    end
  );
  return new;
end $$;

-- ── 2. public programs catalog (non-PII, anon-readable for signup) ──────────

create or replace function public.rpc_public_programs()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name) order by p.code),
    '[]'::jsonb
  )
  from public.programs p;
$$;
revoke all on function public.rpc_public_programs() from public;
grant execute on function public.rpc_public_programs() to anon, authenticated;

-- ── 3. atomic current-semester switch ───────────────────────────────────────

create or replace function public.rpc_set_current_semester(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid() and pr.role = 'admin'
  ) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if not exists (select 1 from public.semesters where id = p_id) then
    return jsonb_build_object('ok', false, 'error', 'semester_not_found');
  end if;

  update public.semesters set is_current = false where is_current and id <> p_id;
  update public.semesters set is_current = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_set_current_semester(uuid) from public, anon;
grant execute on function public.rpc_set_current_semester(uuid) to authenticated;

-- ── 4. rpc_submit_evaluation: safe UUID check + completeness ────────────────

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
       sentiment_label, sentiment_score, submitted_at)
    values
      (v_eval.id, p_section_subject_id, v_semester.id, btrim(p_comment),
       coalesce(p_sentiment, 'neutral'), coalesce(p_sentiment_score, 0), now());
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

-- ── 5. rpc_faculty_overview: preserve semester boundary + list 0-eval loads ─

create or replace function public.rpc_faculty_overview(p_semester_id uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'per_question', (select coalesce(jsonb_agg(row_to_json(t) order by t.sort_order), '[]'::jsonb) from (
      select q.id, q.text, q.category, q.sort_order,
             round(avg(a.rating)::numeric, 2)::float8 as avg_rating,
             count(a.id)::int as responses
      from public.faculty_evaluations fe
      join public.evaluation_answers a on a.evaluation_id = fe.id
      join public.questions q on q.id = a.question_id
      where p_semester_id is null or fe.semester_id = p_semester_id
      group by q.id
    ) t),
    'per_subject', (select coalesce(jsonb_agg(row_to_json(t) order by t.academic_year desc, t.term, t.subject_code, t.section_name), '[]'::jsonb) from (
      select ss.id as section_subject_id,
             sub.code as subject_code,
             sub.name as subject_name,
             sec.name as section_name,
             s.academic_year,
             s.term,
             count(distinct e.id)::int as evals,
             round(avg(a.rating)::numeric, 2)::float8 as avg_rating
      from public.section_subjects ss
      join public.subjects sub on sub.id = ss.subject_id
      join public.sections sec on sec.id = ss.section_id
      join public.semesters s on s.id = ss.semester_id
      left join public.evaluations e on e.section_subject_id = ss.id
      left join public.evaluation_answers a on a.evaluation_id = e.id
      where ss.faculty_id = auth.uid()
        and (p_semester_id is null or ss.semester_id = p_semester_id)
      group by ss.id, sub.code, sub.name, sec.name, s.academic_year, s.term
    ) t),
    'sentiment', (select jsonb_build_object(
        'positive', count(*) filter (where sentiment_label = 'positive'),
        'neutral',  count(*) filter (where sentiment_label = 'neutral'),
        'negative', count(*) filter (where sentiment_label = 'negative')
      ) from public.faculty_evaluations
      where p_semester_id is null or semester_id = p_semester_id),
    'comments', (select coalesce(jsonb_agg(row_to_json(t) order by t.at desc), '[]'::jsonb) from (
      select comment, sentiment_label as label, submitted_at as at
      from public.faculty_evaluations
      where (p_semester_id is null or semester_id = p_semester_id)
        and comment is not null
      order by submitted_at desc
      limit 100
    ) t),
    'overall', (select round(avg(a.rating)::numeric, 2)::float8
      from public.faculty_evaluations fe
      join public.evaluation_answers a on a.evaluation_id = fe.id
      where p_semester_id is null or fe.semester_id = p_semester_id)
  );
$$;

-- ── 6. bound comment payloads in rpc_sentiment_report and rpc_history ───────

create or replace function public.rpc_sentiment_report(p_semester_id uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with sid as (
    select coalesce(p_semester_id, (select id from public.semesters where is_current limit 1)) as id
  ),
  c as (
    select cm.comment, cm.sentiment_label, cm.sentiment_score, cm.submitted_at,
           p.full_name as faculty_name, sub.code as subject_code
    from public.evaluation_comments cm
    join public.section_subjects ss on ss.id = cm.section_subject_id
    join public.subjects sub on sub.id = ss.subject_id
    join public.profiles p on p.id = ss.faculty_id
    cross join sid
    where cm.semester_id = sid.id
  )
  select case
    when exists (select 1 from public.profiles pr
                 where pr.id = auth.uid() and pr.role in ('dean', 'admin')) then
      jsonb_build_object(
        'counts', (select jsonb_build_object(
            'positive', count(*) filter (where sentiment_label = 'positive'),
            'neutral',  count(*) filter (where sentiment_label = 'neutral'),
            'negative', count(*) filter (where sentiment_label = 'negative')
          ) from c),
        'comments', (select coalesce(jsonb_agg(row_to_json(t) order by t.submitted_at desc), '[]'::jsonb) from (
          select comment, sentiment_label as label, sentiment_score,
                 faculty_name, subject_code, submitted_at
          from c
          order by submitted_at desc
          limit 200
        ) t)
      )
    else jsonb_build_object(
      'counts', jsonb_build_object('positive', 0, 'neutral', 0, 'negative', 0),
      'comments', '[]'::jsonb)
  end;
$$;
revoke execute on function public.rpc_sentiment_report(uuid) from public, anon;
grant execute on function public.rpc_sentiment_report(uuid) to authenticated;

create or replace function public.rpc_history(
  p_academic_year text default null,
  p_term public.semester_term default null,
  p_subject_id uuid default null,
  p_faculty_id uuid default null
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.profiles pr
                 where pr.id = auth.uid() and pr.role in ('dean', 'admin')) then (
    select case
      when p_academic_year is null then (
        select coalesce(jsonb_agg(row_to_json(t) order by t.academic_year desc), '[]'::jsonb) from (
          select s.academic_year,
                 count(distinct e.id)::int as evals,
                 round(avg(a.rating)::numeric, 2)::float8 as avg_rating
          from public.semesters s
          left join public.evaluations e on e.semester_id = s.id
          left join public.evaluation_answers a on a.evaluation_id = e.id
          group by s.academic_year
        ) t)
      when p_term is null then (
        select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
          select s.id as semester_id, s.term,
                 count(distinct e.id)::int as evals,
                 round(avg(a.rating)::numeric, 2)::float8 as avg_rating
          from public.semesters s
          left join public.evaluations e on e.semester_id = s.id
          left join public.evaluation_answers a on a.evaluation_id = e.id
          where s.academic_year = p_academic_year
          group by s.id, s.term
        ) t)
      when p_faculty_id is not null then (
        select jsonb_build_object(
          'per_question', (select coalesce(jsonb_agg(row_to_json(t) order by t.sort_order), '[]'::jsonb) from (
            select q.text, q.category, q.sort_order,
                   round(avg(a.rating)::numeric, 2)::float8 as avg_rating,
                   count(a.id)::int as responses
            from public.evaluations e
            join public.evaluation_answers a on a.evaluation_id = e.id
            join public.questions q on q.id = a.question_id
            join public.section_subjects ss on ss.id = e.section_subject_id
            join public.semesters s on s.id = ss.semester_id
            where s.academic_year = p_academic_year and s.term = p_term
              and (p_subject_id is null or ss.subject_id = p_subject_id)
              and ss.faculty_id = p_faculty_id
            group by q.id
          ) t),
          'comments', (select coalesce(jsonb_agg(row_to_json(t) order by t.at desc), '[]'::jsonb) from (
            select c.comment, c.sentiment_label as label, c.submitted_at as at
            from public.evaluation_comments c
            join public.section_subjects ss on ss.id = c.section_subject_id
            join public.semesters s on s.id = c.semester_id
            where s.academic_year = p_academic_year and s.term = p_term
              and (p_subject_id is null or ss.subject_id = p_subject_id)
              and ss.faculty_id = p_faculty_id
            order by c.submitted_at desc
            limit 100
          ) t)
        )
      )
      when p_subject_id is null then (
        select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
          select sub.id as subject_id, sub.code, sub.name,
                 count(distinct e.id)::int as evals,
                 round(avg(a.rating)::numeric, 2)::float8 as avg_rating
          from public.section_subjects ss
          join public.subjects sub on sub.id = ss.subject_id
          join public.semesters s on s.id = ss.semester_id
          left join public.evaluations e on e.section_subject_id = ss.id
          left join public.evaluation_answers a on a.evaluation_id = e.id
          where s.academic_year = p_academic_year and s.term = p_term
          group by sub.id, sub.code, sub.name
        ) t)
      else (
        select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
          select p.id as faculty_id, p.full_name, ss.id as section_subject_id,
                 sub.code, sec.name as section_name,
                 count(distinct e.id)::int as evals,
                 round(avg(a.rating)::numeric, 2)::float8 as avg_rating
          from public.section_subjects ss
          join public.subjects sub on sub.id = ss.subject_id
          join public.sections sec on sec.id = ss.section_id
          join public.profiles p on p.id = ss.faculty_id
          join public.semesters s on s.id = ss.semester_id
          left join public.evaluations e on e.section_subject_id = ss.id
          left join public.evaluation_answers a on a.evaluation_id = e.id
          where s.academic_year = p_academic_year and s.term = p_term
            and ss.subject_id = p_subject_id
          group by p.id, p.full_name, ss.id, sub.code, sec.name
        ) t)
    end)
    else '{}'::jsonb
  end;
$$;
revoke all on function public.rpc_history(text, public.semester_term, uuid, uuid) from public, anon;
grant execute on function public.rpc_history(text, public.semester_term, uuid, uuid) to authenticated;
