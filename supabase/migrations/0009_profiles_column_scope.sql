-- 0009: profiles: column-scoped update (repo copy of the live authz fix).
-- The row-scoped profiles_update_own policy also allowed writing the role
-- column, so any authenticated user could PATCH their own row to admin via
-- the direct API. Staff promotion is explicit operator SQL from now on:
--   update public.profiles set role = 'faculty' where id = '<uuid>';
-- Idempotent: the live project already has this grant state.

revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
