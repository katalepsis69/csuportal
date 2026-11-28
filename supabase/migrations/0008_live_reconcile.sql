-- 0008: live reconciliation (2026-11-09 audit)
-- The live project applied a differently-named 0007 (authz hardening, from the
-- Sept 30 fix branch) that this repo never recorded, while this repo's
-- 0007_production_hardening.sql was never applied. A fresh clone replaying only
-- the repo's files would build a schema that (a) trusts signup metadata for
-- roles, (b) has an unbound comment-insert policy, (c) returns the wrong
-- rpc_receipt_for shape for the deployed /verify page, and (d) carries the
-- rpc_history branch-order bug. This file asserts the reconciled state: the
-- Sept hardening merged with the production additions, in repo-tracked form.
-- Idempotent: safe to re-run.

-- ── 1. public receipt read: app contract shape ──────────────────────────────
-- The deployed /verify/[id] reads rpc_receipt_for expecting ONE jsonb object
-- keyed evaluation_id. The live function returned TABLE(id ...) — an array —
-- so every receipt verified as not-found. Different return type means
-- create-or-replace cannot fix it: drop, then recreate.

drop function if exists public.rpc_receipt_for(uuid);

create or replace function public.rpc_receipt_for(p_evaluation_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'evaluation_id',      e.id,
    'payload_hash',       e.payload_hash,
    'submitted_at',       e.submitted_at,
    'section_subject_id', e.section_subject_id,
    'semester_id',        e.semester_id
  )
  from public.evaluations e
  where e.id = p_evaluation_id;
$$;
revoke all on function public.rpc_receipt_for(uuid) from public;
grant execute on function public.rpc_receipt_for(uuid) to anon, authenticated;

-- ── 2. one current semester: single canonical index ─────────────────────────
-- The authz migration created semesters_one_current_idx; production named the
-- same constraint semesters_single_current. Keep exactly one.

drop index if exists public.semesters_one_current_idx;
create unique index if not exists semesters_single_current
  on public.semesters (is_current)
  where is_current;

-- ── 3. evaluation_comments FK indexes (Postgres does not index FKs) ─────────

create index if not exists evaluation_comments_section_subject_id_idx
  on public.evaluation_comments (section_subject_id);
create index if not exists evaluation_comments_semester_id_idx
  on public.evaluation_comments (semester_id);

-- ── 4. rpc_history: detail wins when a faculty is named ─────────────────────
-- 0006 tested p_subject_id before p_faculty_id, so the dean dossier drawer was
-- handed the subject list instead of the faculty detail.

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

-- ── 5. rpc_student_dashboard: expose the evaluation id ──────────────────────

create or replace function public.rpc_student_dashboard()
returns jsonb language sql stable set search_path = '' as $$
  with cur as (
    select * from public.semesters where is_current
    order by academic_year desc, term desc limit 1
  )
  select jsonb_build_object(
    'current_semester', (select to_jsonb(cur) from cur),
    'subjects', (select coalesce(jsonb_agg(row_to_json(t) order by t.subject_code), '[]'::jsonb) from (
      select v.section_subject_id, v.subject_code, v.subject_name, v.section_name,
             v.faculty_name, v.is_open, v.closes_at, v.evaluation_id,
             v.evaluation_id is not null as completed
      from public.student_evals v cross join cur
      where v.semester_id = cur.id
    ) t),
    'past', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
      select v.semester_id, s.academic_year, s.term,
             count(*) filter (where v.evaluation_id is not null) as completed,
             count(*) as total
      from public.student_evals v
      join public.semesters s on s.id = v.semester_id
      cross join cur
      where v.semester_id <> cur.id
      group by v.semester_id, s.academic_year, s.term
    ) t)
  );
$$;

-- ── 6. rpc_submit_evaluation: Sept strictness + friendly duplicate ──────────
-- From the authz hardening: signature size cap, invalid/duplicate answers
-- rejected outright. New (audit P3): a lost race on the unique constraint
-- returns the friendly already_submitted instead of a raw PostgREST error.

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
begin
  -- 64KB jsonb ceiling; the zod boundary caps strokes at 200, this guards the
  -- direct-API path. Raise if legitimate signatures ever need more.
  if pg_column_size(p_signature) > 65536 then
    return jsonb_build_object('ok', false, 'error', 'signature_too_large');
  end if;

  if length(coalesce(p_comment, '')) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'comment_too_long');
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

  -- strict answers: reject instead of silently dropping
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not coalesce(a->>'rating', '') ~ '^[1-5]$'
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
    -- concurrent double-submit: the count check above can interleave; the
    -- evaluations_unique constraint is the real guard. Report it kindly.
    when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end;

  -- comment lives apart from identity: this table has no student column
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

  if not exists (select 1 from public.evaluation_answers where evaluation_id = v_eval.id) then
    raise exception 'no valid answers';
  end if;

  delete from public.drafts
  where student_id = auth.uid() and section_subject_id = p_section_subject_id;

  return jsonb_build_object('ok', true, 'evaluation_id', v_eval.id);
end $$;
grant execute on function public.rpc_submit_evaluation(uuid, boolean, text, public.sentiment_label, numeric, jsonb, jsonb, text) to authenticated;

-- ── 7. signup cannot mint staff roles (repo copy of the live fix) ───────────

create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name, student_no)
  values (
    new.id,
    'student',
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    nullif(new.raw_user_meta_data->>'student_no', '')
  );
  return new;
end $$;

-- ── 8. comments: attribution bound to the evaluation row ────────────────────

drop policy if exists comments_student_insert on public.evaluation_comments;
create policy comments_student_insert on public.evaluation_comments
  for insert to authenticated
  with check (
    exists (
      select 1 from public.evaluations e
      where e.id = evaluation_comments.evaluation_id
        and e.student_id = (select auth.uid())
        and e.section_subject_id = evaluation_comments.section_subject_id
        and e.semester_id = evaluation_comments.semester_id
    )
  );

-- ── 9. answers: the evaluation window must still be open ────────────────────

drop policy if exists answers_student_insert on public.evaluation_answers;
create policy answers_student_insert on public.evaluation_answers
  for insert to authenticated
  with check (
    exists (
      select 1 from public.evaluations e
      join public.section_subjects ss on ss.id = e.section_subject_id
      join public.semesters s on s.id = e.semester_id
      where e.id = evaluation_answers.evaluation_id
        and e.student_id = (select auth.uid())
        and public.sem_is_open(s)
    )
  );

-- ── 10. admin audit trail (repo copy of the live table) ─────────────────────

create table if not exists public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null default auth.uid(),
  action text not null,
  details jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now()
);

alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon;

drop policy if exists admin_audit_insert on public.admin_audit;
create policy admin_audit_insert on public.admin_audit
  for insert to authenticated
  with check ((select private.current_role()) = 'admin');
drop policy if exists admin_audit_select on public.admin_audit;
create policy admin_audit_select on public.admin_audit
  for select to authenticated
  using ((select private.current_role()) = 'admin');

create index if not exists admin_audit_created_at_idx
  on public.admin_audit (created_at desc);
