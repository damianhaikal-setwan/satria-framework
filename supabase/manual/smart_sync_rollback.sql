-- OPTIONAL ROLLBACK ONLY. Do not run during normal installation.
-- Drops the derived projection and new incremental RPC only. Existing state and trash remain intact.
-- New frontend falls back to the original authorized snapshot path on missing RPC.
begin;
lock table public.satria_state in share row exclusive mode;
drop trigger if exists satria_state_sync_records on public.satria_state;
drop function if exists public.satria_get_incremental_records(uuid,bigint,jsonb);
drop function if exists public.satria_sync_records_trigger();
drop function if exists public.satria_refresh_sync_records(uuid,jsonb,bigint,jsonb);
drop table if exists public.satria_sync_records;
notify pgrst, 'reload schema';
commit;
