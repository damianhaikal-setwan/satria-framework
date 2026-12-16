-- READ ONLY. Inventory before implementing license enforcement. Do not use as a completeness proof.
select schemaname,tablename,policyname,cmd,roles,qual,with_check from pg_policies
where schemaname in ('public','storage') order by schemaname,tablename,policyname;
select n.nspname as schema,p.proname,pg_get_function_identity_arguments(p.oid) as arguments,p.prosecdef as security_definer,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname like 'satria_%' order by p.proname,arguments;
