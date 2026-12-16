-- STAGING ONLY, postgres SQL Editor, after 20261214000100. Rollback all synthetic data.
-- This verifies server authorization, not actual MFA enrollment or production tenant isolation.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); o uuid:=gen_random_uuid();
begin
 insert into auth.users(id,aud,role,email,created_at,updated_at) select x,'authenticated','authenticated','qa-rc-'||x::text||'@example.invalid',now(),now() from unnest(array[a,b,p]) x;
 insert into public.satria_organizations(id,name) values(o,'QA commercial RC');
 insert into public.satria_memberships(organization_id,user_id,role,active) values(o,a,'admin',true);
 insert into public.satria_platform_admins(user_id,mfa_required) values(b,false),(p,true);
 perform set_config('satria_rc.admin',a::text,true);perform set_config('satria_rc.legacy',b::text,true);perform set_config('satria_rc.mfa',p::text,true);perform set_config('satria_rc.org',o::text,true);
end $$;
set local role authenticated;
do $$
declare a uuid:=current_setting('satria_rc.admin')::uuid; b uuid:=current_setting('satria_rc.legacy')::uuid; p uuid:=current_setting('satria_rc.mfa')::uuid; o uuid:=current_setting('satria_rc.org')::uuid;
begin
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','aal','aal1')::text,true);
 if public.satria_platform_can_access() then raise exception 'Tenant Admin passed platform authorization'; end if;
 begin perform public.satria_platform_summary();raise exception 'Tenant Admin read platform summary';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','aal','aal1')::text,true);
 if not public.satria_platform_can_access() then raise exception 'Legacy platform account locked out';end if;
 perform public.satria_platform_summary();
 begin perform public.satria_platform_consume_provision_slot();raise exception 'Provisioning without MFA allowed';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_enable_mfa();raise exception 'MFA activated without verified factor';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',p::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated','aal','aal1')::text,true);
 if not public.satria_platform_is_admin() or public.satria_platform_can_access() then raise exception 'Platform identity/assurance separation failed';end if;
 begin perform public.satria_platform_workspace_list(null,10);raise exception 'MFA-required account read organization list';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_set_license(o,'internal',null);raise exception 'MFA-required account changed license';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_event_list(null,10);raise exception 'MFA-required account read audit';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_provision('QA blocked',a,'trial',current_date);raise exception 'MFA-required account created organization';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_set_workspace_access(o,p,true);raise exception 'MFA-required platform account self-granted access';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated','aal','aal2')::text,true);
 if public.satria_platform_can_access() then raise exception 'Stale AAL2 without verified factor granted access';end if;
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.satria_platform_summary()','EXECUTE') or has_function_privilege('anon','public.satria_platform_enable_mfa()','EXECUTE') or has_function_privilege('anon','public.satria_platform_consume_provision_slot()','EXECUTE') then raise exception 'Anonymous platform privileges';end if;
end $$;
rollback;
