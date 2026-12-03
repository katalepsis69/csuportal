-- 0019: Seed Set A, Set B, and Set C (years 1-4) across all 6 CETC programs.

insert into public.sections (program_id, year_level, name)
select p.id, y.yr, s.name
from public.programs p
cross join (values (1), (2), (3), (4)) as y(yr)
cross join (values ('A'), ('B'), ('C')) as s(name)
where p.code in ('BSCE', 'BSCS', 'BSIndT-CT', 'BSIndT-ET', 'BSIS', 'BSIT')
on conflict (program_id, year_level, name) do nothing;
