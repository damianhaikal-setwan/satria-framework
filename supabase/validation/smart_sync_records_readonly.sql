-- SATRIA Smart Sync: run AFTER migration as SQL Editor administrator.
-- Zero mismatches is expected; no business contents are displayed or modified.
begin transaction read only;
with expected as (
  select s.organization_id,c.collection,coalesce(x.r->>'id',x.r->>'kode') record_id,x.r record,x.n position,s.version
  from public.satria_state s
  cross join unnest(array['rupBank','paket','opd','unit','pejabat','penyedia','akun','kode']) c(collection)
  cross join lateral jsonb_array_elements(coalesce(s.payload->c.collection,'[]'::jsonb)) with ordinality x(r,n)
), comparison as (
  select e.record_id expected_id,t.record_id actual_id,e.record expected_record,t.record actual_record,
    e.position expected_position,t.position actual_position,e.version,t.revision
  from expected e full outer join public.satria_sync_records t using(organization_id,collection,record_id)
)
select count(*) filter(where expected_id is not null) expected_records,
 count(*) filter(where actual_id is not null) indexed_records,
 count(*) filter(where expected_id is null or actual_id is null or expected_record is distinct from actual_record
    or expected_position is distinct from actual_position or revision>version) mismatches
from comparison;
select c.relrowsecurity as rls_enabled,
 has_table_privilege('authenticated','public.satria_sync_records','SELECT') as authenticated_direct_read,
 has_table_privilege('authenticated','public.satria_sync_records','INSERT') as authenticated_direct_insert,
 has_table_privilege('authenticated','public.satria_sync_records','UPDATE') as authenticated_direct_update,
 has_table_privilege('authenticated','public.satria_sync_records','DELETE') as authenticated_direct_delete,
 has_function_privilege('authenticated','public.satria_get_incremental_records(uuid,bigint,jsonb)','EXECUTE') as authenticated_rpc,
 has_function_privilege('anon','public.satria_get_incremental_records(uuid,bigint,jsonb)','EXECUTE') as anon_rpc,
 pg_size_pretty(pg_total_relation_size(c.oid)) as projection_size
from pg_class c where c.oid='public.satria_sync_records'::regclass;
select tgname,tgenabled from pg_trigger where tgrelid='public.satria_state'::regclass and tgname='satria_state_sync_records';
rollback;
