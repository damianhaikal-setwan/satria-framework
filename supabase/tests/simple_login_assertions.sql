-- STAGING ONLY: synthetic users, rollback at end.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
begin
 insert into auth.users(id,aud,role,email,created_at,updated_at) select u,'authenticated','authenticated','qa-rc2-'||u::text||'@example.invalid',now(),now() from unnest(array[a,b]) u;
 insert into public.satria_organizations(id,name) values(o,'QA RC2 A'),(x,'QA RC2 B');
 insert into public.satria_memberships(organization_id,user_id,role,active) values(o,a,'admin',true),(x,a,'viewer',false);
 insert into public.satria_platform_admins(user_id) values(b);
 perform set_config('rc2.a',a::text,true);perform set_config('rc2.b',b::text,true);perform set_config('rc2.o',o::text,true);
end $$;
set local role authenticated;
do $$
declare a uuid:=current_setting('rc2.a')::uuid; b uuid:=current_setting('rc2.b')::uuid; o uuid:=current_setting('rc2.o')::uuid; c jsonb;
begin
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','aal','aal1')::text,true);
 c:=public.satria_login_context();
 if (c->>'platform')::boolean or jsonb_array_length(c->'workspaces')<>1 or c->'workspaces'->0->>'id'<>o::text then raise exception 'Scope leak';end if;
 begin perform public.satria_platform_summary();raise exception 'Tenant accessed platform';exception when insufficient_privilege then null;end;
 begin perform public.satria_platform_consume_provision_slot();raise exception 'Tenant provisioned';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','aal','aal1')::text,true);
 c:=public.satria_login_context();if not (c->>'platform')::boolean or jsonb_array_length(c->'workspaces')<>0 then raise exception 'Platform routing failed';end if;
 perform public.satria_platform_summary();
 for i in 1..5 loop if not public.satria_platform_consume_provision_slot() then raise exception 'Unexpected rate limit';end if;end loop;
 if public.satria_platform_consume_provision_slot() then raise exception 'Rate limit bypass';end if;
end $$;
reset role;
do $$ begin if has_function_privilege('anon','public.satria_login_context()','EXECUTE') then raise exception 'Anonymous login context';end if;end $$;
rollback;
