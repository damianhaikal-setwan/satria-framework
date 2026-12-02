-- SATRIA Smart Sync v1: transactional modular read model; legacy state remains write authority.
-- Apply AFTER existing archive / restore migrations. No business data is deleted from satria_state.
begin;
lock table public.satria_state in share row exclusive mode;
create table if not exists public.satria_sync_records (
  organization_id uuid not null references public.satria_state(organization_id) on delete cascade,
  collection text not null check (collection in ('rupBank','paket','opd','unit','pejabat','penyedia','akun','kode')),
  record_id text not null check (length(record_id)>0),
  record jsonb not null,
  position bigint not null,
  revision bigint not null,
  primary key (organization_id, collection, record_id)
);
alter table public.satria_sync_records enable row level security;
revoke all on public.satria_sync_records from public, anon, authenticated;
create index if not exists satria_sync_records_revision_idx on public.satria_sync_records(organization_id, revision);

-- Only this internal helper and its trigger write the projection. Duplicate/missing IDs
-- abort atomically instead of silently replacing a record. Ordinal-only changes retain revision.
create or replace function public.satria_refresh_sync_records(p_org uuid,p_payload jsonb,p_version bigint,p_previous jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare c text; a jsonb;
begin
  foreach c in array array['rupBank','paket','opd','unit','pejabat','penyedia','akun','kode'] loop
    if p_previous is not null and p_previous->c is not distinct from p_payload->c then continue; end if;
    a:=coalesce(p_payload->c,'[]'::jsonb);
    if jsonb_typeof(a)<>'array' then raise exception 'Invalid sync collection %',c; end if;
    if exists(select 1 from jsonb_array_elements(a) as x(r) where nullif(coalesce(r->>'id',r->>'kode'),'') is null) then
      raise exception 'Missing record ID in sync collection %',c;
    end if;
    if exists(select 1 from jsonb_array_elements(a) as x(r) group by coalesce(r->>'id',r->>'kode') having count(*)>1) then
      raise exception 'Duplicate record ID in sync collection %',c;
    end if;
    delete from public.satria_sync_records t where t.organization_id=p_org and t.collection=c
      and not exists(select 1 from jsonb_array_elements(a) x(r) where coalesce(r->>'id',r->>'kode')=t.record_id);
    insert into public.satria_sync_records as t(organization_id,collection,record_id,record,position,revision)
      select p_org,c,coalesce(r->>'id',r->>'kode'),r,n,p_version
      from jsonb_array_elements(a) with ordinality x(r,n)
      on conflict(organization_id,collection,record_id) do update set
        record=excluded.record,position=excluded.position,
        revision=case when t.record is distinct from excluded.record then excluded.revision else t.revision end
      where t.record is distinct from excluded.record or t.position is distinct from excluded.position;
  end loop;
end $$;
revoke all on function public.satria_refresh_sync_records(uuid,jsonb,bigint,jsonb) from public,anon,authenticated;
create or replace function public.satria_sync_records_trigger() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if TG_OP='INSERT' then perform public.satria_refresh_sync_records(new.organization_id,new.payload,new.version,null);
  else perform public.satria_refresh_sync_records(new.organization_id,new.payload,new.version,old.payload); end if;
  return new;
end $$;
revoke all on function public.satria_sync_records_trigger() from public,anon,authenticated;
-- Rebuild under lock; migration is safe to rerun, and revisions force a new fetch if needed.
-- This clears only a derived cache, never business data or trash.
delete from public.satria_sync_records;
do $$ declare s record; begin
  for s in select organization_id,payload,version from public.satria_state loop
    perform public.satria_refresh_sync_records(s.organization_id,s.payload,s.version,null);
  end loop;
end $$;
drop trigger if exists satria_state_sync_records on public.satria_state;
create trigger satria_state_sync_records after insert or update of payload on public.satria_state
for each row execute function public.satria_sync_records_trigger();

-- Lock membership, then the state row for a consistent read with the existing scoped RPC. Never expose
-- the projection table directly. Inventory conveys removals/reordering without tombstones.
-- Scope is freshly resolved by the original authorization path on every call.
create or replace function public.satria_get_incremental_records(p_organization_id uuid,p_since bigint,p_scope jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_role text; v_state public.satria_state%rowtype; v_view jsonb; v_scope jsonb;
  v_payload jsonb; v_inventory jsonb:='{}'; v_settings jsonb:='{}'; v_changes jsonb:='[]';
  c text; a jsonb; ids jsonb; changed jsonb; v_version bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select role into v_role from public.satria_memberships where organization_id=p_organization_id and user_id=auth.uid() and active for share;
  if not found or v_role is null or v_role not in ('admin','operator','viewer') then raise exception 'Active membership required' using errcode='42501'; end if;
  select * into v_state from public.satria_state where organization_id=p_organization_id for share;
  if not found then raise exception 'Snapshot not initialized' using errcode='P0002'; end if;
  v_version:=v_state.version;
  if v_role='admin' then v_payload:=v_state.payload; v_scope:=null;
  else
    v_view:=public.satria_get_scoped_state(p_organization_id);
    v_payload:=v_view->'payload'; v_scope:=v_view->'scope';
    v_version:=(v_view->>'version')::bigint;
  end if;
  -- Scope changes require a fresh baseline, never a diff against previously authorized data.
  if p_since is null or p_since<0 or p_since>v_version or nullif(p_scope,'null'::jsonb) is distinct from v_scope then
    return jsonb_build_object('mode','full','version',v_version,'scope',v_scope,'payload',v_payload);
  end if;
  if p_since=v_version then return jsonb_build_object('mode','unchanged','version',v_version,'scope',v_scope); end if;
  foreach c in array array['rupBank','paket','opd','unit','pejabat','penyedia','akun','kode'] loop
    a:=coalesce(v_payload->c,'[]'::jsonb);
    -- Join to the exact authorized projection, including equality. If the index is not
    -- coherent, fall back to the authorized full snapshot rather than returning a partial diff.
    if exists(select 1 from jsonb_array_elements(a) x(r) left join public.satria_sync_records t
      on t.organization_id=p_organization_id and t.collection=c and t.record_id=coalesce(r->>'id',r->>'kode')
      where t.record is distinct from r) then
      return jsonb_build_object('mode','full','version',v_version,'scope',v_scope,'payload',v_payload);
    end if;
    select coalesce(jsonb_agg(coalesce(r->>'id',r->>'kode') order by n),'[]'::jsonb),
      coalesce(jsonb_agg(jsonb_build_object('collection',c,'op','upsert','id',t.record_id,'row',t.record) order by n)
        filter(where t.revision>p_since),'[]'::jsonb)
    into ids,changed from jsonb_array_elements(a) with ordinality x(r,n)
    join public.satria_sync_records t on t.organization_id=p_organization_id and t.collection=c and t.record_id=coalesce(r->>'id',r->>'kode');
    v_inventory:=v_inventory||jsonb_build_object(c,ids); v_changes:=v_changes||changed;
  end loop;
  foreach c in array array['pemda','meta','penomoran','tahun'] loop
    v_settings:=v_settings||jsonb_build_object(c,coalesce(v_payload->c,case when c='tahun' then '[]'::jsonb else '{}'::jsonb end));
  end loop;
  return jsonb_build_object('mode','records','version',v_version,'scope',v_scope,'inventory',v_inventory,'changes',v_changes,'settings',v_settings);
end $$;
revoke all on function public.satria_get_incremental_records(uuid,bigint,jsonb) from public,anon;
grant execute on function public.satria_get_incremental_records(uuid,bigint,jsonb) to authenticated;
comment on table public.satria_sync_records is 'Private modular record projection; satria_state remains authoritative for writes and archives.';
notify pgrst, 'reload schema';
commit;
