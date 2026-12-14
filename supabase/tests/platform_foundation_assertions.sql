-- STAGING ONLY: after migration; read-only catalog assertions, no user/data mutations.
do $$
declare t text; f text;
begin
 foreach t in array array['satria_platform_admins','satria_platform_licenses','satria_platform_events'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing: %',t; end if;
  if has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Unexpected direct table grant: %',t; end if;
 end loop;
 foreach f in array array['satria_platform_is_admin()','satria_platform_list(uuid,integer)','satria_platform_provision(text,uuid,text,date)','satria_platform_set_license(uuid,text,date)'] loop
  if has_function_privilege('anon','public.'||f,'EXECUTE') or not has_function_privilege('authenticated','public.'||f,'EXECUTE') then raise exception 'Unexpected function grant: %',f; end if;
 end loop;
 if to_regprocedure('public.satria_platform_workspace_list(uuid,integer)') is not null then
  foreach f in array array['satria_platform_workspace_list(uuid,integer)','satria_platform_set_workspace_access(uuid,uuid,boolean)','satria_platform_event_list(bigint,integer)'] loop
   if has_function_privilege('anon','public.'||f,'EXECUTE') or not has_function_privilege('authenticated','public.'||f,'EXECUTE') then raise exception 'Unexpected unified function grant: %',f; end if;
  end loop;
 end if;
end $$;
