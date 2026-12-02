-- 0014: service-role lookup of auth.users by email for unconfirmed signup cleanup

create or replace function public.rpc_service_user_by_email(p_email text)
returns table(id uuid, email_confirmed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email_confirmed_at
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
  limit 1;
$$;

revoke all on function public.rpc_service_user_by_email(text) from public, anon, authenticated;
grant execute on function public.rpc_service_user_by_email(text) to service_role;
