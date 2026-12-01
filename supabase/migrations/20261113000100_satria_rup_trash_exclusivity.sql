-- Bank RUP: an archived identity cannot be reinserted by ordinary sync.
-- Deferred so the existing atomic restore can upsert first and mark restored second.
begin;
create or replace function public.satria_check_rup_trash_exclusivity()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public as $$
begin
  if tg_op='UPDATE' then
    if old.payload->'rupBank' is not distinct from new.payload->'rupBank' then return null; end if;
  end if;
  -- Check the final transaction state, not NEW (which may be an intermediate snapshot).
  if exists (
    select 1 from public.satria_state s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.payload->'rupBank')='array'
      then s.payload->'rupBank' else '[]'::jsonb end) r(value)
    join public.satria_trash_entries t on t.organization_id=s.organization_id
      and t.collection='rupBank' and t.record_id=r.value->>'id' and t.restored_at is null
    where s.organization_id=new.organization_id
  ) then
    raise exception 'Bank RUP dan Sampah memiliki ID aktif yang sama. Gunakan pemulihan resmi atau selesaikan konflik data lama.' using errcode='23514';
  end if;
  return null;
end;
$$;
revoke all on function public.satria_check_rup_trash_exclusivity() from public,anon,authenticated;
drop trigger if exists satria_rup_trash_exclusivity on public.satria_state;
create constraint trigger satria_rup_trash_exclusivity
  after insert or update on public.satria_state
  deferrable initially deferred for each row
  execute function public.satria_check_rup_trash_exclusivity();
commit;
