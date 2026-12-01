-- Run in Supabase SQL Editor as an authorized database administrator. Read only.
select s.organization_id, t.record_id, r.value->>'rup' as kode_rup,
       t.id as trash_id, t.deleted_at, (r.value=t.record) as snapshot_identical
from public.satria_state s
cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload->'rupBank')='array'
  then s.payload->'rupBank' else '[]'::jsonb end) r(value)
join public.satria_trash_entries t on t.organization_id=s.organization_id
  and t.collection='rupBank' and t.record_id=r.value->>'id' and t.restored_at is null;
