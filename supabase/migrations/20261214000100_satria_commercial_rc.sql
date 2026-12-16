-- Commercial RC: platform-only MFA and observed dashboard. No business RLS change.
-- Apply to staging after the Unified Super Admin migration. Existing accounts are not forcibly enrolled.
begin;
alter table public.satria_platform_admins add column if not exists mfa_required boolean not null default false;
create function public.satria_platform_mfa_status() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
declare v_required boolean; v_factor boolean;
begin
 if not public.satria_platform_is_admin() then raise exception 'Platform access denied' using errcode='42501'; end if;
 select exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status::text='verified') into v_factor;
 select p.mfa_required or v_factor into v_required from public.satria_platform_admins p where p.user_id=auth.uid();
 return jsonb_build_object('required',v_required,'has_factor',v_factor,'aal',coalesce(auth.jwt()->>'aal','aal1'));
end; $$;
create function public.satria_platform_can_access() returns boolean
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
declare s jsonb;
begin
 if not public.satria_platform_is_admin() then return false; end if;
 s:=public.satria_platform_mfa_status();
 return coalesce(not (s->>'required')::boolean or ((s->>'has_factor')::boolean and s->>'aal'='aal2'),false);
end; $$;
create function public.satria_platform_enable_mfa() returns boolean
language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_is_admin() or coalesce(auth.jwt()->>'aal','')<>'aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status::text='verified') then raise exception 'Verified MFA required' using errcode='42501'; end if;
 update public.satria_platform_admins set mfa_required=true where user_id=auth.uid();
 return found;
end; $$;
create or replace function public.satria_platform_list(p_after uuid default null,p_limit integer default 50)
returns table(organization_id uuid, organization_name text, active_members bigint, plan text, expires_on date)
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 return query select o.id,o.name,(select count(*) from public.satria_memberships m where m.organization_id=o.id and m.active),l.plan,l.expires_on
 from public.satria_organizations o left join public.satria_platform_licenses l on l.organization_id=o.id
 where p_after is null or o.id>p_after order by o.id limit greatest(1,least(coalesce(p_limit,50),100));
end; $$;
create or replace function public.satria_platform_provision(p_name text,p_admin uuid,p_plan text,p_expires date)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_org uuid;
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 160 then raise exception 'Invalid organization name' using errcode='22023'; end if;
 if p_admin is null or not exists(select 1 from auth.users where id=p_admin) or exists(select 1 from public.satria_platform_admins where user_id=p_admin) then raise exception 'An existing non-platform Auth user is required' using errcode='22023'; end if;
 insert into public.satria_organizations(name) values(btrim(p_name)) returning id into v_org;
 insert into public.satria_memberships(organization_id,user_id,role,active) values(v_org,p_admin,'admin',true);
 insert into public.satria_platform_licenses(organization_id,plan,expires_on,updated_by) values(v_org,p_plan,p_expires,auth.uid());
 insert into public.satria_platform_events(organization_id,actor,action,details) values(v_org,auth.uid(),'provision',jsonb_build_object('name',btrim(p_name),'admin',p_admin,'plan',p_plan,'expires_on',p_expires));
 return v_org;
end; $$;
create or replace function public.satria_platform_set_license(p_org uuid,p_plan text,p_expires date)
returns void language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_old jsonb;
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 perform 1 from public.satria_organizations where id=p_org for update;
 if not found then raise exception 'Organization not found' using errcode='22023'; end if;
 select to_jsonb(l) into v_old from public.satria_platform_licenses l where l.organization_id=p_org;
 insert into public.satria_platform_licenses(organization_id,plan,expires_on,updated_by) values(p_org,p_plan,p_expires,auth.uid())
 on conflict(organization_id) do update set plan=excluded.plan,expires_on=excluded.expires_on,updated_at=now(),updated_by=auth.uid();
 insert into public.satria_platform_events(organization_id,actor,action,details) values(p_org,auth.uid(),'license_update',jsonb_build_object('previous',v_old,'plan',p_plan,'expires_on',p_expires));
end; $$;
create or replace function public.satria_platform_event_list(p_before bigint default null,p_limit integer default 50)
returns table(event_id bigint,organization_id uuid,actor uuid,action text,details jsonb,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 return query select e.event_id,e.organization_id,e.actor,e.action,e.details,e.created_at from public.satria_platform_events e
 where p_before is null or e.event_id<p_before order by e.event_id desc limit greatest(1,least(coalesce(p_limit,50),100));
end; $$;
create function public.satria_platform_summary() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
declare today date := (now() at time zone 'Asia/Pontianak')::date;
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 return jsonb_build_object('organizations',(select count(*) from public.satria_organizations),
 'active_memberships',(select count(*) from public.satria_memberships where active),
 'valid_licenses',(select count(*) from public.satria_platform_licenses where expires_on>=today or (plan='internal' and expires_on is null)),
 'due_licenses',(select count(*) from public.satria_platform_licenses where expires_on<=today+30),
 'server_date',today,'checked_at',now());
end; $$;
-- Rate limit before a platform Edge Function creates an Auth account. Do not store passwords.
create table public.satria_platform_provision_attempts(actor uuid not null references auth.users(id) on delete cascade, attempted_at timestamptz not null default now());
create index satria_platform_provision_attempts_actor_time on public.satria_platform_provision_attempts(actor,attempted_at);
alter table public.satria_platform_provision_attempts enable row level security;
revoke all on public.satria_platform_provision_attempts from public,anon,authenticated;
create function public.satria_platform_consume_provision_slot() returns boolean
language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_can_access() or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Platform MFA required' using errcode='42501'; end if;
 perform 1 from public.satria_platform_admins where user_id=auth.uid() for update;
 if not found or not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 delete from public.satria_platform_provision_attempts where actor=auth.uid() and attempted_at<now()-interval '1 day';
 if (select count(*) from public.satria_platform_provision_attempts where actor=auth.uid() and attempted_at>=now()-interval '1 hour')>=5 then return false; end if;
 insert into public.satria_platform_provision_attempts(actor) values(auth.uid()); return true;
end; $$;
revoke all on function public.satria_platform_mfa_status(),public.satria_platform_can_access(),public.satria_platform_enable_mfa(),public.satria_platform_summary(),public.satria_platform_consume_provision_slot() from public,anon,authenticated;
grant execute on function public.satria_platform_mfa_status(),public.satria_platform_can_access(),public.satria_platform_enable_mfa(),public.satria_platform_summary(),public.satria_platform_consume_provision_slot() to authenticated;
commit;
