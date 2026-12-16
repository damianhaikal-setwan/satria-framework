-- SATRIA strict isolation: staging-only integration test. Requires all migrations
-- through 20261216000200. Execute as SQL Editor postgres; always ROLLBACK.
begin;
do $$
declare
 v_super uuid:=gen_random_uuid();v_admin uuid:=gen_random_uuid();v_operator uuid:=gen_random_uuid();
 v_org uuid:=gen_random_uuid();v_second uuid:=gen_random_uuid();
 v_payload jsonb;
begin
 insert into auth.users(id,aud,role,email,created_at,updated_at)
 select x,'authenticated','authenticated','qa-opd-'||x::text||'@example.invalid',now(),now()
 from unnest(array[v_super,v_admin,v_operator]) x;
 insert into public.satria_organizations(id,name) values(v_org,'QA Strict OPD'),(v_second,'QA Strict Second Workspace');
 insert into public.satria_platform_admins(user_id) values(v_super);
 insert into public.satria_memberships(organization_id,user_id,role,active) values
 (v_org,v_admin,'admin',true),(v_org,v_operator,'operator',true);
 insert into public.satria_opds(organization_id,opd_id,name) values
 (v_org,'opd-a','QA OPD A'),(v_org,'opd-b','QA OPD B');
 insert into public.satria_membership_opds(organization_id,user_id,opd_id,created_by) values
 (v_org,v_admin,'opd-a',v_super),(v_org,v_operator,'opd-b',v_super);
 insert into public.satria_membership_years(organization_id,user_id,fiscal_year,created_by) values
 (v_org,v_admin,2026,v_super),(v_org,v_operator,2027,v_super);
 v_payload:=jsonb_build_object(
  'pemda','{}'::jsonb,'meta','{}'::jsonb,'penomoran','{}'::jsonb,
  'opd',jsonb_build_array(jsonb_build_object('id','opd-a','nama','QA OPD A'),jsonb_build_object('id','opd-b','nama','QA OPD B')),
  'tahun',jsonb_build_array(2026,2027),
  'unit','[]'::jsonb,'pejabat','[]'::jsonb,'penyedia','[]'::jsonb,'akun','[]'::jsonb,'kode','[]'::jsonb,
  'paket',jsonb_build_array(
    jsonb_build_object('id','pkg-a','opd','opd-a','tahun',2026,'nama','Rahasia A','penawaran','[]'::jsonb),
    jsonb_build_object('id','pkg-b','opd','opd-b','tahun',2027,'nama','Rahasia B','penawaran','[]'::jsonb)),
  'rupBank',jsonb_build_array(
    jsonb_build_object('id','rup-a','opd','opd-a','tahun',2026,'nama','RUP A'),
    jsonb_build_object('id','rup-b','opd','opd-b','tahun',2027,'nama','RUP B'))
 );
 insert into public.satria_state(organization_id,payload,version) values(v_org,v_payload,1);
 insert into public.satria_state(organization_id,payload,version) values(v_second,v_payload,1);
 perform set_config('satria_test.super',v_super::text,true);
 perform set_config('satria_test.admin',v_admin::text,true);
 perform set_config('satria_test.operator',v_operator::text,true);
 perform set_config('satria_test.org',v_org::text,true);
 perform set_config('satria_test.second',v_second::text,true);
end $$;
set local role authenticated;
do $$
declare
 v_super uuid:=current_setting('satria_test.super')::uuid;
 v_admin uuid:=current_setting('satria_test.admin')::uuid;
 v_operator uuid:=current_setting('satria_test.operator')::uuid;
 v_org uuid:=current_setting('satria_test.org')::uuid;
 v_second uuid:=current_setting('satria_test.second')::uuid;
 v_result jsonb;
begin
 -- An old-style admin role WITHOUT platform entitlement is never global.
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
 if public.satria_is_admin(v_org) or public.satria_platform_is_admin() then
  raise exception 'Ordinary admin escalated to Super Admin';end if;
 if not public.satria_user_can_access_scope(v_org,'opd-a',2026)
   or public.satria_user_can_access_scope(v_org,'opd-b',2027)
   or public.satria_user_can_access_scope(v_org,'opd-a',2027) then
  raise exception 'Ordinary admin scope boundary failed';end if;
 if exists(select 1 from public.satria_state where organization_id=v_org) then
  raise exception 'Ordinary admin reads full snapshot';end if;
 v_result:=public.satria_get_scoped_state(v_org);
 if (v_result->'scope'->>'role')<>'operator'
   or jsonb_array_length(v_result->'payload'->'paket')<>1
   or v_result->'payload'->'paket'->0->>'id'<>'pkg-a'
   or jsonb_array_length(v_result->'payload'->'rupBank')<>1
   or v_result->'payload'->'rupBank'->0->>'id'<>'rup-a'
   or jsonb_array_length(v_result->'payload'->'opd')<>1 then
  raise exception 'Scoped snapshot contains another OPD or invalid role';end if;
 v_result:=public.satria_get_incremental_records(v_org,-1,null);
 if (v_result->>'mode')<>'full'
   or jsonb_array_length(v_result->'payload'->'paket')<>1 then
  raise exception 'Incremental full response leaked other OPD';end if;
 if public.satria_media_allowed(v_org::text||'/opd/opd-b/product/2027/00000000-0000-0000-0000-000000000000.png',false)
   or not public.satria_media_allowed(v_org::text||'/opd/opd-a/product/2026/00000000-0000-0000-0000-000000000000.png',false) then
  raise exception 'Private media boundary failed';end if;
 begin
  perform public.satria_save_state(v_org,1,'{}'::jsonb);
  raise exception 'Ordinary admin replaced full snapshot';
 exception when insufficient_privilege then null;end;
 begin
  perform public.satria_apply_state_delta(v_org,1,jsonb_build_array(jsonb_build_object(
    'collection','paket','op','upsert','id','pkg-b','row',jsonb_build_object('id','pkg-b','opd','opd-b','tahun',2027,'nama','Hijack'))));
  raise exception 'Ordinary admin modified another OPD';
 exception when insufficient_privilege then null;end;
 begin
  perform public.satria_platform_open_workspace(v_second);
  raise exception 'Ordinary admin opened another workspace';
 exception when insufficient_privilege then null;end;
 if has_function_privilege('authenticated','public.satria_save_scoped_state(uuid,bigint,jsonb)','EXECUTE')
   or has_function_privilege('authenticated','public.satria_platform_set_workspace_access(uuid,uuid,boolean)','EXECUTE') then
  raise exception 'Retired unsafe RPC remains callable';end if;
 -- Operator has a different OPD/year, regardless of normal admin membership.
 perform set_config('request.jwt.claim.sub',v_operator::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_operator,'role','authenticated')::text,true);
 v_result:=public.satria_get_scoped_state(v_org);
 if jsonb_array_length(v_result->'payload'->'paket')<>1
   or v_result->'payload'->'paket'->0->>'id'<>'pkg-b' then
  raise exception 'Operator OPD B scope failed';end if;
 -- Only registered Super Admin auto-enters any workspace without approvals.
 perform set_config('request.jwt.claim.sub',v_super::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_super,'role','authenticated')::text,true);
 if not public.satria_platform_open_workspace(v_org)
   or not public.satria_platform_open_workspace(v_second)
   or not public.satria_is_admin(v_org) or not public.satria_is_admin(v_second) then
  raise exception 'Super Admin cross-workspace access failed';end if;
 if (select count(*) from public.satria_state where organization_id in(v_org,v_second))<>2 then
  raise exception 'Super Admin did not receive authorized full snapshot';end if;
end $$;
rollback;
