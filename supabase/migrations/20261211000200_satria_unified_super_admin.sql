-- Unified Super Admin: platform entitlement and organization membership are independent.
-- No blanket RLS bypass. Existing organization Admin membership remains the business boundary.
begin;
create or replace function public.satria_platform_is_admin() returns boolean
language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select auth.uid() is not null and exists(select 1 from public.satria_platform_admins where user_id=auth.uid());
$$;

alter table public.satria_platform_events drop constraint satria_platform_events_action_check;
alter table public.satria_platform_events add constraint satria_platform_events_action_check
 check(action in ('provision','license_update','workspace_membership'));

-- Reuse the existing authorized, paginated organization list.
create function public.satria_platform_workspace_list(p_after uuid default null,p_limit integer default 50)
returns table(organization_id uuid,organization_name text,active_members bigint,plan text,expires_on date,workspace_access boolean)
language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select o.organization_id,o.organization_name,o.active_members,o.plan,o.expires_on,
 exists(select 1 from public.satria_memberships m where m.organization_id=o.organization_id and m.user_id=auth.uid() and m.active and m.role='admin')
 from public.satria_platform_list(p_after,p_limit) o order by o.organization_id;
$$;

-- Track membership changes of a platform account even if made by a trusted SQL/Edge path.
create function public.satria_platform_log_workspace_membership() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_old jsonb; v_new jsonb; v_user uuid; v_org uuid;
begin
 if tg_op <> 'INSERT' then v_old:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then v_new:=to_jsonb(new); end if;
 -- Membership identity should not be moved. Log both sides if an existing row is moved.
 if tg_op='UPDATE' and (old.organization_id<>new.organization_id or old.user_id<>new.user_id) then
  if exists(select 1 from public.satria_platform_admins where user_id=old.user_id or user_id=new.user_id) then
   raise exception 'Change platform workspace memberships by grant/revoke, not by moving identities' using errcode='22023';
  end if;
 end if;
 v_user:=coalesce((v_new->>'user_id')::uuid,(v_old->>'user_id')::uuid);
 v_org:=coalesce((v_new->>'organization_id')::uuid,(v_old->>'organization_id')::uuid);
 if exists(select 1 from public.satria_platform_admins where user_id=v_user)
 and (tg_op<>'UPDATE' or v_old->>'role' is distinct from v_new->>'role' or v_old->>'active' is distinct from v_new->>'active') then
  insert into public.satria_platform_events(organization_id,actor,action,details)
  values(v_org,auth.uid(),'workspace_membership',jsonb_build_object('target_user_id',v_user,'operation',tg_op,'previous',v_old,'next',v_new,'session_id',auth.jwt()->>'session_id'));
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end; $$;
create trigger satria_platform_workspace_membership_audit after insert or update or delete on public.satria_memberships
 for each row execute function public.satria_platform_log_workspace_membership();

-- Tenant Admin grants/revokes platform support access in its own organization only.
-- This is account administration, not a procurement approval or verification workflow.
create function public.satria_platform_set_workspace_access(p_org uuid,p_target uuid,p_enable boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_member public.satria_memberships%rowtype;
begin
 if auth.uid() is null or public.satria_platform_is_admin() or not public.satria_is_admin(p_org) then
  raise exception 'Only a non-platform active organization Admin may manage workspace access' using errcode='42501';
 end if;
 if p_enable is null or p_target is null or p_target=auth.uid() then raise exception 'Invalid workspace access request' using errcode='22023'; end if;
 perform 1 from public.satria_organizations where id=p_org for update;
 if not found or not public.satria_is_admin(p_org) then raise exception 'Organization access denied' using errcode='42501'; end if;
 -- Lock target whitelist row against concurrent removal.
 perform 1 from public.satria_platform_admins where user_id=p_target for key share;
 if not found then raise exception 'Target is not a registered Super Admin' using errcode='22023'; end if;
 select * into v_member from public.satria_memberships where organization_id=p_org and user_id=p_target for update;
 if found and v_member.role<>'admin' then raise exception 'Existing Operator/Viewer membership will not be overwritten' using errcode='22023'; end if;
 if p_enable then
  insert into public.satria_memberships(organization_id,user_id,role,active) values(p_org,p_target,'admin',true)
  on conflict(organization_id,user_id) do update set active=true where satria_memberships.role='admin' and not satria_memberships.active;
 else
  update public.satria_memberships set active=false where organization_id=p_org and user_id=p_target and role='admin' and active;
 end if;
 return exists(select 1 from public.satria_memberships where organization_id=p_org and user_id=p_target and role='admin' and active);
end; $$;

-- Read-only list of platform activity, using keyset pagination.
create function public.satria_platform_event_list(p_before bigint default null,p_limit integer default 50)
returns table(event_id bigint,organization_id uuid,actor uuid,action text,details jsonb,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_is_admin() then raise exception 'Platform access denied' using errcode='42501'; end if;
 return query select e.event_id,e.organization_id,e.actor,e.action,e.details,e.created_at from public.satria_platform_events e
 where p_before is null or e.event_id<p_before order by e.event_id desc limit greatest(1,least(coalesce(p_limit,50),100));
end; $$;
revoke all on function public.satria_platform_workspace_list(uuid,integer),public.satria_platform_set_workspace_access(uuid,uuid,boolean),public.satria_platform_event_list(bigint,integer),public.satria_platform_log_workspace_membership() from public,anon,authenticated;
grant execute on function public.satria_platform_workspace_list(uuid,integer),public.satria_platform_set_workspace_access(uuid,uuid,boolean),public.satria_platform_event_list(bigint,integer) to authenticated;
commit;
