-- 0018: Per-class join codes (RLS-isolated from students) + rpc_join_class_by_code
-- + include join_code in rpc_faculty_overview.

-- ── 1. class_join_codes table + RLS ──────────────────────────────────────────
create table if not exists public.class_join_codes (
  section_subject_id uuid primary key references public.section_subjects(id) on delete cascade,
  code text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at timestamptz not null default now()
);

create unique index if not exists class_join_codes_code_uidx
  on public.class_join_codes (upper(code));

alter table public.class_join_codes enable row level security;

drop policy if exists class_join_codes_admin on public.class_join_codes;
create policy class_join_codes_admin on public.class_join_codes
  for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists class_join_codes_faculty_select on public.class_join_codes;
create policy class_join_codes_faculty_select on public.class_join_codes
  for select to authenticated
  using (
    exists (
      select 1 from public.section_subjects ss
      where ss.id = class_join_codes.section_subject_id
        and ss.faculty_id = (select auth.uid())
    )
  );

-- ── 2. Auto-generate join code on section_subjects insert + backfill ─────────
create or replace function private.ensure_class_join_code()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.class_join_codes (section_subject_id)
  values (new.id)
  on conflict (section_subject_id) do nothing;
  return new;
end $$;

drop trigger if exists on_section_subject_created_join_code on public.section_subjects;
create trigger on_section_subject_created_join_code
  after insert on public.section_subjects
  for each row execute function private.ensure_class_join_code();

insert into public.class_join_codes (section_subject_id)
select id from public.section_subjects
on conflict (section_subject_id) do nothing;

-- ── 3. Student join-by-code RPC (current semester only) ──────────────────────
create or replace function public.rpc_join_class_by_code(p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := upper(trim(coalesce(p_code, '')));
  v_row record;
  v_existed boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  if not exists (
    select 1 from public.profiles pr where pr.id = v_uid and pr.role = 'student'
  ) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if length(v_norm) < 4 then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  select ss.id as section_subject_id,
         sub.code as subject_code,
         sub.name as subject_name,
         coalesce(p.code || ' ', '') || sec.year_level || '-' || sec.name as section_name,
         fac.full_name as faculty_name
  into v_row
  from public.class_join_codes jc
  join public.section_subjects ss on ss.id = jc.section_subject_id
  join public.semesters sem on sem.id = ss.semester_id and sem.is_current = true
  join public.subjects sub on sub.id = ss.subject_id
  join public.sections sec on sec.id = ss.section_id
  left join public.programs p on p.id = sec.program_id
  join public.profiles fac on fac.id = ss.faculty_id
  where upper(jc.code) = v_norm
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  select exists(
    select 1 from public.enrollments e
    where e.student_id = v_uid and e.section_subject_id = v_row.section_subject_id
  ) into v_existed;

  if not v_existed then
    insert into public.enrollments (student_id, section_subject_id)
    values (v_uid, v_row.section_subject_id)
    on conflict (student_id, section_subject_id) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_enrolled', v_existed,
    'class', jsonb_build_object(
      'section_subject_id', v_row.section_subject_id,
      'subject_code', v_row.subject_code,
      'subject_name', v_row.subject_name,
      'section_name', v_row.section_name,
      'faculty_name', v_row.faculty_name
    )
  );
end $$;
revoke all on function public.rpc_join_class_by_code(text) from public, anon;
grant execute on function public.rpc_join_class_by_code(text) to authenticated;

-- ── 4. Expose join_code in rpc_faculty_overview ──────────────────────────────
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
             jc.code as join_code,
             count(distinct e.id)::int as evals,
             round(avg(a.rating)::numeric, 2)::float8 as avg_rating
      from public.section_subjects ss
      join public.subjects sub on sub.id = ss.subject_id
      join public.sections sec on sec.id = ss.section_id
      join public.semesters s on s.id = ss.semester_id
      left join public.class_join_codes jc on jc.section_subject_id = ss.id
      left join public.evaluations e on e.section_subject_id = ss.id
      left join public.evaluation_answers a on a.evaluation_id = e.id
      where ss.faculty_id = auth.uid()
        and (p_semester_id is null or ss.semester_id = p_semester_id)
      group by ss.id, sub.code, sub.name, sec.name, s.academic_year, s.term, jc.code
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
