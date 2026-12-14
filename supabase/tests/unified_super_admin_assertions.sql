-- STAGING ONLY. Synthetic users and organizations; all changes roll back.
-- Run as postgres after both Commercial migrations; DO NOT run in production.
begin;
do $$
declare p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); o1 uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid();
begin
 insert into auth.users(id,aud,role,email,created_at,updated_at)
 select x,'authenticated','authenticated','qa-unified-'||x::text||'@example.invalid',now(),now() from unnest(array[p,a,b,v]) x;
 insert into public.satria_organizations(id,name) values(o1,'QA Unified A'),(o2,'QA Unified B');
 insert into public.satria_memberships(organization_id,user_id,role,active) values(o1,a,'admin',true),(o2,b,'admin',true),(o1,v,'viewer',true);
 insert into public.satria_platform_admins(user_id) values(p);
 insert into public.satria_state(organization_id,payload,version) values(o1,'{}',1),(o2,'{}',1);
 perform set_config('satria_test.platform',p::text,true);perform set_config('satria_test.admin_a',a::text,true);perform set_config('satria_test.admin_b',b::text,true);perform set_config('satria_test.viewer',v::text,true);perform set_config('satria_test.org_a',o1::text,true);perform set_config('satria_test.org_b',o2::text,true);
end $$;
set local role authenticated;
do $$
declare p uuid:=current_setting('satria_test.platform')::uuid; a uuid:=current_setting('satria_test.admin_a')::uuid; b uuid:=current_setting('satria_test.admin_b')::uuid; v uuid:=current_setting('satria_test.viewer')::uuid; o1 uuid:=current_setting('satria_test.org_a')::uuid; o2 uuid:=current_setting('satria_test.org_b')::uuid;
begin
 -- Unassigned platform account can manage platform metadata, not business data.
 perform set_config('request.jwt.claim.sub',p::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated','session_id',gen_random_uuid())::text,true);
 if not public.satria_platform_is_admin() or public.satria_is_admin(o1) or public.satria_is_admin(o2) then raise exception 'Unassigned platform account has incorrect permissions'; end if;
 if exists(select 1 from public.satria_state where organization_id in(o1,o2)) then raise exception 'Unassigned platform account reads business state'; end if;
 begin perform public.satria_platform_set_workspace_access(o1,p,true); raise exception 'Platform self-grant was accepted'; exception when insufficient_privilege then null; end;
 -- Viewer cannot grant. An Admin cannot grant in another organization.
 perform set_config('request.jwt.claim.sub',v::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 begin perform public.satria_platform_set_workspace_access(o1,p,true); raise exception 'Viewer grant was accepted'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 begin perform public.satria_platform_set_workspace_access(o2,p,true); raise exception 'Cross-organization grant was accepted'; exception when insufficient_privilege then null; end;
 begin perform public.satria_platform_workspace_list(null,1); raise exception 'Ordinary Admin accessed platform list'; exception when insufficient_privilege then null; end;
 if not public.satria_platform_set_workspace_access(o1,p,true) then raise exception 'Authorized grant failed'; end if;
 -- Same account retains platform access and gets full organization Admin permission only on A.
 perform set_config('request.jwt.claim.sub',p::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated')::text,true);
 if not public.satria_platform_is_admin() or not public.satria_is_admin(o1) or not public.satria_can_write(o1) or public.satria_is_member(o2) or public.satria_can_write(o2) then raise exception 'Unified permissions or tenant boundary failed'; end if;
 if not exists(select 1 from public.satria_state where organization_id=o1) or exists(select 1 from public.satria_state where organization_id=o2) then raise exception 'Tenant isolation on state read failed'; end if;
 begin perform public.satria_platform_set_workspace_access(o2,p,true); raise exception 'Cross-tenant self-grant accepted'; exception when insufficient_privilege then null; end;
 -- Revocation removes business rights, without removing the platform entitlement.
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if public.satria_platform_set_workspace_access(o1,p,false) then raise exception 'Authorized revoke failed'; end if;
 perform set_config('request.jwt.claim.sub',p::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated')::text,true);
 if not public.satria_platform_is_admin() or public.satria_is_member(o1) or public.satria_can_write(o1) or exists(select 1 from public.satria_state where organization_id=o1) then raise exception 'Revocation failed'; end if;
 if (select count(*) from public.satria_platform_event_list(null,100) e where e.organization_id=o1 and e.action='workspace_membership' and e.actor=a and e.details->>'target_user_id'=p::text)<>2 then
  -- Query against the audit table itself below as postgres to avoid pagination on a busy staging database.
  raise notice 'Check the unpaginated audit assertion after RESET ROLE';
 end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.satria_platform_events e where e.organization_id=current_setting('satria_test.org_a')::uuid and e.action='workspace_membership' and e.actor=current_setting('satria_test.admin_a')::uuid and e.details->>'target_user_id'=current_setting('satria_test.platform'))<>2 then raise exception 'Grant/revoke audit entries missing'; end if;
 if has_function_privilege('anon','public.satria_platform_workspace_list(uuid,integer)','EXECUTE') or has_function_privilege('anon','public.satria_platform_set_workspace_access(uuid,uuid,boolean)','EXECUTE') or has_function_privilege('anon','public.satria_platform_event_list(bigint,integer)','EXECUTE') then raise exception 'Anonymous execution must not be allowed'; end if;
end $$;
rollback;
