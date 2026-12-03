-- 0020: Curated multilingual sentiment dictionary + comment review workflow
-- 1) Dynamic language sections (pre-seeded English + Tagalog; Dean can add more e.g. Maguindanaon).
-- 2) Per-language Positive / Neutral / Negative terms/phrases, pre-populated from the built-in lexicon.
-- 3) Whole-comment review & faculty suggestion columns on evaluation_comments (no student identity added).
-- 4) Role-gated RPCs for Dean comment review queue and Faculty sentiment suggestions.

-- ── 1. sentiment_languages & sentiment_terms ──────────────────────────────────

create table if not exists public.sentiment_languages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists sentiment_languages_name_ci_idx
  on public.sentiment_languages (lower(btrim(name)));

create table if not exists public.sentiment_terms (
  id uuid primary key default gen_random_uuid(),
  language_id uuid not null references public.sentiment_languages(id) on delete cascade,
  term text not null,
  polarity public.sentiment_label not null,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint sentiment_terms_unique unique (language_id, term)
);

create index if not exists sentiment_terms_lang_pol_idx
  on public.sentiment_terms (language_id, polarity);

alter table public.sentiment_languages enable row level security;
alter table public.sentiment_terms enable row level security;

drop policy if exists sentiment_languages_select on public.sentiment_languages;
create policy sentiment_languages_select on public.sentiment_languages
  for select to authenticated using (true);

drop policy if exists sentiment_languages_dean_write on public.sentiment_languages;
create policy sentiment_languages_dean_write on public.sentiment_languages
  for all to authenticated
  using (exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('dean', 'admin')))
  with check (exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('dean', 'admin')));

drop policy if exists sentiment_terms_select on public.sentiment_terms;
create policy sentiment_terms_select on public.sentiment_terms
  for select to authenticated using (true);

drop policy if exists sentiment_terms_dean_write on public.sentiment_terms;
create policy sentiment_terms_dean_write on public.sentiment_terms
  for all to authenticated
  using (exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('dean', 'admin')))
  with check (exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('dean', 'admin')));

-- Seed default English + Tagalog languages
insert into public.sentiment_languages (name, slug)
values
  ('English', 'english'),
  ('Tagalog', 'tagalog')
on conflict (slug) do nothing;

-- Seed all built-in words and phrases idempotently
with langs as (
  select
    (select id from public.sentiment_languages where slug = 'english' limit 1) as en_id,
    (select id from public.sentiment_languages where slug = 'tagalog' limit 1) as tl_id
),
seed(slug, polarity, term) as (
  values
    -- English positive words
    ('english', 'positive'::public.sentiment_label, 'reliable'),
    ('english', 'positive'::public.sentiment_label, 'good'),
    ('english', 'positive'::public.sentiment_label, 'great'),
    ('english', 'positive'::public.sentiment_label, 'excellent'),
    ('english', 'positive'::public.sentiment_label, 'awesome'),
    ('english', 'positive'::public.sentiment_label, 'amazing'),
    ('english', 'positive'::public.sentiment_label, 'outstanding'),
    ('english', 'positive'::public.sentiment_label, 'superb'),
    ('english', 'positive'::public.sentiment_label, 'helpful'),
    ('english', 'positive'::public.sentiment_label, 'approachable'),
    ('english', 'positive'::public.sentiment_label, 'supportive'),
    ('english', 'positive'::public.sentiment_label, 'dedicated'),
    ('english', 'positive'::public.sentiment_label, 'passionate'),
    ('english', 'positive'::public.sentiment_label, 'knowledgeable'),
    ('english', 'positive'::public.sentiment_label, 'skilled'),
    ('english', 'positive'::public.sentiment_label, 'competent'),
    ('english', 'positive'::public.sentiment_label, 'thorough'),
    ('english', 'positive'::public.sentiment_label, 'organized'),
    ('english', 'positive'::public.sentiment_label, 'prepared'),
    ('english', 'positive'::public.sentiment_label, 'responsive'),
    ('english', 'positive'::public.sentiment_label, 'understanding'),
    ('english', 'positive'::public.sentiment_label, 'considerate'),
    ('english', 'positive'::public.sentiment_label, 'fair'),
    ('english', 'positive'::public.sentiment_label, 'encouraging'),
    ('english', 'positive'::public.sentiment_label, 'inspiring'),
    ('english', 'positive'::public.sentiment_label, 'engaging'),
    ('english', 'positive'::public.sentiment_label, 'effective'),
    ('english', 'positive'::public.sentiment_label, 'efficient'),
    ('english', 'positive'::public.sentiment_label, 'punctual'),
    ('english', 'positive'::public.sentiment_label, 'consistent'),
    ('english', 'positive'::public.sentiment_label, 'thoughtful'),
    ('english', 'positive'::public.sentiment_label, 'generous'),
    ('english', 'positive'::public.sentiment_label, 'humble'),
    ('english', 'positive'::public.sentiment_label, 'hardworking'),
    ('english', 'positive'::public.sentiment_label, 'professional'),
    ('english', 'positive'::public.sentiment_label, 'articulate'),
    ('english', 'positive'::public.sentiment_label, 'creative'),
    ('english', 'positive'::public.sentiment_label, 'adaptive'),
    ('english', 'positive'::public.sentiment_label, 'patient'),
    ('english', 'positive'::public.sentiment_label, 'kind'),
    ('english', 'positive'::public.sentiment_label, 'caring'),
    ('english', 'positive'::public.sentiment_label, 'friendly'),
    ('english', 'positive'::public.sentiment_label, 'respectful'),
    ('english', 'positive'::public.sentiment_label, 'motivating'),
    ('english', 'positive'::public.sentiment_label, 'insightful'),
    ('english', 'positive'::public.sentiment_label, 'enjoy'),
    ('english', 'positive'::public.sentiment_label, 'enjoyed'),
    ('english', 'positive'::public.sentiment_label, 'appreciate'),
    ('english', 'positive'::public.sentiment_label, 'appreciated'),
    ('english', 'positive'::public.sentiment_label, 'grateful'),
    ('english', 'positive'::public.sentiment_label, 'clear'),
    ('english', 'positive'::public.sentiment_label, 'concise'),
    ('english', 'positive'::public.sentiment_label, 'accessible'),
    ('english', 'positive'::public.sentiment_label, 'accommodating'),
    ('english', 'positive'::public.sentiment_label, 'flexible'),
    ('english', 'positive'::public.sentiment_label, 'impressive'),
    ('english', 'positive'::public.sentiment_label, 'commendable'),
    ('english', 'positive'::public.sentiment_label, 'admirable'),
    ('english', 'positive'::public.sentiment_label, 'wonderful'),
    ('english', 'positive'::public.sentiment_label, 'fantastic'),
    ('english', 'positive'::public.sentiment_label, 'brilliant'),
    ('english', 'positive'::public.sentiment_label, 'thanks'),
    ('english', 'positive'::public.sentiment_label, 'thank'),
    ('english', 'positive'::public.sentiment_label, 'very good'),

    -- English neutral phrase
    ('english', 'neutral'::public.sentiment_label, 'no comment'),

    -- English negative words
    ('english', 'negative'::public.sentiment_label, 'unreliable'),
    ('english', 'negative'::public.sentiment_label, 'confusing'),
    ('english', 'negative'::public.sentiment_label, 'unclear'),
    ('english', 'negative'::public.sentiment_label, 'disorganized'),
    ('english', 'negative'::public.sentiment_label, 'unprepared'),
    ('english', 'negative'::public.sentiment_label, 'rude'),
    ('english', 'negative'::public.sentiment_label, 'unfair'),
    ('english', 'negative'::public.sentiment_label, 'biased'),
    ('english', 'negative'::public.sentiment_label, 'arrogant'),
    ('english', 'negative'::public.sentiment_label, 'dismissive'),
    ('english', 'negative'::public.sentiment_label, 'impatient'),
    ('english', 'negative'::public.sentiment_label, 'negligent'),
    ('english', 'negative'::public.sentiment_label, 'lazy'),
    ('english', 'negative'::public.sentiment_label, 'incompetent'),
    ('english', 'negative'::public.sentiment_label, 'unresponsive'),
    ('english', 'negative'::public.sentiment_label, 'unavailable'),
    ('english', 'negative'::public.sentiment_label, 'absent'),
    ('english', 'negative'::public.sentiment_label, 'tardy'),
    ('english', 'negative'::public.sentiment_label, 'inconsistent'),
    ('english', 'negative'::public.sentiment_label, 'harsh'),
    ('english', 'negative'::public.sentiment_label, 'inconsiderate'),
    ('english', 'negative'::public.sentiment_label, 'unhelpful'),
    ('english', 'negative'::public.sentiment_label, 'useless'),
    ('english', 'negative'::public.sentiment_label, 'boring'),
    ('english', 'negative'::public.sentiment_label, 'dull'),
    ('english', 'negative'::public.sentiment_label, 'monotone'),
    ('english', 'negative'::public.sentiment_label, 'hostile'),
    ('english', 'negative'::public.sentiment_label, 'condescending'),
    ('english', 'negative'::public.sentiment_label, 'slow'),
    ('english', 'negative'::public.sentiment_label, 'overwhelming'),
    ('english', 'negative'::public.sentiment_label, 'punishing'),
    ('english', 'negative'::public.sentiment_label, 'favoritism'),
    ('english', 'negative'::public.sentiment_label, 'favorites'),
    ('english', 'negative'::public.sentiment_label, 'unreasonable'),
    ('english', 'negative'::public.sentiment_label, 'disrespectful'),
    ('english', 'negative'::public.sentiment_label, 'insulting'),
    ('english', 'negative'::public.sentiment_label, 'demoralizing'),
    ('english', 'negative'::public.sentiment_label, 'intimidating'),
    ('english', 'negative'::public.sentiment_label, 'terror'),
    ('english', 'negative'::public.sentiment_label, 'late'),
    ('english', 'negative'::public.sentiment_label, 'missing'),
    ('english', 'negative'::public.sentiment_label, 'poor'),
    ('english', 'negative'::public.sentiment_label, 'terrible'),
    ('english', 'negative'::public.sentiment_label, 'awful'),
    ('english', 'negative'::public.sentiment_label, 'bad'),
    ('english', 'negative'::public.sentiment_label, 'worse'),
    ('english', 'negative'::public.sentiment_label, 'worst'),
    ('english', 'negative'::public.sentiment_label, 'hate'),
    ('english', 'negative'::public.sentiment_label, 'hated'),
    ('english', 'negative'::public.sentiment_label, 'dislike'),
    ('english', 'negative'::public.sentiment_label, 'disappointed'),
    ('english', 'negative'::public.sentiment_label, 'disappointing'),
    ('english', 'negative'::public.sentiment_label, 'frustrated'),
    ('english', 'negative'::public.sentiment_label, 'frustrating'),
    ('english', 'negative'::public.sentiment_label, 'anger'),
    ('english', 'negative'::public.sentiment_label, 'angry'),
    ('english', 'negative'::public.sentiment_label, 'annoying'),
    ('english', 'negative'::public.sentiment_label, 'annoyed'),
    ('english', 'negative'::public.sentiment_label, 'strict'),
    ('english', 'negative'::public.sentiment_label, 'vague'),
    ('english', 'negative'::public.sentiment_label, 'mumbled'),
    ('english', 'negative'::public.sentiment_label, 'rushed'),
    ('english', 'negative'::public.sentiment_label, 'crammed'),
    ('english', 'negative'::public.sentiment_label, 'outdated'),
    ('english', 'negative'::public.sentiment_label, 'irresponsible'),
    ('english', 'negative'::public.sentiment_label, 'unprofessional'),
    ('english', 'negative'::public.sentiment_label, 'chaotic'),
    ('english', 'negative'::public.sentiment_label, 'messy'),
    ('english', 'negative'::public.sentiment_label, 'noisy'),
    ('english', 'negative'::public.sentiment_label, 'unkind'),
    ('english', 'negative'::public.sentiment_label, 'mean'),
    ('english', 'negative'::public.sentiment_label, 'sarcastic'),

    -- Tagalog positive words + phrases
    ('tagalog', 'positive'::public.sentiment_label, 'magaling'),
    ('tagalog', 'positive'::public.sentiment_label, 'mahusay'),
    ('tagalog', 'positive'::public.sentiment_label, 'husay'),
    ('tagalog', 'positive'::public.sentiment_label, 'galing'),
    ('tagalog', 'positive'::public.sentiment_label, 'salamat'),
    ('tagalog', 'positive'::public.sentiment_label, 'mabuti'),
    ('tagalog', 'positive'::public.sentiment_label, 'maayos'),
    ('tagalog', 'positive'::public.sentiment_label, 'malinaw'),
    ('tagalog', 'positive'::public.sentiment_label, 'tapat'),
    ('tagalog', 'positive'::public.sentiment_label, 'masipag'),
    ('tagalog', 'positive'::public.sentiment_label, 'matiyaga'),
    ('tagalog', 'positive'::public.sentiment_label, 'maasahan'),
    ('tagalog', 'positive'::public.sentiment_label, 'mabait'),
    ('tagalog', 'positive'::public.sentiment_label, 'maganda'),
    ('tagalog', 'positive'::public.sentiment_label, 'angkop'),
    ('tagalog', 'positive'::public.sentiment_label, 'epektibo'),
    ('tagalog', 'positive'::public.sentiment_label, 'mapagkumbaba'),
    ('tagalog', 'positive'::public.sentiment_label, 'mauunawaan'),
    ('tagalog', 'positive'::public.sentiment_label, 'mapagmalasakit'),
    ('tagalog', 'positive'::public.sentiment_label, 'masinop'),
    ('tagalog', 'positive'::public.sentiment_label, 'madaling maintindihan'),
    ('tagalog', 'positive'::public.sentiment_label, 'sobrang bait'),
    ('tagalog', 'positive'::public.sentiment_label, 'napakabait'),
    ('tagalog', 'positive'::public.sentiment_label, 'magaling magturo'),
    ('tagalog', 'positive'::public.sentiment_label, 'maayos magturo'),

    -- Tagalog negative words + phrases
    ('tagalog', 'negative'::public.sentiment_label, 'hirap'),
    ('tagalog', 'negative'::public.sentiment_label, 'nahihirapan'),
    ('tagalog', 'negative'::public.sentiment_label, 'magulo'),
    ('tagalog', 'negative'::public.sentiment_label, 'gulo'),
    ('tagalog', 'negative'::public.sentiment_label, 'malabo'),
    ('tagalog', 'negative'::public.sentiment_label, 'kulang'),
    ('tagalog', 'negative'::public.sentiment_label, 'maingay'),
    ('tagalog', 'negative'::public.sentiment_label, 'ingay'),
    ('tagalog', 'negative'::public.sentiment_label, 'nakakabagot'),
    ('tagalog', 'negative'::public.sentiment_label, 'nakakaantok'),
    ('tagalog', 'negative'::public.sentiment_label, 'nakakainis'),
    ('tagalog', 'negative'::public.sentiment_label, 'bwisit'),
    ('tagalog', 'negative'::public.sentiment_label, 'bastos'),
    ('tagalog', 'negative'::public.sentiment_label, 'mahirap'),
    ('tagalog', 'negative'::public.sentiment_label, 'bagal'),
    ('tagalog', 'negative'::public.sentiment_label, 'walang kwenta'),
    ('tagalog', 'negative'::public.sentiment_label, 'walang silbi'),
    ('tagalog', 'negative'::public.sentiment_label, 'walang pakialam'),
    ('tagalog', 'negative'::public.sentiment_label, 'walang malasakit'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi maayos'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi malinaw'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi magaling'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi mabait'),
    ('tagalog', 'negative'::public.sentiment_label, 'sobrang hirap'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi nagtuturo'),
    ('tagalog', 'negative'::public.sentiment_label, 'laging late'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi maintindihan'),
    ('tagalog', 'negative'::public.sentiment_label, 'sobrang bilis'),
    ('tagalog', 'negative'::public.sentiment_label, 'mabilis magsalita'),
    ('tagalog', 'negative'::public.sentiment_label, 'hindi nageexplain'),
    ('tagalog', 'negative'::public.sentiment_label, 'walang turo')
)
insert into public.sentiment_terms (language_id, term, polarity)
select case when s.slug = 'english' then langs.en_id else langs.tl_id end, s.term, s.polarity
from seed s cross join langs
on conflict (language_id, term) do nothing;

-- ── 2. evaluation_comments review + audit metadata ────────────────────────────

alter table public.evaluation_comments
  add column if not exists auto_label public.sentiment_label,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists suggested_label public.sentiment_label,
  add column if not exists suggested_by uuid references public.profiles(id) on delete set null,
  add column if not exists suggested_at timestamptz;

update public.evaluation_comments
set auto_label = sentiment_label
where auto_label is null;

-- Keep existing 1-10 column names/types identical so dependent RPCs stay intact
create or replace view public.faculty_evaluations as
select e.id,
       e.section_subject_id,
       e.semester_id,
       c.comment,
       c.sentiment_label,
       c.sentiment_score,
       coalesce(c.submitted_at, e.submitted_at) as submitted_at,
       sub.code as subject_code,
       sub.name as subject_name,
       sec.name as section_name,
       c.id as comment_id,
       c.auto_label,
       c.reviewed_at,
       c.suggested_label,
       c.suggested_at
from public.evaluations e
join public.section_subjects ss on ss.id = e.section_subject_id
join public.subjects sub on sub.id = ss.subject_id
join public.sections sec on sec.id = ss.section_id
left join public.evaluation_comments c on c.evaluation_id = e.id
where ss.faculty_id = auth.uid();
grant select on public.faculty_evaluations to authenticated;

-- ── 3. Record auto_label at submit time ───────────────────────────────────────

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

  if not exists (select 1 from public.evaluation_answers where evaluation_id = v_eval.id) then
    raise exception 'no valid answers';
  end if;

  delete from public.drafts
  where student_id = auth.uid() and section_subject_id = p_section_subject_id;

  return jsonb_build_object('ok', true, 'evaluation_id', v_eval.id);
end $$;
grant execute on function public.rpc_submit_evaluation(uuid, boolean, text, public.sentiment_label, numeric, jsonb, jsonb, text) to authenticated;

-- ── 4. Expose comment ID + review state in faculty overview and dean history ──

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
      select comment_id as id,
             comment,
             sentiment_label as label,
             auto_label,
             reviewed_at,
             suggested_label,
             suggested_at,
             submitted_at as at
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
            select c.id,
                   c.comment,
                   c.sentiment_label as label,
                   c.auto_label,
                   c.reviewed_at,
                   c.suggested_label,
                   c.suggested_at,
                   c.submitted_at as at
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

-- ── 5. Dean comment review queue + Faculty suggestion + Dean approval RPCs ────

create or replace function public.rpc_dean_comment_queue(p_semester_id uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with sid as (
    select coalesce(p_semester_id, (select id from public.semesters where is_current limit 1)) as id
  )
  select case
    when exists (select 1 from public.profiles pr
                 where pr.id = auth.uid() and pr.role in ('dean', 'admin')) then (
      select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
        select c.id,
               c.comment,
               c.sentiment_label as label,
               c.auto_label,
               c.reviewed_at,
               c.suggested_label,
               c.suggested_at,
               c.submitted_at as at,
               sub.code as subject_code,
               sub.name as subject_name,
               sec.name as section_name,
               p.full_name as faculty_name,
               c.semester_id
        from public.evaluation_comments c
        join public.section_subjects ss on ss.id = c.section_subject_id
        join public.subjects sub on sub.id = ss.subject_id
        join public.sections sec on sec.id = ss.section_id
        join public.profiles p on p.id = ss.faculty_id
        cross join sid
        where (sid.id is null or c.semester_id = sid.id)
          and length(btrim(c.comment)) > 0
        order by
          (c.suggested_label is not null and c.reviewed_at is null) desc,
          (c.reviewed_at is null) desc,
          c.submitted_at desc
        limit 100
      ) t
    )
    else '[]'::jsonb
  end;
$$;
revoke all on function public.rpc_dean_comment_queue(uuid) from public, anon;
grant execute on function public.rpc_dean_comment_queue(uuid) to authenticated;

create or replace function public.rpc_suggest_comment_sentiment(
  p_comment_id uuid,
  p_label public.sentiment_label
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_comment public.evaluation_comments;
  v_faculty_id uuid;
begin
  select c.* into v_comment
  from public.evaluation_comments c
  where c.id = p_comment_id;

  if v_comment.id is null then
    return jsonb_build_object('ok', false, 'error', 'comment_not_found');
  end if;

  select ss.faculty_id into v_faculty_id
  from public.section_subjects ss
  where ss.id = v_comment.section_subject_id;

  if v_faculty_id is null or v_faculty_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  -- Faculty may suggest a label; sentiment_label itself stays unchanged until Dean approves.
  update public.evaluation_comments
  set suggested_label = p_label,
      suggested_by = auth.uid(),
      suggested_at = now()
  where id = p_comment_id;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_suggest_comment_sentiment(uuid, public.sentiment_label) from public, anon;
grant execute on function public.rpc_suggest_comment_sentiment(uuid, public.sentiment_label) to authenticated;

create or replace function public.rpc_review_comment_sentiment(
  p_comment_id uuid,
  p_label public.sentiment_label
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_comment public.evaluation_comments;
begin
  if not exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid() and pr.role in ('dean', 'admin')
  ) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  select c.* into v_comment
  from public.evaluation_comments c
  where c.id = p_comment_id;

  if v_comment.id is null then
    return jsonb_build_object('ok', false, 'error', 'comment_not_found');
  end if;

  update public.evaluation_comments
  set auto_label = coalesce(auto_label, sentiment_label),
      sentiment_label = p_label,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      suggested_label = null,
      suggested_by = null,
      suggested_at = null
  where id = p_comment_id;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_review_comment_sentiment(uuid, public.sentiment_label) from public, anon;
grant execute on function public.rpc_review_comment_sentiment(uuid, public.sentiment_label) to authenticated;
