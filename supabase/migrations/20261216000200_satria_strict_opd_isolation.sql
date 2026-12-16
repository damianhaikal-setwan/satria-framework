-- SATRIA: strict OPD isolation. Only an Auth account explicitly registered in
-- satria_platform_admins AND active in this workspace has global business access.
-- Legacy organization "admin" is an OPD-scoped editor, never an implicit bypass.
-- IMPORTANT: assign OPD/year for existing non-platform admins before they log in
-- after this migration; unassigned accounts intentionally receive 42501 (fail closed).
-- No multi-step approvals. Apply in timestamp order; run tests on staging first.
begin;

-- The authenticated platform entitlement is not editable from the browser.
-- Requiring active workspace membership preserves the existing tenant boundary.
create or replace function public.satria_is_admin(p_org uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select public.satria_platform_is_admin() and exists (
   select 1 from public.satria_memberships m where m.organization_id=p_org
    and m.user_id=auth.uid() and m.active and m.role='admin'
 );
$$;

-- OPD and fiscal-year authorization must consult current ACTIVE assignments.
create or replace function public.satria_user_can_access_opd(p_organization_id uuid,p_opd_id text)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select auth.uid() is not null and p_opd_id is not null
 and exists(select 1 from public.satria_memberships m where m.organization_id=p_organization_id
   and m.user_id=auth.uid() and m.active)
 and (public.satria_is_admin(p_organization_id) or exists(
   select 1 from public.satria_membership_opds mo
   join public.satria_opds o on o.organization_id=mo.organization_id and o.opd_id=mo.opd_id and o.active
   where mo.organization_id=p_organization_id and mo.user_id=auth.uid() and mo.opd_id=p_opd_id));
$$;
create or replace function public.satria_user_can_access_scope(p_organization_id uuid,p_opd_id text,p_fiscal_year integer)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select p_fiscal_year between 2000 and 2200
   and public.satria_user_can_access_opd(p_organization_id,p_opd_id)
   and (public.satria_is_admin(p_organization_id) or exists(
      select 1 from public.satria_membership_years my where my.organization_id=p_organization_id
       and my.user_id=auth.uid() and my.fiscal_year=p_fiscal_year));
$$;

-- Roster / assignments are security-sensitive, not the right of an ordinary OPD admin.
-- Use Super Admin for user management and scope assignments.
revoke all on function public.satria_platform_set_workspace_access(uuid,uuid,boolean) from public,anon,authenticated;
-- Super Admin enters a workspace directly, without asking an OPD user to approve access.
-- Membership events already carry an audit trigger, and no password/token is exposed.
create or replace function public.satria_platform_open_workspace(p_org uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if not public.satria_platform_is_admin() then
  raise exception 'Only Super Admin may open all OPDs' using errcode='42501';
 end if;
 perform 1 from public.satria_organizations where id=p_org for update;
 if not found then raise exception 'Workspace not found' using errcode='P0002';end if;
 insert into public.satria_memberships(organization_id,user_id,role,active)
 values(p_org,auth.uid(),'admin',true)
 on conflict(organization_id,user_id) do update set role='admin',active=true
 where satria_memberships.role<>'admin' or not satria_memberships.active;
 return true;
end; $$;
revoke all on function public.satria_platform_open_workspace(uuid) from public,anon,authenticated;
grant execute on function public.satria_platform_open_workspace(uuid) to authenticated;



-- Scoped read: even a workspace role=admin only receives its assigned OPD+TA.
create or replace function public.satria_get_scoped_state(p_organization_id uuid)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_opd_ids text[];
  v_years integer[];
  v_state public.satria_state%rowtype;
  v_packages jsonb;
  v_payload jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select m.role into v_role from public.satria_memberships m
    where m.organization_id=p_organization_id and m.user_id=v_actor and m.active=true
    for share;
  if not found then raise exception 'Active organization membership required' using errcode = '42501'; end if;
  if public.satria_is_admin(p_organization_id) then
    raise exception 'Super Admin must use the full snapshot path' using errcode = '42501';
  end if;
  if v_role not in ('admin','operator','viewer') then raise exception 'Unsupported membership role' using errcode = '42501'; end if;

  select * into v_state from public.satria_state s where s.organization_id=p_organization_id;
  if not found then raise exception 'Organization snapshot is not initialized' using errcode = 'P0002'; end if;

  select coalesce(array_agg(mo.opd_id order by mo.opd_id), array[]::text[]) into v_opd_ids
    from public.satria_membership_opds mo
    join public.satria_opds o on o.organization_id=mo.organization_id and o.opd_id=mo.opd_id and o.active=true
    where mo.organization_id=p_organization_id and mo.user_id=v_actor;
  select coalesce(array_agg(my.fiscal_year order by my.fiscal_year), array[]::integer[]) into v_years
    from public.satria_membership_years my
    where my.organization_id=p_organization_id and my.user_id=v_actor
      and exists (
        select 1 from jsonb_array_elements_text(case when jsonb_typeof(v_state.payload->'tahun')='array' then v_state.payload->'tahun' else '[]'::jsonb end) y(value)
        where case when y.value ~ '^[0-9]{4}$' then y.value::integer=my.fiscal_year else false end
      );
  if cardinality(v_opd_ids)=0 then raise exception 'No active OPD assigned to this account' using errcode = '42501'; end if;
  if cardinality(v_years)=0 then raise exception 'No assigned fiscal year exists in the current organization snapshot' using errcode = '42501'; end if;

  select coalesce(jsonb_agg(p.value order by p.ord), '[]'::jsonb) into v_packages
  from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'paket')='array' then v_state.payload->'paket' else '[]'::jsonb end)
       with ordinality as p(value,ord)
  where p.value->>'opd' = any(v_opd_ids)
    and case when coalesce(p.value->>'tahun','') ~ '^[0-9]{4}$'
             then (p.value->>'tahun')::integer = any(v_years) else false end;

  -- Bank RUP is scoped by both OPD and fiscal year, just like packages.
  select jsonb_build_object(
    'rupBank', coalesce((select jsonb_agg(r.value order by r.ord)
      from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'rupBank')='array' then v_state.payload->'rupBank' else '[]'::jsonb end)
      with ordinality as r(value,ord)
      where r.value->>'opd'=any(v_opd_ids)
        and case when coalesce(r.value->>'tahun','') ~ '^[0-9]{4}$'
                 then (r.value->>'tahun')::integer=any(v_years) else false end), '[]'::jsonb),
    'pemda', coalesce(v_state.payload->'pemda','{}'::jsonb),
    'meta', coalesce(v_state.payload->'meta','{}'::jsonb),
    'penomoran', coalesce(v_state.payload->'penomoran','{}'::jsonb),
    'akun', case when jsonb_typeof(v_state.payload->'akun')='array' then v_state.payload->'akun' else '[]'::jsonb end,
    'kode', case when jsonb_typeof(v_state.payload->'kode')='array' then v_state.payload->'kode' else '[]'::jsonb end,
    'tahun', to_jsonb(v_years),
    'users', '[]'::jsonb,
    'opd', coalesce((select jsonb_agg(o.value order by o.ord)
      from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'opd')='array' then v_state.payload->'opd' else '[]'::jsonb end)
      with ordinality as o(value,ord) where o.value->>'id'=any(v_opd_ids)), '[]'::jsonb),
    'unit', coalesce((select jsonb_agg(u.value order by u.ord)
      from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'unit')='array' then v_state.payload->'unit' else '[]'::jsonb end)
      with ordinality as u(value,ord) where u.value->>'opd'=any(v_opd_ids)), '[]'::jsonb),
    'pejabat', coalesce((select jsonb_agg(j.value order by j.ord)
      from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'pejabat')='array' then v_state.payload->'pejabat' else '[]'::jsonb end)
      with ordinality as j(value,ord) where j.value->>'opd'=any(v_opd_ids)), '[]'::jsonb),
    'paket', v_packages,
    'penyedia', coalesce((select jsonb_agg(s.value order by s.ord) from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'penyedia')='array' then v_state.payload->'penyedia' else '[]'::jsonb end) with ordinality s(value,ord) where exists (select 1 from jsonb_array_elements(v_packages) p(value) cross join lateral jsonb_array_elements(case when jsonb_typeof(p.value->'penawaran')='array' then p.value->'penawaran' else '[]'::jsonb end) offer(value) where offer.value->>'pen'=s.value->>'id')), '[]'::jsonb)
  ) into v_payload;

  return jsonb_build_object(
    'payload', v_payload,
    'version', v_state.version,
    'updated_at', v_state.updated_at,
    'updated_by', v_state.updated_by,
    'scope', jsonb_build_object('role',case when v_role='admin' then 'operator' else v_role end,'opd_ids',to_jsonb(v_opd_ids),'years',to_jsonb(v_years),'can_write',v_role in ('admin','operator'))
  );
end;
$$;


-- Retire the legacy full-array scoped save endpoint. It predates per-record delta
-- and cannot safely reconcile shared suppliers and catalog rows from a partial
-- OPD snapshot. The supported path is satria_apply_state_delta instead.
revoke all on function public.satria_save_scoped_state(uuid,bigint,jsonb) from public,anon,authenticated;


-- Latest validated delta engine, with server-derived effective role (never JWT metadata).
create or replace function public.satria_apply_state_delta_internal(
  p_organization_id uuid,
  p_expected_version bigint,
  p_changes jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_state public.satria_state%rowtype;
  v_payload jsonb;
  v_change jsonb;
  v_collection text;
  v_operation text;
  v_id text;
  v_row jsonb;
  v_old jsonb;
  v_value jsonb;
  v_array jsonb;
  v_next_array jsonb;
  v_found boolean;
  v_opd_ids text[] := array[]::text[];
  v_years integer[] := array[]::integer[];
  v_year_text text;
  v_year integer;
  v_old_year integer;
  v_changed_packages text[] := array[]::text[];
  v_changed_entities integer := 0;
  v_new_version bigint;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select m.role into v_role
  from public.satria_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = v_actor
    and m.active = true
  for share;
  if not found then
    raise exception 'Active organization membership required' using errcode = '42501';
  end if;
  if v_role = 'viewer' then
    raise exception 'Viewer is read-only' using errcode = '42501';
  end if;
  if v_role not in ('admin','operator') then
    raise exception 'Unsupported membership role' using errcode = '42501';
  end if;
  -- Only the server-registered Super Admin keeps the unrestricted admin branch.
  if v_role='admin' and not public.satria_is_admin(p_organization_id) then
    v_role:='operator';
  end if;
  if p_changes is null then
    raise exception 'Delta changes are required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'Delta changes must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_changes) < 1 or jsonb_array_length(p_changes) > 100
     or octet_length(p_changes::text) > 6000000 then
    raise exception 'Delta must contain 1–100 changes and be no larger than 6 MB' using errcode = '22023';
  end if;

  select * into v_state
  from public.satria_state s
  where s.organization_id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization snapshot is not initialized; an administrator must initialize it first' using errcode = 'P0002';
  end if;
  if p_expected_version is null or v_state.version <> p_expected_version then
    raise exception 'Version conflict: another user has saved newer data. Pull latest data and reconcile local changes before retrying.' using errcode = '40001';
  end if;
  v_payload := v_state.payload;

  if v_role <> 'admin' then
    select coalesce(array_agg(mo.opd_id order by mo.opd_id), array[]::text[])
    into v_opd_ids
    from public.satria_membership_opds mo
    join public.satria_opds o
      on o.organization_id = mo.organization_id
     and o.opd_id = mo.opd_id
     and o.active = true
    where mo.organization_id = p_organization_id
      and mo.user_id = v_actor;

    select coalesce(array_agg(my.fiscal_year order by my.fiscal_year), array[]::integer[])
    into v_years
    from public.satria_membership_years my
    where my.organization_id = p_organization_id
      and my.user_id = v_actor
      and exists (
        select 1
        from jsonb_array_elements_text(case when jsonb_typeof(v_payload->'tahun') = 'array' then v_payload->'tahun' else '[]'::jsonb end) y(value)
        where y.value ~ '^[0-9]{4}$' and y.value::integer = my.fiscal_year
      );
    if cardinality(v_opd_ids) = 0 or cardinality(v_years) = 0 then
      raise exception 'Operator requires at least one active OPD and assigned fiscal year' using errcode = '42501';
    end if;
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) x(value) loop
    if jsonb_typeof(v_change) is distinct from 'object' then
      raise exception 'Each delta must be a JSON object' using errcode = '22023';
    end if;
    v_collection := nullif(btrim(v_change->>'collection'), '');
    v_operation := lower(coalesce(v_change->>'op',''));
    if v_collection is null then
      raise exception 'Delta collection is required' using errcode = '22023';
    end if;

    -- Small, admin-only scalar/object settings. They are sent only when the setting changed.
    if v_collection = any(array['pemda','meta','penomoran','tahun']::text[]) then
      if v_role <> 'admin' then
        raise exception 'Only an administrator can change organization-wide settings or fiscal years' using errcode = '42501';
      end if;
      if v_operation <> 'replace' or not (v_change ? 'value') then
        raise exception 'Settings delta must use op=replace and include value' using errcode = '22023';
      end if;
      v_value := v_change->'value';
      if v_collection = 'tahun' then
        if jsonb_typeof(v_value) is distinct from 'array' then
          raise exception 'Fiscal years must be supplied as an array' using errcode = '22023';
        end if;
        if jsonb_array_length(v_value) < 1 then
          raise exception 'At least one fiscal year is required' using errcode = '22023';
        end if;
        for v_year_text in select value from jsonb_array_elements_text(v_value) y(value) loop
          if v_year_text !~ '^[0-9]{4}$' or v_year_text::integer < 2000 or v_year_text::integer > 2200 then
            raise exception 'Fiscal year must be a four-digit year from 2000 through 2200' using errcode = '22023';
          end if;
        end loop;
        if exists (
          select 1 from jsonb_array_elements_text(v_value) y(value)
          group by y.value having count(*) > 1
        ) then raise exception 'Fiscal years must be unique' using errcode = '23505'; end if;
        if exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
          where coalesce(p.value->>'tahun','') ~ '^[0-9]{4}$'
            and not exists (select 1 from jsonb_array_elements_text(v_value) y(value) where y.value = p.value->>'tahun')
        ) then raise exception 'Cannot remove a fiscal year still used by packages' using errcode = '23503'; end if;
        if exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'rupBank')='array' then v_payload->'rupBank' else '[]'::jsonb end) r(value)
          where coalesce(r.value->>'tahun','') ~ '^[0-9]{4}$'
            and not exists (select 1 from jsonb_array_elements_text(v_value) y(value) where y.value=r.value->>'tahun')
        ) then raise exception 'Cannot remove a fiscal year still used by Bank RUP' using errcode='23503'; end if;
        if exists (
          select 1 from public.satria_membership_years my
          where my.organization_id = p_organization_id
            and not exists (select 1 from jsonb_array_elements_text(v_value) y(value) where y.value::integer = my.fiscal_year)
        ) then raise exception 'Remove fiscal-year assignments before removing a year from the organization' using errcode = '23503'; end if;
      elsif jsonb_typeof(v_value) is distinct from 'object' then
        raise exception 'Organization setting must be a JSON object' using errcode = '22023';
      end if;
      v_payload := jsonb_set(v_payload, array[v_collection], v_value, true);
      v_changed_entities := v_changed_entities + 1;
      continue;
    end if;

    if v_collection not in ('paket','rupBank','opd','unit','pejabat','penyedia','akun','kode') then
      raise exception 'Unsupported delta collection: %', v_collection using errcode = '22023';
    end if;
    if v_role='operator' and v_collection in ('akun','penyedia') then
      raise exception 'Shared catalogs may only be changed by Super Admin' using errcode='42501';
    end if;
    if v_operation not in ('upsert','delete') then
      raise exception 'Array delta operation must be upsert or delete' using errcode = '22023';
    end if;
    v_array := case when jsonb_typeof(v_payload->v_collection) = 'array' then v_payload->v_collection else '[]'::jsonb end;
    v_id := nullif(btrim(v_change->>'id'), '');
    if v_operation = 'upsert' then
      v_row := v_change->'row';
      if jsonb_typeof(v_row) is distinct from 'object' then
        raise exception 'Upsert row must be a JSON object' using errcode = '22023';
      end if;
      v_id := coalesce(v_id, nullif(btrim(v_row->>'id'),''), nullif(btrim(v_row->>'kode'),''));
      if v_id is null or coalesce(v_row->>'id',v_row->>'kode') is distinct from v_id then
        raise exception 'Delta ID must match row.id (or row.kode for code catalog)' using errcode = '22023';
      end if;
    elsif v_id is null then
      raise exception 'Delete delta requires an ID' using errcode = '22023';
    end if;

    v_old := null;
    select e.value into v_old
    from jsonb_array_elements(v_array) e(value)
    where coalesce(e.value->>'id', e.value->>'kode') = v_id
    limit 1;

    if v_role <> 'admin' then
      if v_collection in ('paket','rupBank') then
        if v_old is not null and (
          not ((v_old->>'opd') = any(v_opd_ids))
          or coalesce(v_old->>'tahun','') !~ '^[0-9]{4}$'
          or not ((v_old->>'tahun')::integer = any(v_years))
        ) then raise exception 'Existing package is outside your assigned OPD/year scope' using errcode = '42501'; end if;
        v_value := case when v_operation='upsert' then v_row else v_old end;
        if v_value is null or not ((v_value->>'opd') = any(v_opd_ids))
           or coalesce(v_value->>'tahun','') !~ '^[0-9]{4}$'
           or not ((v_value->>'tahun')::integer = any(v_years)) then
          raise exception 'Package delta is outside your assigned OPD/year scope' using errcode = '42501';
        end if;
      elsif v_collection in ('unit','pejabat') then
        if v_old is not null and not ((v_old->>'opd') = any(v_opd_ids)) then
          raise exception 'Existing master row is outside your assigned OPD scope' using errcode = '42501';
        end if;
        v_value := case when v_operation='upsert' then v_row else v_old end;
        if v_value is null or not ((v_value->>'opd') = any(v_opd_ids)) then
          raise exception 'Master row is outside your assigned OPD scope' using errcode = '42501';
        end if;
      elsif v_collection not in ('penyedia','akun') then
        raise exception 'Operators cannot modify the % catalog', v_collection using errcode = '42501';
      end if;
    end if;

    if v_operation = 'delete' and v_old is null then
      raise exception 'Cannot delete missing row % from %', v_id, v_collection using errcode = 'P0002';
    end if;

    -- Validate master rows and stable identities before writing the delta.
    if v_operation = 'upsert' then
      if v_collection = 'paket' then
        if coalesce(v_row->>'tahun','') !~ '^[0-9]{4}$' or (v_row->>'tahun')::integer not between 2000 and 2200
           or nullif(btrim(v_row->>'opd'),'') is null then
          raise exception 'Package must contain a valid OPD and fiscal year' using errcode = '22023';
        end if;
        if not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'opd')='array' then v_payload->'opd' else '[]'::jsonb end) o(value)
          where o.value->>'id'=v_row->>'opd'
        ) then raise exception 'Package references an unknown OPD' using errcode='23503'; end if;
        if not exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(v_payload->'tahun')='array' then v_payload->'tahun' else '[]'::jsonb end) y(value)
          where y.value=v_row->>'tahun'
        ) then raise exception 'Package references a fiscal year not registered in the organization' using errcode='23503'; end if;
      elsif v_collection = 'rupBank' then
        if nullif(btrim(v_row->>'rup'),'') is null or nullif(btrim(v_row->>'nama'),'') is null
           or nullif(btrim(v_row->>'opd'),'') is null
           or coalesce(v_row->>'tahun','') !~ '^[0-9]{4}$'
           or (v_row->>'tahun')::integer not between 2000 and 2200 then
          raise exception 'Bank RUP needs code, package name, valid OPD and fiscal year' using errcode='22023'; end if;
        if coalesce(v_row->>'pagu','') !~ '^[0-9]+(\.[0-9]+)?$'
           or (v_row->>'pagu')::numeric <= 0 then
          raise exception 'Bank RUP budget must be a positive numeric amount' using errcode='22023'; end if;
        if not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'opd')='array' then v_payload->'opd' else '[]'::jsonb end) o(value)
          where o.value->>'id'=v_row->>'opd'
        ) then raise exception 'Bank RUP references an unknown OPD' using errcode='23503'; end if;
        if not exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(v_payload->'tahun')='array' then v_payload->'tahun' else '[]'::jsonb end) y(value)
          where y.value=v_row->>'tahun'
        ) then raise exception 'Bank RUP references an unregistered fiscal year' using errcode='23503'; end if;
        if exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'rupBank')='array' then v_payload->'rupBank' else '[]'::jsonb end) r(value)
          where r.value->>'id'<>v_id
            and r.value->>'opd'=v_row->>'opd'
            and r.value->>'tahun'=v_row->>'tahun'
            and lower(btrim(r.value->>'rup'))=lower(btrim(v_row->>'rup'))
        ) then raise exception 'Bank RUP already contains this code for the OPD and year' using errcode='23505'; end if;
        if v_old is not null
           and (v_old->>'opd',v_old->>'tahun',v_old->>'rup') is distinct from
               (v_row->>'opd',v_row->>'tahun',v_row->>'rup')
           and exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
             where p.value->>'rupBankId'=v_id
           ) then raise exception 'Cannot change Bank RUP code, OPD or year while linked packages exist' using errcode='23503'; end if;
      elsif v_collection in ('unit','pejabat') then
        if nullif(btrim(v_row->>'opd'),'') is null or not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'opd')='array' then v_payload->'opd' else '[]'::jsonb end) o(value)
          where o.value->>'id' = v_row->>'opd'
        ) then raise exception 'Master row references an unknown OPD' using errcode = '23503'; end if;
      elsif v_collection = 'opd' then
        if v_role <> 'admin' then raise exception 'Only an administrator can manage OPD catalog' using errcode = '42501'; end if;
        if nullif(btrim(v_row->>'nama'),'') is null or nullif(btrim(v_row->>'singkat'),'') is null then
          raise exception 'OPD requires name and abbreviation' using errcode = '22023';
        end if;
      elsif v_collection = 'akun' then
        if nullif(btrim(v_row->>'kode'),'') is null or nullif(btrim(v_row->>'nama'),'') is null then
          raise exception 'Account catalog requires code and name' using errcode = '22023';
        end if;
      elsif v_collection = 'penyedia' then
        if nullif(btrim(v_row->>'nama'),'') is null then raise exception 'Supplier name is required' using errcode = '22023'; end if;
      elsif v_collection = 'kode' and v_role <> 'admin' then
        raise exception 'Only an administrator can manage the reference code catalog' using errcode = '42501';
      end if;
    end if;

    -- Referential integrity: do not delete masters still referenced by any package.
    if v_operation = 'delete' then
      if v_collection = 'rupBank' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'rupBankId'=v_id
      ) then raise exception 'Bank RUP is linked to procurement packages and cannot be deleted' using errcode='23503'; end if;
      if v_collection = 'unit' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'unit' = v_id
      ) then raise exception 'Unit is still referenced by packages; deactivate it instead of deleting' using errcode = '23503'; end if;
      if v_collection = 'pejabat' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'ppk'=v_id or p.value->>'pp'=v_id or p.value->>'kabid'=v_id
      ) then raise exception 'Official is still referenced by packages; deactivate it instead of deleting' using errcode = '23503'; end if;
      if v_collection = 'opd' and exists (
        select 1 from public.satria_membership_opds mo
        where mo.organization_id=p_organization_id and mo.opd_id=v_id
      ) then raise exception 'OPD is still assigned to user accounts; reassign users before deleting the OPD' using errcode = '23503'; end if;
      if v_collection = 'opd' and (
        exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value) where p.value->>'opd'=v_id)
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'rupBank')='array' then v_payload->'rupBank' else '[]'::jsonb end) r(value) where r.value->>'opd'=v_id)
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'unit')='array' then v_payload->'unit' else '[]'::jsonb end) u(value) where u.value->>'opd'=v_id)
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'pejabat')='array' then v_payload->'pejabat' else '[]'::jsonb end) j(value) where j.value->>'opd'=v_id)
      ) then raise exception 'OPD is still referenced by business records or masters' using errcode = '23503'; end if;
      if v_collection = 'penyedia' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        cross join lateral jsonb_array_elements(case when jsonb_typeof(p.value->'penawaran')='array' then p.value->'penawaran' else '[]'::jsonb end) offer(value)
        where offer.value->>'pen' = v_id
      ) then raise exception 'Supplier is still referenced by package offers; deactivate it instead of deleting' using errcode = '23503'; end if;
      if v_collection = 'akun' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'akunId' = v_id
      ) then raise exception 'Account master is still referenced by packages; deactivate it instead of deleting' using errcode = '23503'; end if;
    end if;

    -- Do not move a unit/official to another OPD while any package still references the stable ID.
    if v_old is not null and v_operation='upsert'
       and v_collection in ('unit','pejabat') and (v_old->>'opd') is distinct from (v_row->>'opd') then
      if v_collection='unit' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'unit'=v_id
      ) then raise exception 'Unit is referenced by packages and cannot be moved to another OPD' using errcode = '23503'; end if;
      if v_collection='pejabat' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'ppk'=v_id or p.value->>'pp'=v_id or p.value->>'kabid'=v_id
      ) then raise exception 'Official is referenced by packages and cannot be moved to another OPD' using errcode = '23503'; end if;
    end if;

    -- A master referenced by a package outside an Operator's OPD/year scope cannot be moved or edited in a way that changes its OPD.
    if v_role <> 'admin' and v_old is not null and v_operation='upsert'
       and v_collection in ('unit','pejabat') and v_old is distinct from v_row then
      if v_collection='unit' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where p.value->>'unit'=v_id
          and not (p.value->>'opd'=any(v_opd_ids)
            and case when coalesce(p.value->>'tahun','') ~ '^[0-9]{4}$' then (p.value->>'tahun')::integer=any(v_years) else false end)
      ) then raise exception 'Unit referenced outside your OPD/year scope cannot be moved' using errcode = '42501'; end if;
      if v_collection='pejabat' and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
        where (p.value->>'ppk'=v_id or p.value->>'pp'=v_id or p.value->>'kabid'=v_id)
          and not (p.value->>'opd'=any(v_opd_ids)
            and case when coalesce(p.value->>'tahun','') ~ '^[0-9]{4}$' then (p.value->>'tahun')::integer=any(v_years) else false end)
      ) then raise exception 'Official referenced outside your OPD/year scope cannot be moved' using errcode = '42501'; end if;
    end if;

    if v_operation='delete' then
      select coalesce(jsonb_agg(e.value order by e.ord),'[]'::jsonb)
      into v_next_array
      from jsonb_array_elements(v_array) with ordinality e(value,ord)
      where coalesce(e.value->>'id',e.value->>'kode') <> v_id;
    else
      select exists (
        select 1 from jsonb_array_elements(v_array) e(value)
        where coalesce(e.value->>'id',e.value->>'kode')=v_id
      ) into v_found;
      select coalesce(jsonb_agg(case when coalesce(e.value->>'id',e.value->>'kode')=v_id then v_row else e.value end order by e.ord),'[]'::jsonb)
      into v_next_array
      from jsonb_array_elements(v_array) with ordinality e(value,ord);
      if not v_found then v_next_array := v_next_array || jsonb_build_array(v_row); end if;
    end if;
    v_payload := jsonb_set(v_payload, array[v_collection], v_next_array, true);

    if v_collection='opd' then
      if v_operation='delete' then
        delete from public.satria_opds where organization_id=p_organization_id and opd_id=v_id;
      else
        insert into public.satria_opds(organization_id,opd_id,name,code,active)
        values (
          p_organization_id,
          v_id,
          btrim(v_row->>'nama'),
          nullif(btrim(v_row->>'singkat'),''),
          case lower(coalesce(v_row->>'aktif','true')) when 'false' then false when '0' then false when 'nonaktif' then false else true end
        )
        on conflict (organization_id,opd_id) do update
          set name=excluded.name,code=excluded.code,active=excluded.active;
      end if;
    end if;

    if v_collection='paket' then v_changed_packages := array_append(v_changed_packages, v_id); end if;
    v_changed_entities := v_changed_entities + 1;
  end loop;

  -- Validate package references after all deltas in this batch have been applied, allowing a package and its master to be saved together.
  for v_id in select distinct unnest(v_changed_packages) loop
    v_row := null;
    select p.value into v_row
    from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array' then v_payload->'paket' else '[]'::jsonb end) p(value)
    where p.value->>'id'=v_id limit 1;
    if v_row is null then continue; end if; -- deletion
    if nullif(v_row->>'rupBankId','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'rupBank')='array' then v_payload->'rupBank' else '[]'::jsonb end) r(value)
      where r.value->>'id'=v_row->>'rupBankId'
        and r.value->>'opd'=v_row->>'opd'
        and r.value->>'tahun'=v_row->>'tahun'
        and r.value->>'rup'=v_row->>'rup'
    ) then raise exception 'Package has a missing or mismatched Bank RUP link' using errcode='23503'; end if;
    if nullif(v_row->>'unit','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'unit')='array' then v_payload->'unit' else '[]'::jsonb end) u(value)
      where u.value->>'id'=v_row->>'unit' and u.value->>'opd'=v_row->>'opd'
    ) then raise exception 'Package references a unit outside its OPD or a missing unit' using errcode='23503'; end if;
    if nullif(v_row->>'ppk','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'pejabat')='array' then v_payload->'pejabat' else '[]'::jsonb end) j(value)
      where j.value->>'id'=v_row->>'ppk' and j.value->>'opd'=v_row->>'opd'
    ) then raise exception 'Package PPK reference is missing or belongs to another OPD' using errcode='23503'; end if;
    if nullif(v_row->>'pp','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'pejabat')='array' then v_payload->'pejabat' else '[]'::jsonb end) j(value)
      where j.value->>'id'=v_row->>'pp' and j.value->>'opd'=v_row->>'opd'
    ) then raise exception 'Package Pejabat Pengadaan reference is missing or belongs to another OPD' using errcode='23503'; end if;
    if nullif(v_row->>'kabid','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'pejabat')='array' then v_payload->'pejabat' else '[]'::jsonb end) j(value)
      where j.value->>'id'=v_row->>'kabid' and j.value->>'opd'=v_row->>'opd'
    ) then raise exception 'Package Kepala Bidang reference is missing or belongs to another OPD' using errcode='23503'; end if;
    if jsonb_typeof(v_row->'penawaran')='array' and exists (
      select 1 from jsonb_array_elements(v_row->'penawaran') o(value)
      where nullif(o.value->>'pen','') is not null and not exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'penyedia')='array' then v_payload->'penyedia' else '[]'::jsonb end) s(value)
        where s.value->>'id'=o.value->>'pen'
      )
    ) then raise exception 'Package offer references an unknown supplier' using errcode='23503'; end if;
    if nullif(v_row->>'akunId','') is not null and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v_payload->'akun')='array' then v_payload->'akun' else '[]'::jsonb end) a(value)
      where a.value->>'id'=v_row->>'akunId'
    ) then raise exception 'Package references an unknown account master' using errcode='23503'; end if;
  end loop;

  if exists (
    select r.value->>'opd', r.value->>'tahun', lower(btrim(r.value->>'rup'))
    from jsonb_array_elements(case when jsonb_typeof(v_payload->'rupBank')='array' then v_payload->'rupBank' else '[]'::jsonb end) r(value)
    group by r.value->>'opd', r.value->>'tahun', lower(btrim(r.value->>'rup'))
    having count(*)>1
  ) then raise exception 'Duplicate Bank RUP code within the same OPD/year' using errcode='23505'; end if;

  if exists (
    select lower(btrim(a.value->>'kode'))
    from jsonb_array_elements(case when jsonb_typeof(v_payload->'akun')='array' then v_payload->'akun' else '[]'::jsonb end) a(value)
    where nullif(btrim(a.value->>'kode'),'') is not null
    group by lower(btrim(a.value->>'kode')) having count(*)>1
  ) then raise exception 'Account code must be unique across the organization catalog' using errcode='23505'; end if;

  v_new_version := v_state.version + 1;
  update public.satria_state
  set payload = v_payload, version = v_new_version, updated_at = now(), updated_by = v_actor
  where organization_id = p_organization_id;

  -- Keep a concise audit record without copying business data or passwords into the log.
  -- The allowed audit action is added by this migration; insert only metadata here.
  insert into public.satria_admin_audit_logs(organization_id,actor_user_id,target_user_id,action,details)
  values (p_organization_id,v_actor,v_actor,'state_delta_saved',jsonb_build_object('version',v_new_version,'change_count',v_changed_entities,'collections',(
    select coalesce(jsonb_agg(distinct c.value->>'collection'),'[]'::jsonb) from jsonb_array_elements(p_changes) c(value)
  )));

  return jsonb_build_object('version',v_new_version,'changes_applied',v_changed_entities,'updated_at',now());
end;
$$;


-- Prevent incremental read from leaking the entire snapshot to an OPD admin.
create or replace function public.satria_get_incremental_records(p_organization_id uuid,p_since bigint,p_scope jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_role text; v_state public.satria_state%rowtype; v_view jsonb; v_scope jsonb;
  v_payload jsonb; v_inventory jsonb:='{}'; v_settings jsonb:='{}'; v_changes jsonb:='[]';
  c text; a jsonb; ids jsonb; changed jsonb; v_version bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select role into v_role from public.satria_memberships where organization_id=p_organization_id and user_id=auth.uid() and active for share;
  if not found or v_role is null or v_role not in ('admin','operator','viewer') then raise exception 'Active membership required' using errcode='42501'; end if;
  select * into v_state from public.satria_state where organization_id=p_organization_id for share;
  if not found then raise exception 'Snapshot not initialized' using errcode='P0002'; end if;
  v_version:=v_state.version;
  if public.satria_is_admin(p_organization_id) then v_payload:=v_state.payload; v_scope:=null;
  else
    v_view:=public.satria_get_scoped_state(p_organization_id);
    v_payload:=v_view->'payload'; v_scope:=v_view->'scope';
    v_version:=(v_view->>'version')::bigint;
  end if;
  -- Scope changes require a fresh baseline, never a diff against previously authorized data.
  if p_since is null or p_since<0 or p_since>v_version or nullif(p_scope,'null'::jsonb) is distinct from v_scope then
    return jsonb_build_object('mode','full','version',v_version,'scope',v_scope,'payload',v_payload);
  end if;
  if p_since=v_version then return jsonb_build_object('mode','unchanged','version',v_version,'scope',v_scope); end if;
  foreach c in array array['rupBank','paket','opd','unit','pejabat','penyedia','akun','kode'] loop
    a:=coalesce(v_payload->c,'[]'::jsonb);
    -- Join to the exact authorized projection, including equality. If the index is not
    -- coherent, fall back to the authorized full snapshot rather than returning a partial diff.
    if exists(select 1 from jsonb_array_elements(a) x(r) left join public.satria_sync_records t
      on t.organization_id=p_organization_id and t.collection=c and t.record_id=coalesce(r->>'id',r->>'kode')
      where t.record is distinct from r) then
      return jsonb_build_object('mode','full','version',v_version,'scope',v_scope,'payload',v_payload);
    end if;
    select coalesce(jsonb_agg(coalesce(r->>'id',r->>'kode') order by n),'[]'::jsonb),
      coalesce(jsonb_agg(jsonb_build_object('collection',c,'op','upsert','id',t.record_id,'row',t.record) order by n)
        filter(where t.revision>p_since),'[]'::jsonb)
    into ids,changed from jsonb_array_elements(a) with ordinality x(r,n)
    join public.satria_sync_records t on t.organization_id=p_organization_id and t.collection=c and t.record_id=coalesce(r->>'id',r->>'kode');
    v_inventory:=v_inventory||jsonb_build_object(c,ids); v_changes:=v_changes||changed;
  end loop;
  foreach c in array array['pemda','meta','penomoran','tahun'] loop
    v_settings:=v_settings||jsonb_build_object(c,coalesce(v_payload->c,case when c='tahun' then '[]'::jsonb else '{}'::jsonb end));
  end loop;
  return jsonb_build_object('mode','records','version',v_version,'scope',v_scope,'inventory',v_inventory,'changes',v_changes,'settings',v_settings);
end $$;


-- Private Storage object paths also obey OPD assignments (including signatures).
CREATE OR REPLACE FUNCTION public.satria_media_allowed(p_name text, p_write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog,public,auth AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_org uuid;
  v_role text;
  v_opd text;
  v_kind text;
  v_year int;
  v_parts text[];
BEGIN
  IF v_actor IS NULL OR p_name IS NULL OR length(p_name)>512 THEN RETURN false; END IF;
  v_parts:=string_to_array(p_name,'/');
  IF array_length(v_parts,1) NOT IN (4,5,6,7) THEN RETURN false; END IF;
  IF v_parts[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  v_org:=v_parts[1]::uuid;
  SELECT m.role INTO v_role FROM public.satria_memberships m
    WHERE m.organization_id=v_org AND m.user_id=v_actor AND m.active=true;
  IF NOT FOUND OR v_role NOT IN ('admin','operator','viewer') THEN RETURN false; END IF;
  IF p_write AND v_role='viewer' THEN RETURN false; END IF;
  -- Shared government logo: only admins upload; every active member can view.
  IF array_length(v_parts,1)=4 AND v_parts[2]='shared' AND v_parts[3]='logo' THEN
    IF v_parts[4] !~* '^[0-9a-f-]{36}\.(png|jpg|webp|gif)$' THEN RETURN false; END IF;
    RETURN NOT p_write OR public.satria_is_admin(v_org);
  END IF;
  IF v_parts[2]<>'opd' THEN RETURN false; END IF;
  v_opd:=v_parts[3];
  v_kind:=v_parts[4];
  IF v_opd !~ '^[a-zA-Z0-9_-]{1,128}$' THEN RETURN false; END IF;
  IF v_kind='product' AND array_length(v_parts,1)=6 THEN
    IF v_parts[5] !~ '^[0-9]{4}$' OR v_parts[6] !~* '^[0-9a-f-]{36}\.(png|jpg|webp|gif)$' THEN RETURN false; END IF;
    v_year:=v_parts[5]::int;
    IF v_year<2000 OR v_year>2200 THEN RETURN false; END IF;
    IF public.satria_is_admin(v_org) THEN RETURN true; END IF;
    -- An operator/viewer must be assigned to BOTH the OPD and fiscal year.
    RETURN public.satria_user_can_access_scope(v_org,v_opd,v_year);
  END IF;
  IF v_kind IN ('ttd','cap','kop') AND array_length(v_parts,1)=5 THEN
    IF v_parts[5] !~* '^[0-9a-f-]{36}\.(png|jpg|webp|gif)$' THEN RETURN false; END IF;
    IF public.satria_is_admin(v_org) THEN RETURN true; END IF;
    IF p_write AND v_role<>'admin' THEN RETURN false; END IF;
    RETURN public.satria_user_can_access_opd(v_org,v_opd);
  END IF;
  RETURN false;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN false;
END;
$$;


-- Audit includes other OPDs and is only for Super Admin.
create or replace function public.satria_package_audit_list(p_organization_id uuid,p_before bigint default null,p_limit integer default 100)
returns setof public.satria_package_audit language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
  if not public.satria_is_admin(p_organization_id) then
    raise exception 'Administrator membership required' using errcode='42501';
  end if;
  return query select a.* from public.satria_package_audit a where a.organization_id=p_organization_id and (p_before is null or a.event_id<p_before) order by a.event_id desc limit least(500,greatest(1,coalesce(p_limit,100)));
end $$;


-- OPD admin cannot archive or restore global master data.
create or replace function public.satria_archive_record_preorder(
  p_organization_id uuid,p_expected_version bigint,p_collection text,p_record_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth as $$
declare
  v_actor uuid:=auth.uid();
  v_role text;
  v_state public.satria_state%rowtype;
  v_record jsonb;
  v_result jsonb;
  v_trash_id uuid;
  v_opd text;
  v_year integer;
  v_dep jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select role into v_role from public.satria_memberships
  where organization_id=p_organization_id and user_id=v_actor and active=true for share;
  if not found or v_role not in ('admin','operator') then
    raise exception 'Akun tidak memiliki izin menghapus' using errcode='42501';
  end if;
  if p_collection not in ('paket','rupBank','opd','unit','pejabat','penyedia','akun','kode')
     or p_record_id is null or length(btrim(p_record_id)) not between 1 and 200 then
    raise exception 'Jenis/ID arsip cloud tidak didukung' using errcode='22023';
  end if;
  if not public.satria_is_admin(p_organization_id) and p_collection not in ('paket','rupBank') then
    raise exception 'Master organisasi hanya dapat diarsipkan oleh Admin' using errcode='42501';
  end if;
  select * into v_state from public.satria_state where organization_id=p_organization_id for update;
  if not found then raise exception 'Data organisasi cloud belum ada' using errcode='P0002'; end if;
  if p_expected_version is null or v_state.version<>p_expected_version then
    raise exception 'Version conflict: tarik data terbaru sebelum menghapus' using errcode='40001';
  end if;
  select e.value into v_record
  from jsonb_array_elements(case when jsonb_typeof(v_state.payload->p_collection)='array'
                            then v_state.payload->p_collection else '[]'::jsonb end) e(value)
  where coalesce(e.value->>'id',e.value->>'kode')=p_record_id limit 1;
  if v_record is null then raise exception 'Data aktif tidak ditemukan' using errcode='P0002'; end if;
  v_opd:=nullif(v_record->>'opd','');
  if coalesce(v_record->>'tahun','') ~ '^[0-9]{4}$' then v_year:=(v_record->>'tahun')::integer; end if;
  if p_collection not in ('paket','rupBank') then v_year:=null; end if;
  if octet_length(v_record::text)>6000000 then
    raise exception 'Catatan terlalu besar untuk Sampah cloud (maks 6 MB)' using errcode='22023';
  end if;
  if p_collection in ('paket','rupBank') then
    if v_opd is null or v_year is null or v_year not between 2000 and 2200 then
      raise exception 'Data tidak memiliki OPD/tahun yang valid' using errcode='22023';
    end if;
    if not public.satria_user_can_access_scope(p_organization_id,v_opd,v_year) then
      raise exception 'Data di luar kewenangan OPD/tahun' using errcode='42501';
    end if;
  end if;
  -- Prevent archiving references required for restoring previously archived packages.
  if p_collection not in ('paket','rupBank') and exists (
    select 1 from public.satria_trash_entries t
    where t.organization_id=p_organization_id and t.collection='paket' and t.restored_at is null
      and (
        (p_collection='rupBank' and (t.record->>'rupBankId'=p_record_id
          or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(t.record->'rupBankIds')='array'
                                                then t.record->'rupBankIds' else '[]'::jsonb end) x(value)
                     where x.value=p_record_id)))
        or (p_collection='opd' and t.record->>'opd'=p_record_id)
        or (p_collection='unit' and t.record->>'unit'=p_record_id)
        or (p_collection='pejabat' and (t.record->>'ppk'=p_record_id or t.record->>'pp'=p_record_id or t.record->>'kabid'=p_record_id))
        or (p_collection='penyedia' and exists (
             select 1 from jsonb_array_elements(case when jsonb_typeof(t.record->'penawaran')='array' then t.record->'penawaran' else '[]'::jsonb end) o(value)
             where o.value->>'pen'=p_record_id))
        or (p_collection='akun' and t.record->>'akunId'=p_record_id)
        or (p_collection='kode' and t.record->>'sub'=p_record_id)
      )
  ) then raise exception 'Master masih dipakai oleh paket di Sampah; pulihkan paket terlebih dahulu' using errcode='23503'; end if;
  -- An archived RUP or OPD-dependent master also requires its OPD for restoration.
  if p_collection='opd' and exists (
    select 1 from public.satria_trash_entries t
    where t.organization_id=p_organization_id and t.restored_at is null
      and t.collection in ('rupBank','unit','pejabat') and t.opd_id=p_record_id
  ) then
    raise exception 'OPD masih dipakai Bank RUP/master di Sampah cloud' using errcode='23503';
  end if;
  -- Prevent archiving a Bank RUP referenced from any currently active package.
  if p_collection='rupBank' and exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'paket')='array'
      then v_state.payload->'paket' else '[]'::jsonb end) p(value)
    where p.value->>'rupBankId'=p_record_id
      or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(p.value->'rupBankIds')='array'
        then p.value->'rupBankIds' else '[]'::jsonb end) x(value) where x.value=p_record_id)
  ) then raise exception 'Bank RUP masih dipakai paket aktif' using errcode='23503'; end if;
  insert into public.satria_trash_entries(organization_id,collection,record_id,record_summary,record,opd_id,fiscal_year,deleted_by)
  values(p_organization_id,p_collection,p_record_id,left(coalesce(nullif(v_record->>'nama',''),nullif(v_record->>'rup',''),p_record_id),240),v_record,v_opd,v_year,v_actor) returning id into v_trash_id;
  -- Old, server-validated delta enforces all OPD, year, RUP and foreign-key checks.
  v_result:=public.satria_apply_state_delta_internal(
    p_organization_id,p_expected_version,
    jsonb_build_array(jsonb_build_object('collection',p_collection,'op','delete','id',p_record_id))
  );
  return jsonb_build_object('trash_id',v_trash_id,'version',v_result->'version','status','archived');
end;
$$;


-- OPD admin cannot archive or restore global master data.
create or replace function public.satria_restore_record_preorder(
  p_organization_id uuid,p_expected_version bigint,p_trash_id uuid
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth as $$
declare
  v_actor uuid:=auth.uid();
  v_role text;
  v_state public.satria_state%rowtype;
  v_entry public.satria_trash_entries%rowtype;
  v_result jsonb;
  v_link text;
  v_links jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select role into v_role from public.satria_memberships
  where organization_id=p_organization_id and user_id=v_actor and active=true for share;
  if not found or v_role not in ('admin','operator') then
    raise exception 'Akun tidak memiliki izin memulihkan' using errcode='42501';
  end if;
  select * into v_state from public.satria_state where organization_id=p_organization_id for update;
  if not found then raise exception 'Data organisasi cloud belum ada' using errcode='P0002'; end if;
  if p_expected_version is null or v_state.version<>p_expected_version then
    raise exception 'Version conflict: tarik data terbaru sebelum memulihkan' using errcode='40001';
  end if;
  select * into v_entry from public.satria_trash_entries
  where id=p_trash_id and organization_id=p_organization_id and restored_at is null for update;
  if not found then raise exception 'Item Sampah tidak ditemukan atau sudah dipulihkan' using errcode='P0002'; end if;
  if not public.satria_is_admin(p_organization_id) and v_entry.collection not in ('paket','rupBank') then
    raise exception 'Master organisasi hanya dapat dipulihkan oleh Admin' using errcode='42501';
  end if;
  if v_entry.collection in ('paket','rupBank') and
     not public.satria_user_can_access_scope(p_organization_id,v_entry.opd_id,v_entry.fiscal_year) then
    raise exception 'Pemulihan di luar kewenangan OPD/tahun' using errcode='42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(v_state.payload->v_entry.collection)='array'
      then v_state.payload->v_entry.collection else '[]'::jsonb end) r(value)
    where coalesce(r.value->>'id',r.value->>'kode')=v_entry.record_id
  ) then raise exception 'ID sudah aktif. Pemulihan tidak boleh menimpa data' using errcode='23505'; end if;
  if v_entry.collection='paket' then
    v_links:=case when jsonb_typeof(v_entry.record->'rupBankIds')='array' then v_entry.record->'rupBankIds' else '[]'::jsonb end;
    if nullif(v_entry.record->>'rupBankId','') is not null then
      v_links:=v_links||jsonb_build_array(v_entry.record->>'rupBankId');
    end if;
    for v_link in select distinct value from jsonb_array_elements_text(v_links) t(value) loop
      if not exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'rupBank')='array'
          then v_state.payload->'rupBank' else '[]'::jsonb end) r(value)
        where r.value->>'id'=v_link and r.value->>'opd'=v_entry.record->>'opd'
          and r.value->>'tahun'=v_entry.record->>'tahun'
      ) then raise exception 'Bank RUP terkait belum tersedia; pulihkan RUP dahulu' using errcode='23503'; end if;
    end loop;
  end if;
  v_result:=public.satria_apply_state_delta_internal(
    p_organization_id,p_expected_version,
    jsonb_build_array(jsonb_build_object('collection',v_entry.collection,'op','upsert',
      'id',v_entry.record_id,'row',v_entry.record))
  );
  update public.satria_trash_entries
    set restored_at=now(),restored_by=v_actor
    where id=v_entry.id;
  return jsonb_build_object('trash_id',v_entry.id,'version',v_result->'version','status','restored');
end;
$$;


-- Nested media is organization-global and restricted to Super Admin.
create or replace function public.satria_archive_nested_preorder(
 p_organization_id uuid,p_expected_version bigint,p_collection text,p_parent_id text,p_record_id text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=auth.uid();v_role text;v_state public.satria_state%rowtype;v_parent jsonb;
 v_item jsonb;v_new jsonb;v_payload jsonb;v_result jsonb;v_trash uuid;v_opd text;v_year integer;
begin
 if v_actor is null then raise exception 'Login diperlukan' using errcode='42501';end if;
 select role into v_role from public.satria_memberships where organization_id=p_organization_id
  and user_id=v_actor and active=true for share;
 if not found or v_role not in ('admin','operator') then raise exception 'Tidak berwenang mengarsipkan' using errcode='42501';end if;
 if p_collection not in ('penawaran','item','media') or length(coalesce(p_parent_id,'')) not between 1 and 200
   or length(coalesce(p_record_id,'')) not between 1 and 200 then
  raise exception 'Jenis/ID tidak didukung' using errcode='22023';end if;
 if p_collection='media' and not public.satria_is_admin(p_organization_id) then raise exception 'Media identitas hanya untuk Admin' using errcode='42501';end if;
 select * into v_state from public.satria_state where organization_id=p_organization_id for update;
 if not found then raise exception 'Data organisasi tidak ditemukan' using errcode='P0002';end if;
 if p_expected_version is null or v_state.version<>p_expected_version then
  raise exception 'Konflik versi: tarik ulang data cloud' using errcode='40001';end if;
 v_payload:=v_state.payload;
 if p_collection in ('penawaran','item') then
  select value into v_parent from jsonb_array_elements(case when jsonb_typeof(v_payload->'paket')='array'
   then v_payload->'paket' else '[]'::jsonb end) p(value) where value->>'id'=p_parent_id limit 1;
  if not found then raise exception 'Paket induk tidak ditemukan' using errcode='P0002';end if;
  if p_collection='penawaran' then
   select value into v_item from jsonb_array_elements(case when jsonb_typeof(v_parent->'penawaran')='array'
    then v_parent->'penawaran' else '[]'::jsonb end) o(value) where value->>'id'=p_record_id limit 1;
   if not found then raise exception 'Penawaran tidak ditemukan' using errcode='P0002';end if;
  else
   select value into v_item from jsonb_array_elements(case when jsonb_typeof(v_parent->'items')='array'
    then v_parent->'items' else '[]'::jsonb end) i(value) where value->>'id'=p_record_id limit 1;
   if not found then raise exception 'Rincian barang tidak ditemukan' using errcode='P0002';end if;
   -- Do not erase linked provider/negotiation evidence. Archive offers first or
   -- retain the item until the evidence is no longer referenced.
   if exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_parent->'penawaran')='array'
      then v_parent->'penawaran' else '[]'::jsonb end) o(value)
      where (o.value->'harga' ? p_record_id) or (o.value->'nego' ? p_record_id)
         or (o.value->'negoDetails' ? p_record_id) or (o.value->'catalogRefs' ? p_record_id)) then
      raise exception 'Rincian masih memiliki bukti harga/negosiasi; arsip penawaran terkait terlebih dahulu' using errcode='23503';
   end if;
  end if;
  v_opd:=v_parent->>'opd';
  if coalesce(v_parent->>'tahun','') !~ '^[0-9]{4}$' then raise exception 'Tahun paket tidak valid' using errcode='22023';end if;
  v_year:=(v_parent->>'tahun')::integer;
  if not public.satria_user_can_access_scope(p_organization_id,v_opd,v_year) then
   raise exception 'Paket di luar OPD/tahun akun' using errcode='42501';end if;
  if p_collection='penawaran' then
   v_new:=jsonb_set(v_parent,'{penawaran}',
     (select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) from jsonb_array_elements(
       case when jsonb_typeof(v_parent->'penawaran')='array' then v_parent->'penawaran' else '[]'::jsonb end)
       with ordinality o(value,ord) where value->>'id'<>p_record_id),true);
   if v_parent->>'pemenangId'=p_record_id then v_new:=jsonb_set(v_new,'{pemenangId}','null'::jsonb,true);end if;
   v_item:=jsonb_build_object('paketId',p_parent_id,'offer',v_item,
     'wasWinner',coalesce(v_parent->>'pemenangId','')=p_record_id);
  else
   v_new:=jsonb_set(v_parent,'{items}',
     (select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) from jsonb_array_elements(
       case when jsonb_typeof(v_parent->'items')='array' then v_parent->'items' else '[]'::jsonb end)
       with ordinality i(value,ord) where value->>'id'<>p_record_id),true);
   v_item:=jsonb_build_object('paketId',p_parent_id,'item',v_item);
  end if;
 else
  if p_parent_id='pemda' and p_record_id='pemda-logo' then
   v_item:=jsonb_build_object('owner','pemda','value',coalesce(v_payload->'pemda'->>'logo',''));
   if v_item->>'value'='' then raise exception 'Logo tidak tersedia' using errcode='P0002';end if;
   v_payload:=jsonb_set(v_payload,'{pemda}',(coalesce(v_payload->'pemda','{}'::jsonb)-'logo'),true);
  elsif p_parent_id=p_record_id then
   select value into v_parent from jsonb_array_elements(case when jsonb_typeof(v_payload->'opd')='array'
     then v_payload->'opd' else '[]'::jsonb end) o(value) where value->>'id'=p_parent_id limit 1;
   if not found or coalesce(v_parent->>'kop','')='' then raise exception 'Kop OPD tidak ditemukan' using errcode='P0002';end if;
   v_item:=jsonb_build_object('owner','opd','opdId',p_parent_id,'value',v_parent->>'kop');
   v_new:=v_parent-'kop';
  else raise exception 'Media hanya mendukung logo Pemda/kop OPD' using errcode='22023';end if;
 end if;
 if octet_length(v_item::text)>6000000 then raise exception 'Arsip melampaui 6 MB; backup data secara manual' using errcode='22023';end if;
 insert into public.satria_nested_trash_entries(organization_id,collection,parent_id,record_id,record_summary,record,opd_id,fiscal_year,deleted_by)
 values(p_organization_id,p_collection,p_parent_id,p_record_id,
   left(case when p_collection='penawaran' then 'Penawaran '||p_record_id when p_collection='item' then 'Rincian barang '||p_record_id else 'Media '||p_parent_id end,240),
   v_item,v_opd,v_year,v_actor) returning id into v_trash;
 if p_collection in ('penawaran','item') then
  v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
   jsonb_build_array(jsonb_build_object('collection','paket','op','upsert','id',p_parent_id,'row',v_new)));
 elsif p_parent_id='pemda' then
  v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
   jsonb_build_array(jsonb_build_object('collection','pemda','op','replace','value',v_payload->'pemda')));
 else
  v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
   jsonb_build_array(jsonb_build_object('collection','opd','op','upsert','id',p_parent_id,'row',v_new)));
 end if;
 return jsonb_build_object('status','archived','trash_id',v_trash,'version',v_result->'version');
end; $$;


-- Nested media is organization-global and restricted to Super Admin.
create or replace function public.satria_restore_nested_preorder(
 p_organization_id uuid,p_expected_version bigint,p_trash_id uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=auth.uid();v_role text;v_state public.satria_state%rowtype;v_entry public.satria_nested_trash_entries%rowtype;
 v_parent jsonb;v_new jsonb;v_result jsonb;v_value jsonb;
begin
 if v_actor is null then raise exception 'Login diperlukan' using errcode='42501';end if;
 select role into v_role from public.satria_memberships where organization_id=p_organization_id
 and user_id=v_actor and active=true for share;
 if not found or v_role not in ('admin','operator') then raise exception 'Tidak berwenang memulihkan' using errcode='42501';end if;
 select * into v_state from public.satria_state where organization_id=p_organization_id for update;
 if not found then raise exception 'Organisasi tidak ditemukan' using errcode='P0002';end if;
 if p_expected_version is null or v_state.version<>p_expected_version then raise exception 'Konflik versi' using errcode='40001';end if;
 select * into v_entry from public.satria_nested_trash_entries where id=p_trash_id and organization_id=p_organization_id
 and restored_at is null for update;
 if not found then raise exception 'Arsip tidak ditemukan / sudah dipulihkan' using errcode='P0002';end if;
 if v_entry.collection in ('penawaran','item') then
  if not public.satria_user_can_access_scope(p_organization_id,v_entry.opd_id,v_entry.fiscal_year) then
   raise exception 'Di luar kewenangan OPD/tahun' using errcode='42501';end if;
  select value into v_parent from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'paket')='array'
   then v_state.payload->'paket' else '[]'::jsonb end) p(value) where value->>'id'=v_entry.parent_id limit 1;
  if not found then raise exception 'Pulihkan paket induk dahulu' using errcode='23503';end if;
  if v_parent->>'opd' is distinct from v_entry.opd_id or (v_parent->>'tahun')::integer is distinct from v_entry.fiscal_year then
   raise exception 'OPD/tahun induk telah berubah' using errcode='23503';end if;
  if v_entry.collection='penawaran' then
   v_value:=v_entry.record->'offer';
   if jsonb_typeof(v_value) is distinct from 'object' or v_value->>'id' is distinct from v_entry.record_id then
    raise exception 'Isi arsip penawaran tidak konsisten' using errcode='23514';end if;
   if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'penyedia')='array'
     then v_state.payload->'penyedia' else '[]'::jsonb end) y(value) where value->>'id'=v_value->>'pen') then
     raise exception 'Pulihkan penyedia dahulu' using errcode='23503';end if;
   if exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_parent->'penawaran')='array'
     then v_parent->'penawaran' else '[]'::jsonb end) o(value)
     where value->>'id'=v_entry.record_id or value->>'pen'=v_value->>'pen') then
     raise exception 'Penawaran ID/penyedia sudah aktif; tidak boleh menimpa' using errcode='23505';end if;
   v_new:=jsonb_set(v_parent,'{penawaran}',coalesce(v_parent->'penawaran','[]'::jsonb)||jsonb_build_array(v_value),true);
   -- Restore the previously selected winner only when the slot is still free.
   -- A newer winner must never be silently overwritten by a restore.
   if v_entry.record->>'wasWinner'='true' then
    if nullif(v_parent->>'pemenangId','') is not null then
     raise exception 'Paket sudah menetapkan pemenang baru; batalkan penetapan dahulu sebelum pemulihan' using errcode='23505';
    end if;
    v_new:=jsonb_set(v_new,'{pemenangId}',to_jsonb(v_entry.record_id),true);
   end if;
  else
   v_value:=v_entry.record->'item';
   if jsonb_typeof(v_value) is distinct from 'object' or v_value->>'id' is distinct from v_entry.record_id then
    raise exception 'Isi arsip rincian barang tidak konsisten' using errcode='23514';end if;
   if exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_parent->'items')='array'
     then v_parent->'items' else '[]'::jsonb end) i(value) where value->>'id'=v_entry.record_id) then
     raise exception 'ID rincian sudah dipakai; pemulihan tidak boleh menimpa' using errcode='23505';end if;
   v_new:=jsonb_set(v_parent,'{items}',coalesce(v_parent->'items','[]'::jsonb)||jsonb_build_array(v_value),true);
  end if;
  v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
   jsonb_build_array(jsonb_build_object('collection','paket','op','upsert','id',v_entry.parent_id,'row',v_new)));
 else
  if not public.satria_is_admin(p_organization_id) then raise exception 'Media identitas hanya dapat dipulihkan Admin' using errcode='42501';end if;
  if jsonb_typeof(v_entry.record) is distinct from 'object' or coalesce(v_entry.record->>'value','')='' then
   raise exception 'Isi media tidak valid' using errcode='23514';end if;
  if v_entry.parent_id='pemda' and v_entry.record_id='pemda-logo' then
   if coalesce(v_state.payload->'pemda'->>'logo','')<>'' then raise exception 'Logo baru sudah terpasang' using errcode='23505';end if;
   v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
    jsonb_build_array(jsonb_build_object('collection','pemda','op','replace','value',
      jsonb_set(coalesce(v_state.payload->'pemda','{}'::jsonb),'{logo}',v_entry.record->'value',true))));
  else
   select value into v_parent from jsonb_array_elements(case when jsonb_typeof(v_state.payload->'opd')='array'
    then v_state.payload->'opd' else '[]'::jsonb end) o(value) where value->>'id'=v_entry.parent_id limit 1;
   if not found then raise exception 'Pulihkan OPD lebih dahulu' using errcode='23503';end if;
   if coalesce(v_parent->>'kop','')<>'' then raise exception 'Kop OPD baru sudah terpasang' using errcode='23505';end if;
   v_new:=jsonb_set(v_parent,'{kop}',v_entry.record->'value',true);
   v_result:=public.satria_apply_state_delta_internal(p_organization_id,p_expected_version,
    jsonb_build_array(jsonb_build_object('collection','opd','op','upsert','id',v_entry.parent_id,'row',v_new)));
  end if;
 end if;
 update public.satria_nested_trash_entries set restored_at=now(),restored_by=v_actor where id=v_entry.id;
 return jsonb_build_object('status','restored','trash_id',v_entry.id,'version',v_result->'version');
end; $$;


-- The RLS read policy allows active assigned accounts, including scoped Admin OPD,
-- but never treats an ordinary admin role as authorization to read other OPDs.
drop policy if exists satria_trash_scoped_read on public.satria_trash_entries;
create policy satria_trash_scoped_read on public.satria_trash_entries for select to authenticated using (
 public.satria_is_admin(organization_id) or
 (collection in ('paket','rupBank') and public.satria_user_can_access_scope(organization_id,opd_id,fiscal_year))
);
drop policy if exists satria_nested_trash_scoped_read on public.satria_nested_trash_entries;
-- Supersede all earlier policies on nested trash to prevent permissive policy OR bypass.
do $$ declare p record;begin
 for p in select policyname from pg_policies where schemaname='public' and tablename='satria_nested_trash_entries' loop
  execute format('drop policy %I on public.satria_nested_trash_entries',p.policyname);
 end loop;
end $$;
create policy satria_nested_trash_scoped_read on public.satria_nested_trash_entries for select to authenticated using (
 public.satria_is_admin(organization_id) or
 (collection in ('penawaran','item') and public.satria_user_can_access_scope(organization_id,opd_id,fiscal_year))
);

-- Prevent unscoped direct membership/catalog modifications by ordinary admins.
-- Existing policies delegate to satria_is_admin; it now requires platform entitlement.
-- Keep policy grants for Super Admin only via the above helper.
-- Server-only bulk assignment RPCs are gated again using actor identification.



-- Only Super Admin may change assignments.
create or replace function public.satria_admin_set_membership_opds(
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_opd_ids text[]
) returns integer
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_role text;
  v_count integer;
  v_distinct_count integer;
  v_invalid_count integer;
begin
  if p_organization_id is null or p_actor_user_id is null or p_target_user_id is null then
    raise exception 'Required identifiers are missing' using errcode = '22023';
  end if;
  if not exists (select 1 from public.satria_memberships m join public.satria_platform_admins pa on pa.user_id=m.user_id where m.organization_id=p_organization_id and m.user_id=p_actor_user_id and m.role='admin' and m.active=true) then
    raise exception 'Active organization administrator required' using errcode = '42501';
  end if;
  select role into v_role from public.satria_memberships where organization_id=p_organization_id and user_id=p_target_user_id and active=true for update;
  if not found or v_role not in ('admin','operator','viewer') then
    raise exception 'Assignments require an active workspace account' using errcode = '22023';
  end if;
  if exists(select 1 from public.satria_platform_admins pa where pa.user_id=p_target_user_id) then
    raise exception 'Super Admin does not require OPD assignments' using errcode='22023';
  end if;
  if p_opd_ids is null or cardinality(p_opd_ids)<1 or cardinality(p_opd_ids)>100 then
    raise exception 'Select between 1 and 100 OPDs' using errcode = '22023';
  end if;
  select count(distinct btrim(x)), count(*) filter(where x is null or btrim(x)='')
    into v_distinct_count,v_invalid_count from unnest(p_opd_ids) as ids(x);
  if v_invalid_count<>0 or v_distinct_count<>cardinality(p_opd_ids) then
    raise exception 'OPD identifiers are empty or duplicated' using errcode = '22023';
  end if;
  select count(*) into v_count from unnest(p_opd_ids) ids(x)
    join public.satria_opds o on o.organization_id=p_organization_id and o.opd_id=btrim(ids.x) and o.active=true;
  if v_count<>cardinality(p_opd_ids) then
    raise exception 'One or more selected OPDs do not belong to this organization or are inactive' using errcode = '22023';
  end if;
  delete from public.satria_membership_opds where organization_id=p_organization_id and user_id=p_target_user_id;
  insert into public.satria_membership_opds(organization_id,user_id,opd_id,created_by)
    select p_organization_id,p_target_user_id,btrim(x),p_actor_user_id from unnest(p_opd_ids) ids(x);
  insert into public.satria_admin_audit_logs(organization_id,actor_user_id,target_user_id,action,details)
    values(p_organization_id,p_actor_user_id,p_target_user_id,'user_opd_assignment_updated',
      jsonb_build_object('opd_ids',to_jsonb(p_opd_ids),'assignment_count',cardinality(p_opd_ids)));
  return cardinality(p_opd_ids);
end;
$$;


-- Only Super Admin may change assignments.
create or replace function public.satria_admin_set_membership_years(
  p_organization_id uuid,
  p_actor_user_id uuid,
  p_target_user_id uuid,
  p_years integer[]
) returns integer
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_role text;
  v_distinct_count integer;
  v_invalid_count integer;
begin
  if p_organization_id is null or p_actor_user_id is null or p_target_user_id is null then
    raise exception 'Required identifiers are missing' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.satria_memberships m
    where m.organization_id = p_organization_id and m.user_id = p_actor_user_id
      and m.role = 'admin' and m.active = true
      and exists(select 1 from public.satria_platform_admins pa where pa.user_id=m.user_id)
  ) then
    raise exception 'Active organization administrator required' using errcode = '42501';
  end if;
  select role into v_role from public.satria_memberships
    where organization_id = p_organization_id and user_id = p_target_user_id and active = true
    for update;
  if not found or v_role not in ('admin', 'operator', 'viewer') then
    raise exception 'Assignments require an active workspace account' using errcode = '22023';
  end if;
  if exists(select 1 from public.satria_platform_admins pa where pa.user_id=p_target_user_id) then
    raise exception 'Super Admin does not require year assignments' using errcode='22023';
  end if;
  if p_years is null or cardinality(p_years) < 1 or cardinality(p_years) > 40 then
    raise exception 'Select between 1 and 40 fiscal years' using errcode = '22023';
  end if;
  select count(distinct y), count(*) filter (where y is null or y < 2000 or y > 2200)
    into v_distinct_count, v_invalid_count
  from unnest(p_years) as years(y);
  if v_invalid_count <> 0 or v_distinct_count <> cardinality(p_years) then
    raise exception 'Fiscal years are invalid or duplicated' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_years) as chosen(y)
    where not exists (
      select 1 from public.satria_state st
      cross join lateral jsonb_array_elements_text(
        case when jsonb_typeof(st.payload->'tahun')='array' then st.payload->'tahun' else '[]'::jsonb end
      ) as years(value)
      where st.organization_id=p_organization_id
        and case when years.value ~ '^[0-9]{4}$' then years.value::integer=chosen.y else false end
    )
  ) then
    raise exception 'Every assigned fiscal year must exist in the current organization snapshot' using errcode = '22023';
  end if;

  delete from public.satria_membership_years
    where organization_id = p_organization_id and user_id = p_target_user_id;
  insert into public.satria_membership_years(organization_id, user_id, fiscal_year, created_by)
    select p_organization_id, p_target_user_id, y, p_actor_user_id
    from unnest(p_years) as years(y);

  insert into public.satria_admin_audit_logs
    (organization_id, actor_user_id, target_user_id, action, details)
  values (p_organization_id, p_actor_user_id, p_target_user_id, 'user_year_assignment_updated',
    jsonb_build_object('years', to_jsonb(p_years), 'assignment_count', cardinality(p_years)));
  return cardinality(p_years);
end;
$$;


-- Direct backup, RLS and all global settings are covered by the new satria_is_admin.
-- Revoke legacy unsafe assignment path if deployed under older signatures.
revoke all on function public.satria_admin_assign_my_membership_opds(uuid,uuid,text[]),
 public.satria_admin_assign_my_membership_years(uuid,uuid,integer[]) from public,anon;
grant execute on function public.satria_admin_assign_my_membership_opds(uuid,uuid,text[]),
 public.satria_admin_assign_my_membership_years(uuid,uuid,integer[]) to authenticated;
notify pgrst, 'reload schema';
commit;
