-- 0022: Allow public receipt lookup by confirmation code (12-64 hex chars of payload_hash)
-- as well as by evaluation UUID, keeping student/comment identity excluded.

create index if not exists evaluations_payload_hash_idx
  on public.evaluations (payload_hash)
  where payload_hash is not null;

create or replace function public.rpc_receipt_by_code(p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with norm as (
    select lower(btrim(coalesce(p_code, ''))) as q
  )
  select jsonb_build_object(
    'evaluation_id',      e.id,
    'payload_hash',       e.payload_hash,
    'submitted_at',       e.submitted_at,
    'section_subject_id', e.section_subject_id,
    'semester_id',        e.semester_id
  )
  from public.evaluations e, norm
  where (
    norm.q ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and e.id = norm.q::uuid
  ) or (
    norm.q ~ '^[0-9a-f]{12,64}$'
    and e.payload_hash is not null
    and lower(e.payload_hash) like norm.q || '%'
  )
  order by e.submitted_at desc
  limit 1;
$$;
revoke all on function public.rpc_receipt_by_code(text) from public;
grant execute on function public.rpc_receipt_by_code(text) to anon, authenticated;
