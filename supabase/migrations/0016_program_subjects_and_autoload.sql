-- 0016: Link subjects to programs, seed realistic CSU CETC subjects & 1-A sections,
-- and backfill unassigned current-semester classes for faculty with a designated program.

-- ── 1. subjects.program_id (nullable so cross-program/test subjects stay valid) ─
alter table public.subjects
  add column if not exists program_id uuid references public.programs(id) on delete set null;

create index if not exists subjects_program_id_idx
  on public.subjects (program_id);

-- ── 2. Default 1-A sections for every official CSU CETC program ────────────────
insert into public.sections (program_id, year_level, name)
select p.id, 1, 'A'
from public.programs p
where p.code in ('BSCE', 'BSCS', 'BSIndT-CT', 'BSIndT-ET', 'BSIS', 'BSIT')
on conflict (program_id, year_level, name) do nothing;

-- ── 3. Realistic CSU CETC subjects per program ─────────────────────────────────
with catalog(program_code, code, name) as (
  values
    ('BSCS', 'CS101', 'Discrete Structures'),
    ('BSCS', 'CS102', 'Computer Programming 1'),
    ('BSCS', 'CS103', 'Introduction to Computing'),
    ('BSCS', 'CS201', 'Programming Languages'),
    ('BSCS', 'CS202', 'Data Structures and Algorithms'),

    ('BSIT', 'IT101', 'Introduction to Computing'),
    ('BSIT', 'IT102', 'Computer Programming 1'),
    ('BSIT', 'IT201', 'Data Structures and Algorithms'),
    ('BSIT', 'IT211', 'Web Systems and Technologies'),
    ('BSIT', 'IT212', 'Information Management'),

    ('BSIS', 'IS101', 'Fundamentals of Information Systems'),
    ('BSIS', 'IS102', 'Computer Programming 1'),
    ('BSIS', 'IS201', 'Organization and Management Concepts'),
    ('BSIS', 'IS202', 'Business Process Management'),

    ('BSCE', 'CE101', 'Civil Engineering Orientation'),
    ('BSCE', 'CE102', 'Engineering Drawing and Plans'),
    ('BSCE', 'CE201', 'Statics of Rigid Bodies'),
    ('BSCE', 'CE202', 'Engineering Mechanics'),

    ('BSIndT-CT', 'CT101', 'Technical Drawing and Blueprint Reading'),
    ('BSIndT-CT', 'CT102', 'Construction Materials and Testing'),
    ('BSIndT-CT', 'CT201', 'Carpentry, Masonry, and Concrete Works'),
    ('BSIndT-CT', 'CT202', 'Building Construction Estimation'),

    ('BSIndT-ET', 'ET101', 'Basic Electricity and DC Circuits'),
    ('BSIndT-ET', 'ET102', 'Electrical Wiring and Installation'),
    ('BSIndT-ET', 'ET201', 'AC Circuits and Electrical Machines'),
    ('BSIndT-ET', 'ET202', 'Industrial Motor Controls')
)
insert into public.subjects (code, name, program_id)
select c.code, c.name, p.id
from catalog c
join public.programs p on p.code = c.program_code
on conflict (code) do update
  set program_id = coalesce(public.subjects.program_id, excluded.program_id);

-- ── 4. Backfill unassigned current-semester classes for existing program faculty ─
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
  order by sec.id, sub.id, cur.id, pr.created_at, pr.id
)
insert into public.section_subjects (section_id, subject_id, semester_id, faculty_id)
select section_id, subject_id, semester_id, faculty_id
from candidates
on conflict (section_id, subject_id, semester_id) do nothing;
