-- 0012: Unify Dean as the single executive/admin role & seed all 6 CSU CETC programs.
-- Note: Keep ('dean', 'admin') in RLS & rpc_set_current_semester so legacy admin rows
-- and automated integration tests remain valid while UI only exposes the Dean role.

-- ── 1. Official CSU CETC undergraduate programs ───────────────────────────────
delete from public.programs
where code = 'BSIndTech'
  and not exists (select 1 from public.sections s where s.program_id = public.programs.id)
  and not exists (select 1 from public.profiles p where p.program_id = public.programs.id);

insert into public.programs (code, name) values
  ('BSCE', 'Bachelor of Science in Civil Engineering'),
  ('BSIT', 'Bachelor of Science in Information Technology'),
  ('BSCS', 'Bachelor of Science in Computer Science'),
  ('BSIS', 'Bachelor of Science in Information Systems'),
  ('BSIndT-CT', 'Bachelor of Science in Industrial Technology — Major in Civil Technology'),
  ('BSIndT-ET', 'Bachelor of Science in Industrial Technology — Major in Electrical Technology')
on conflict (code) do update set name = excluded.name;

-- ── 2. Grant Dean full management RLS across setup, enrollments, and audit ───
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists programs_admin on public.programs;
create policy programs_admin on public.programs for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists sections_admin on public.sections;
create policy sections_admin on public.sections for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists semesters_admin on public.semesters;
create policy semesters_admin on public.semesters for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists subjects_admin on public.subjects;
create policy subjects_admin on public.subjects for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists questions_admin on public.questions;
create policy questions_admin on public.questions for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists section_subjects_admin on public.section_subjects;
create policy section_subjects_admin on public.section_subjects for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists enrollments_admin on public.enrollments;
create policy enrollments_admin on public.enrollments for all to authenticated
  using ((select private.current_role()) in ('dean', 'admin'))
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists admin_audit_insert on public.admin_audit;
create policy admin_audit_insert on public.admin_audit
  for insert to authenticated
  with check ((select private.current_role()) in ('dean', 'admin'));

drop policy if exists admin_audit_select on public.admin_audit;
create policy admin_audit_select on public.admin_audit
  for select to authenticated
  using ((select private.current_role()) in ('dean', 'admin'));

-- ── 3. Allow Dean in rpc_set_current_semester ────────────────────────────────
create or replace function public.rpc_set_current_semester(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid() and pr.role in ('dean', 'admin')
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
