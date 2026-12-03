-- 0023: Restrict class join codes to students in the matching set/program.
-- Prevents cross-program or cross-set self-enrollment via shared join codes;
-- irregular/cross-set enrollments remain Dean-managed under Admin -> Enrollments.

create or replace function public.rpc_join_class_by_code(p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := upper(trim(coalesce(p_code, '')));
  v_student record;
  v_row record;
  v_existed boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  select pr.id, pr.role, pr.program_id, pr.year_level, pr.section_id
  into v_student
  from public.profiles pr
  where pr.id = v_uid;

  if not found or v_student.role <> 'student' then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if length(v_norm) < 4 then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  select ss.id as section_subject_id,
         ss.section_id as section_id,
         sec.program_id as section_program_id,
         sec.year_level as section_year_level,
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

  if v_student.section_id is null then
    return jsonb_build_object('ok', false, 'error', 'profile_incomplete');
  end if;

  if v_student.section_id <> v_row.section_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'section_mismatch',
      'class_section', v_row.section_name
    );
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
