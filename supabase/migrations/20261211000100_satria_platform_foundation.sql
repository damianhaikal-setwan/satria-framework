-- Commercial foundation: separate platform authorization; no business-data grants.
-- Apply on staging after all existing migrations. License metadata is informational only.
begin;
create table public.satria_platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.satria_platform_licenses (
  organization_id uuid primary key references public.satria_organizations(id) on delete cascade,
  plan text not null check (plan in ('demo','trial','professional','enterprise','internal')),
  expires_on date,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create table public.satria_platform_events (
  event_id bigint generated always as identity primary key,
  organization_id uuid not null,
  actor uuid references auth.users(id) on delete set null,
  action text not null check(action in ('provision','license_update')),
  details jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.satria_platform_admins enable row level security;
alter table public.satria_platform_licenses enable row level security;
alter table public.satria_platform_events enable row level security;
revoke all on public.satria_platform_admins, public.satria_platform_licenses, public.satria_platform_events from public, anon, authenticated;
create function public.satria_platform_is_admin() returns boolean
language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select auth.uid() is not null and exists(select 1 from public.satria_platform_admins where user_id=auth.uid())
 and not exists(select 1 from public.satria_memberships where user_id=auth.uid() and active);
$$;
create function public.satria_platform_list(p_after uuid default null,p_limit integer default 50)
returns table(organization_id uuid, organization_name text, active_members bigint, plan text, expires_on date)
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_is_admin() then raise exception 'Platform access denied' using errcode='42501'; end if;
 return query select o.id,o.name,(select count(*) from public.satria_memberships m where m.organization_id=o.id and m.active),l.plan,l.expires_on
 from public.satria_organizations o left join public.satria_platform_licenses l on l.organization_id=o.id
 where p_after is null or o.id>p_after order by o.id limit greatest(1,least(coalesce(p_limit,50),100));
end; $$;
create function public.satria_platform_provision(p_name text,p_admin uuid,p_plan text,p_expires date)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_org uuid;
begin
 if not public.satria_platform_is_admin() then raise exception 'Platform access denied' using errcode='42501'; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 160 then raise exception 'Invalid organization name' using errcode='22023'; end if;
 if p_admin is null or not exists(select 1 from auth.users where id=p_admin) or exists(select 1 from public.satria_platform_admins where user_id=p_admin) then raise exception 'An existing non-platform Auth user is required' using errcode='22023'; end if;
 insert into public.satria_organizations(name) values(btrim(p_name)) returning id into v_org;
 insert into public.satria_memberships(organization_id,user_id,role,active) values(v_org,p_admin,'admin',true);
 insert into public.satria_platform_licenses(organization_id,plan,expires_on,updated_by) values(v_org,p_plan,p_expires,auth.uid());
 insert into public.satria_platform_events(organization_id,actor,action,details) values(v_org,auth.uid(),'provision',jsonb_build_object('name',btrim(p_name),'admin',p_admin,'plan',p_plan,'expires_on',p_expires));
 return v_org;
end; $$;
create function public.satria_platform_set_license(p_org uuid,p_plan text,p_expires date)
returns void language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_old jsonb;
begin
 if not public.satria_platform_is_admin() then raise exception 'Platform access denied' using errcode='42501'; end if;
 perform 1 from public.satria_organizations where id=p_org for update;
 if not found then raise exception 'Organization not found' using errcode='22023'; end if;
 select to_jsonb(l) into v_old from public.satria_platform_licenses l where l.organization_id=p_org;
 insert into public.satria_platform_licenses(organization_id,plan,expires_on,updated_by) values(p_org,p_plan,p_expires,auth.uid())
 on conflict(organization_id) do update set plan=excluded.plan,expires_on=excluded.expires_on,updated_at=now(),updated_by=auth.uid();
 insert into public.satria_platform_events(organization_id,actor,action,details) values(p_org,auth.uid(),'license_update',jsonb_build_object('previous',v_old,'plan',p_plan,'expires_on',p_expires));
end; $$;
revoke all on function public.satria_platform_is_admin(),public.satria_platform_list(uuid,integer),public.satria_platform_provision(text,uuid,text,date),public.satria_platform_set_license(uuid,text,date) from public,anon,authenticated;
grant execute on function public.satria_platform_is_admin(),public.satria_platform_list(uuid,integer),public.satria_platform_provision(text,uuid,text,date),public.satria_platform_set_license(uuid,text,date) to authenticated;
commit;
