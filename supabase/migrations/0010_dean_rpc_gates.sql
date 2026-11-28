-- 0010: dean aggregates gated in SQL (audit P2).
-- rpc_dean_overview and rpc_semester_trend were SECURITY INVOKER while
-- comment_labels (their label source) is an owner-rights view granted to every
-- authenticated user — so any student could read the dean's sentiment
-- aggregates by calling the RPCs directly, and read comment_labels outright.
-- Both RPCs become SECURITY DEFINER with an explicit dean/admin gate, matching
-- rpc_history and rpc_sentiment_report; comment_labels loses its broad grant
-- and is reachable only through the gated functions.

-- ── dean overview ────────────────────────────────────────────────────────────

create or replace function public.rpc_dean_overview(p_semester_id uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with sid as (
    select coalesce(p_semester_id, (select id from public.semesters where is_current limit 1)) as id
  )
  select case
    when exists (select 1 from public.profiles pr
                 where pr.id = auth.uid() and pr.role in ('dean', 'admin')) then (
      select jsonb_build_object(
        'semester', (select to_jsonb(s) from public.semesters s cross join sid where s.id = sid.id),
        'participation', (select jsonb_build_object(
            'enrolled', (select count(distinct en.student_id)::int
                         from public.enrollments en
                         join public.section_subjects ss on ss.id = en.section_subject_id
                         cross join sid where ss.semester_id = sid.id),
            'submitted', (select count(distinct e.student_id)::int
                          from public.evaluations e cross join sid where e.semester_id = sid.id),
            'total_evals', (select count(*)::int
                            from public.evaluations e cross join sid where e.semester_id = sid.id)
          )),
        'faculty', (select coalesce(jsonb_agg(row_to_json(t) order by t.overall desc nulls last), '[]'::jsonb) from (
          select p.id, p.full_name,
                 count(distinct ss.id)::int as loads,
                 count(distinct e.id)::int as evals,
                 round(avg(a.rating)::numeric, 2)::float8 as overall
          from public.profiles p
          cross join sid
          left join public.section_subjects ss on ss.faculty_id = p.id and ss.semester_id = sid.id
          left join public.evaluations e on e.section_subject_id = ss.id
          left join public.evaluation_answers a on a.evaluation_id = e.id
          where p.role = 'faculty'
          group by p.id, p.full_name
        ) t),
        'sentiment', (select jsonb_build_object(
            'positive', count(*) filter (where sentiment_label = 'positive'),
            'neutral',  count(*) filter (where sentiment_label = 'neutral'),
            'negative', count(*) filter (where sentiment_label = 'negative')
          ) from public.comment_labels l cross join sid where l.semester_id = sid.id),
        'per_criterion', (select coalesce(jsonb_agg(row_to_json(t) order by t.category), '[]'::jsonb) from (
          select q.category, round(avg(a.rating)::numeric, 2)::float8 as avg_rating
          from public.evaluations e
          join public.evaluation_answers a on a.evaluation_id = e.id
          join public.questions q on q.id = a.question_id
          cross join sid
          where e.semester_id = sid.id
          group by q.category
        ) t)
      ))
    else '{}'::jsonb
  end;
$$;
revoke all on function public.rpc_dean_overview(uuid) from public, anon;
grant execute on function public.rpc_dean_overview(uuid) to authenticated;

-- ── semester trend ───────────────────────────────────────────────────────────

create or replace function public.rpc_semester_trend()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.profiles pr
                 where pr.id = auth.uid() and pr.role in ('dean', 'admin')) then (
      select coalesce(jsonb_agg(row_to_json(t) order by t.academic_year, t.term), '[]'::jsonb) from (
        select s.id as semester_id, s.academic_year, s.term, s.is_current,
               (select count(*)::int from public.evaluations e where e.semester_id = s.id) as evals,
               (select round(avg(a.rating)::numeric, 2)::float8
                  from public.evaluations e
                  join public.evaluation_answers a on a.evaluation_id = e.id
                  where e.semester_id = s.id) as avg_rating,
               (select count(*)::int from public.comment_labels l
                  where l.semester_id = s.id and l.sentiment_label = 'positive') as positive,
               (select count(*)::int from public.comment_labels l
                  where l.semester_id = s.id and l.sentiment_label = 'neutral') as neutral,
               (select count(*)::int from public.comment_labels l
                  where l.semester_id = s.id and l.sentiment_label = 'negative') as negative
        from public.semesters s
      ) t)
    else '[]'::jsonb
  end;
$$;
revoke all on function public.rpc_semester_trend() from public, anon;
grant execute on function public.rpc_semester_trend() to authenticated;

-- ── comment_labels: gated RPCs are its only readers ──────────────────────────

revoke select on public.comment_labels from authenticated;
revoke select on public.comment_labels from anon;
