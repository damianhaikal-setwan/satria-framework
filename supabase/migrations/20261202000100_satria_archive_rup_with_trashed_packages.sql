-- Allow archiving a RUP when its only dependents are archived packages.
-- Active package checks, transaction archive guard, permissions and restore ordering remain intact.
-- Requires 20261112030000 recovery-order migration. No data changes here.
begin;
do $migration$
declare
  v_def text;
  v_old constant text := 'if p_collection<>''paket'' and exists (';
  v_new constant text := 'if p_collection not in (''paket'',''rupBank'') and exists (';
begin
  select pg_get_functiondef(to_regprocedure('public.satria_archive_record_preorder(uuid,bigint,text,text)')) into v_def;
  if v_def is null then
    raise exception 'Migrasi recovery-order belum tersedia; tidak ada perubahan';
  end if;
  if strpos(v_def, v_new)>0 and strpos(v_def,v_old)=0 then return; end if;
  if strpos(v_def,v_old)=0 or (length(v_def)-length(replace(v_def,v_old,'')))<>length(v_old)
     or strpos(v_def,'Bank RUP masih dipakai paket aktif')=0
     or strpos(v_def,'satria_apply_state_delta_internal')=0 then
    raise exception 'Definisi RPC berbeda dari versi SATRIA yang diperiksa; tidak ada perubahan';
  end if;
  execute replace(v_def,v_old,v_new);
end;
$migration$;
revoke all on function public.satria_archive_record_preorder(uuid,bigint,text,text) from public,anon,authenticated;
commit;
