-- Append-only package audit. Run on staging after existing migrations.
begin;
create table if not exists public.satria_package_audit (
  event_id bigint generated always as identity primary key,
  organization_id uuid not null,
  package_id text not null,
  actor_id uuid,
  auth_session_id text,
  recorded_at timestamptz not null default clock_timestamp(),
  revision bigint not null,
  operation text not null check (operation in ('insert','update','delete')),
  changed_fields text[] not null,
  previous_status text,
  next_status text,
  previous_owner text,
  next_owner text
);
alter table public.satria_package_audit add column if not exists auth_session_id text;
alter table public.satria_package_audit enable row level security;
revoke all on public.satria_package_audit from public,anon,authenticated;
create index if not exists satria_package_audit_lookup on public.satria_package_audit (organization_id, event_id desc);
create or replace function public.satria_package_audit_write() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
  if old.payload->'paket' is not distinct from new.payload->'paket' then return new; end if;
  insert into public.satria_package_audit(organization_id,package_id,actor_id,auth_session_id,revision,operation,changed_fields,previous_status,next_status,previous_owner,next_owner)
  select new.organization_id,coalesce(a.r->>'id',b.r->>'id'),auth.uid(),auth.jwt()->>'session_id',new.version,
    case when a.r is null then 'insert' when b.r is null then 'delete' else 'update' end,
    array(select k from jsonb_object_keys(coalesce(a.r,'{}'::jsonb)||coalesce(b.r,'{}'::jsonb)) k where a.r->k is distinct from b.r->k order by k),
    a.r#>>'{tindakLanjut,status}',b.r#>>'{tindakLanjut,status}',a.r#>>'{operatorTugas,id}',b.r#>>'{operatorTugas,id}'
  from jsonb_array_elements(coalesce(old.payload->'paket','[]'::jsonb)) a(r)
  full join jsonb_array_elements(coalesce(new.payload->'paket','[]'::jsonb)) b(r) on a.r->>'id'=b.r->>'id'
  where a.r is distinct from b.r;
  return new;
end $$;
revoke all on function public.satria_package_audit_write() from public,anon,authenticated;
drop trigger if exists satria_package_audit_on_state on public.satria_state;
create trigger satria_package_audit_on_state after update of payload on public.satria_state for each row execute function public.satria_package_audit_write();
-- Organization administrators only. No direct table access or client insert.
create or replace function public.satria_package_audit_list(p_organization_id uuid,p_before bigint default null,p_limit integer default 100)
returns setof public.satria_package_audit language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
  if auth.uid() is null or not exists(select 1 from public.satria_memberships m where m.organization_id=p_organization_id and m.user_id=auth.uid() and m.active and m.role='admin') then
    raise exception 'Administrator membership required' using errcode='42501';
  end if;
  return query select a.* from public.satria_package_audit a where a.organization_id=p_organization_id and (p_before is null or a.event_id<p_before) order by a.event_id desc limit least(500,greatest(1,coalesce(p_limit,100)));
end $$;
revoke all on function public.satria_package_audit_list(uuid,bigint,integer) from public,anon,authenticated;
grant execute on function public.satria_package_audit_list(uuid,bigint,integer) to authenticated;
commit;
