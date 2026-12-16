-- RC2: password-only platform access; preserve membership and business RLS.
begin;
create or replace function public.satria_platform_can_access() returns boolean
language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select coalesce(public.satria_platform_is_admin(),false);
$$;
create or replace function public.satria_platform_consume_provision_slot() returns boolean
language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 perform 1 from public.satria_platform_admins where user_id=auth.uid() for update;
 if not found or not public.satria_platform_can_access() then raise exception 'Platform access denied' using errcode='42501'; end if;
 delete from public.satria_platform_provision_attempts where actor=auth.uid() and attempted_at<now()-interval '1 day';
 if (select count(*) from public.satria_platform_provision_attempts where actor=auth.uid() and attempted_at>=now()-interval '1 hour')>=5 then return false; end if;
 insert into public.satria_platform_provision_attempts(actor) values(auth.uid()); return true;
end; $$;
 drop function public.satria_platform_enable_mfa();
 drop function public.satria_platform_mfa_status();
 alter table public.satria_platform_admins drop column mfa_required;
 create function public.satria_login_context() returns jsonb
 language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select jsonb_build_object('platform',coalesce(public.satria_platform_is_admin(),false), 'workspaces',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role) order by o.name,o.id) from public.satria_memberships m join public.satria_organizations o on o.id=m.organization_id where m.user_id=auth.uid() and m.active),'[]'::jsonb));
 $$;
 revoke all on function public.satria_login_context() from public,anon,authenticated;
 grant execute on function public.satria_login_context() to authenticated;
 commit;
