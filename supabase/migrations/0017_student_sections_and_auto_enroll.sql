-- 0017: Student section tracking, year-level subjects (Years 1-4), anon-safe
-- section catalog RPC, and backfill for existing students & faculty loads.

-- ── 1. Schema additions ──────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists section_id uuid references public.sections(id) on delete set null;

create index if not exists profiles_section_id_idx
  on public.profiles (section_id);

alter table public.subjects
  add column if not exists year_level integer check (year_level between 1 and 5);

-- ── 2. Sections 1-A through 4-A for all 6 CETC programs ──────────────────────
insert into public.sections (program_id, year_level, name)
select p.id, y.yr, 'A'
from public.programs p
cross join (values (1), (2), (3), (4)) as y(yr)
where p.code in ('BSCE', 'BSCS', 'BSIndT-CT', 'BSIndT-ET', 'BSIS', 'BSIT')
on conflict (program_id, year_level, name) do nothing;

-- ── 3. Year-level subjects across Years 1-4 for all 6 CETC programs ──────────
with catalog(program_code, code, name, year_level) as (
  values
    -- BSCS
    ('BSCS', 'CS101', 'Discrete Structures', 1),
    ('BSCS', 'CS102', 'Computer Programming 1', 1),
    ('BSCS', 'CS103', 'Introduction to Computing', 1),
    ('BSCS', 'CS201', 'Programming Languages', 2),
    ('BSCS', 'CS202', 'Data Structures and Algorithms', 2),
    ('BSCS', 'CS301', 'Operating Systems', 3),
    ('BSCS', 'CS302', 'Software Engineering 1', 3),
    ('BSCS', 'CS401', 'Automata Theory and Formal Languages', 4),
    ('BSCS', 'CS402', 'CS Thesis 1', 4),

    -- BSIT
    ('BSIT', 'IT101', 'Introduction to Computing', 1),
    ('BSIT', 'IT102', 'Computer Programming 1', 1),
    ('BSIT', 'IT201', 'Data Structures and Algorithms', 2),
    ('BSIT', 'IT211', 'Web Systems and Technologies', 2),
    ('BSIT', 'IT212', 'Information Management', 2),
    ('BSIT', 'IT301', 'Networking and Communications', 3),
    ('BSIT', 'IT302', 'Information Assurance and Security 1', 3),
    ('BSIT', 'IT401', 'Capstone Project 1', 4),
    ('BSIT', 'IT402', 'Systems Integration and Architecture', 4),

    -- BSIS
    ('BSIS', 'IS101', 'Fundamentals of Information Systems', 1),
    ('BSIS', 'IS102', 'Computer Programming 1', 1),
    ('BSIS', 'IS201', 'Organization and Management Concepts', 2),
    ('BSIS', 'IS202', 'Business Process Management', 2),
    ('BSIS', 'IS301', 'Enterprise Architecture', 3),
    ('BSIS', 'IS302', 'IS Project Management', 3),
    ('BSIS', 'IS401', 'IS Capstone Project 1', 4),
    ('BSIS', 'IS402', 'IS Strategy, Management and Acquisition', 4),

    -- BSCE
    ('BSCE', 'CE101', 'Civil Engineering Orientation', 1),
    ('BSCE', 'CE102', 'Engineering Drawing and Plans', 1),
    ('BSCE', 'CE201', 'Statics of Rigid Bodies', 2),
    ('BSCE', 'CE202', 'Engineering Mechanics', 2),
    ('BSCE', 'CE301', 'Structural Theory 1', 3),
    ('BSCE', 'CE302', 'Geotechnical Engineering 1', 3),
    ('BSCE', 'CE401', 'Principles of Reinforced Concrete Design', 4),
    ('BSCE', 'CE402', 'CE Project 1', 4),

    -- BSIndT-CT
    ('BSIndT-CT', 'CT101', 'Technical Drawing and Blueprint Reading', 1),
    ('BSIndT-CT', 'CT102', 'Construction Materials and Testing', 1),
    ('BSIndT-CT', 'CT201', 'Carpentry, Masonry, and Concrete Works', 2),
    ('BSIndT-CT', 'CT202', 'Building Construction Estimation', 2),
    ('BSIndT-CT', 'CT301', 'Construction Surveying and Layout', 3),
    ('BSIndT-CT', 'CT302', 'Construction Project Supervision', 3),
    ('BSIndT-CT', 'CT401', 'Civil Technology Research and Design', 4),
    ('BSIndT-CT', 'CT402', 'Supervised Industrial Training', 4),

    -- BSIndT-ET
    ('BSIndT-ET', 'ET101', 'Basic Electricity and DC Circuits', 1),
    ('BSIndT-ET', 'ET102', 'Electrical Wiring and Installation', 1),
    ('BSIndT-ET', 'ET201', 'AC Circuits and Electrical Machines', 2),
    ('BSIndT-ET', 'ET202', 'Industrial Motor Controls', 2),
    ('BSIndT-ET', 'ET301', 'Power Distribution Systems', 3),
    ('BSIndT-ET', 'ET302', 'Programmable Logic Controllers', 3),
    ('BSIndT-ET', 'ET401', 'Electrical Maintenance and Safety', 4),
    ('BSIndT-ET', 'ET402', 'Supervised Industrial Training (ET)', 4)
)
insert into public.subjects (code, name, program_id, year_level)
select c.code, c.name, p.id, c.year_level
from catalog c
join public.programs p on p.code = c.program_code
on conflict (code) do update
  set program_id = coalesce(public.subjects.program_id, excluded.program_id),
      year_level = coalesce(public.subjects.year_level, excluded.year_level);

-- ── 4. Backfill unassigned current-semester classes matching year_level ──────
with cur as (
  select id from public.semesters where is_current limit 1
),
candidates as (
  select distinct on (sec.id, sub.id, cur.id)
    sec.id as section_id,
    sub.id as subject_id,
    cur.id as semester_id,
    pr.id as faculty_id
  from cur
  join public.profiles pr on pr.role = 'faculty' and pr.program_id is not null
  join public.sections sec on sec.program_id = pr.program_id
  join public.subjects sub on sub.program_id = pr.program_id
    and (sub.year_level is null or sub.year_level = sec.year_level)
  order by sec.id, sub.id, cur.id, pr.created_at, pr.id
)
insert into public.section_subjects (section_id, subject_id, semester_id, faculty_id)
select section_id, subject_id, semester_id, faculty_id
from candidates
on conflict (section_id, subject_id, semester_id) do nothing;

-- ── 5. Backfill existing students' section_id and current-semester enrollments ─
update public.profiles pr
set section_id = (
  select sec.id
  from public.sections sec
  where sec.program_id = pr.program_id
    and sec.year_level = pr.year_level
  order by (sec.name = 'A') desc, sec.name
  limit 1
)
where pr.role = 'student'
  and pr.section_id is null
  and pr.program_id is not null
  and pr.year_level is not null;

with cur as (
  select id from public.semesters where is_current limit 1
)
insert into public.enrollments (student_id, section_subject_id)
select pr.id, ss.id
from cur
join public.section_subjects ss on ss.semester_id = cur.id
join public.profiles pr on pr.role = 'student' and pr.section_id = ss.section_id
on conflict (student_id, section_subject_id) do nothing;

-- ── 6. Anon-safe public sections catalog for signup ──────────────────────────
create or replace function public.rpc_public_sections()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'program_code', p.code,
        'year_level', s.year_level,
        'name', s.name
      )
      order by p.code, s.year_level, s.name
    ),
    '[]'::jsonb
  )
  from public.sections s
  join public.programs p on p.id = s.program_id;
$$;
revoke all on function public.rpc_public_sections() from public;
grant execute on function public.rpc_public_sections() to anon, authenticated;
