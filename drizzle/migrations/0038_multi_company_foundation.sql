
-- ===== Companies & platform tables =====
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'active' check (status in ('active','suspended')),
  is_demo boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.companies to authenticated;
grant all on public.companies to service_role;
alter table public.companies enable row level security;

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
grant all on public.platform_admins to service_role;
alter table public.platform_admins enable row level security;

create table public.platform_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  company_id uuid not null references public.companies(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index on public.platform_sessions(user_id) where ended_at is null;
grant all on public.platform_sessions to service_role;
alter table public.platform_sessions enable row level security;

create table public.platform_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid,
  company_id uuid references public.companies(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
grant all on public.platform_audit_log to service_role;
alter table public.platform_audit_log enable row level security;

insert into public.companies(id, name, is_demo) values ('00000000-0000-0000-0000-0000000dec00', 'FieldWrench Demo (TEST)', true);

-- ===== company_id on every tenant table (existing rows -> demo company) =====
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname='public'
    and tablename not in ('companies','platform_admins','platform_sessions','platform_audit_log','user_preferences','user_technician_colors')
  loop
    execute format('alter table public.%I add column company_id uuid %s default %L references public.companies(id) on delete cascade',
      t, case when t in ('profiles','audit_log','job_drive_times','notification_changes','role_permissions') then '' else 'not null' end,
      '00000000-0000-0000-0000-0000000dec00');
    execute format('create index on public.%I(company_id)', t);
  end loop;
end $$;

-- singletons become per company
alter table public.app_settings drop constraint app_settings_id_check;
create sequence public.app_settings_id_seq start 2 owned by public.app_settings.id;
alter table public.app_settings alter column id set default nextval('public.app_settings_id_seq');
alter table public.app_settings add constraint app_settings_company_key unique (company_id);
alter table public.finance_settings drop constraint finance_settings_id_check;
create sequence public.finance_settings_id_seq start 2 owned by public.finance_settings.id;
alter table public.finance_settings alter column id set default nextval('public.finance_settings_id_seq');
alter table public.finance_settings add constraint finance_settings_company_key unique (company_id);
grant usage on sequence public.app_settings_id_seq, public.finance_settings_id_seq to authenticated, service_role;

-- per-company presets and custom fields
alter table public.role_permissions drop constraint role_permissions_pkey;
alter table public.role_permissions add constraint role_permissions_company_key unique nulls not distinct (company_id, group_key, permission);
insert into public.role_permissions(company_id, group_key, permission, allowed)
  select null, group_key, permission, allowed from public.role_permissions where company_id = '00000000-0000-0000-0000-0000000dec00';
alter table public.udf_definitions drop constraint udf_definitions_entity_key_key;
alter table public.udf_definitions add constraint udf_definitions_company_entity_key unique (company_id, entity, key);

-- ===== Company resolution =====
create or replace function public.is_platform_admin(_user_id uuid default auth.uid()) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.platform_admins where user_id=_user_id) $$;

create or replace function public.acting_company(_user_id uuid) returns uuid
language sql stable security definer set search_path=public as $$
  select s.company_id from public.platform_sessions s
  where s.user_id=_user_id and s.ended_at is null
    and exists(select 1 from public.platform_admins p where p.user_id=_user_id)
  order by s.started_at desc limit 1 $$;

create or replace function public.user_company(_user_id uuid) returns uuid
language sql stable security definer set search_path=public as $$
  select coalesce(public.acting_company(_user_id),
    (select company_id from public.user_roles where user_id=_user_id limit 1),
    (select company_id from public.profiles where id=_user_id)) $$;

create or replace function public.current_company_id() returns uuid
language sql stable security definer set search_path=public as $$
  select c.id from public.companies c
  where c.id = public.user_company(auth.uid())
    and (c.status='active' or public.acting_company(auth.uid()) is not null) $$;

-- set the live defaults now that the resolver exists
do $$
declare t text;
begin
  for t in select table_name from information_schema.columns where table_schema='public' and column_name='company_id'
    and table_name not in ('platform_sessions','platform_audit_log')
  loop
    execute format('alter table public.%I alter column company_id set default public.current_company_id()', t);
  end loop;
end $$;

-- ===== Role helpers: an entered webmaster acts as Owner of that company =====
create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean
language sql stable security definer set search_path=public as $$
  select (_role in ('owner','admin') and public.acting_company(_user_id) is not null)
    or exists(select 1 from public.user_roles where user_id=_user_id
      and (role=_role or (_role='admin' and role='owner'))) $$;

create or replace function public.is_staff(_user_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select public.acting_company(_user_id) is not null
    or exists(select 1 from public.user_roles where user_id=_user_id and role in ('owner','admin','office')) $$;

create or replace function public.user_group(_user_id uuid) returns text
language sql stable security definer set search_path=public as $$
  select case when public.acting_company(_user_id) is not null then 'owner' else (
    select case
      when bool_or(role='owner') then 'owner'
      when bool_or(role='admin') then 'admin'
      when bool_or(role='office' and preset='supervisor') then 'supervisor'
      when bool_or(role='office') then 'office'
      when bool_or(role='technician') then 'technician'
    end from public.user_roles where user_id=_user_id) end $$;

create or replace function public.has_permission(_user_id uuid, _permission text) returns boolean
language sql stable security definer set search_path=public as $$
  select case
    when _user_id is null then false
    when public.user_group(_user_id) = 'owner' then true
    else coalesce(
      (select allowed from public.user_permission_overrides where user_id=_user_id and permission=_permission),
      (select allowed from public.role_permissions where group_key=public.user_group(_user_id) and permission=_permission
         and company_id = public.user_company(_user_id)),
      false)
  end $$;

create or replace function public.can_manage_user(_target uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select public.has_permission(auth.uid(), 'manage_users')
    and (public.user_company(_target) is null or public.user_company(_target) = public.current_company_id())
    and (public.user_group(_target) not in ('owner','admin') or public.user_group(_target) is null
         or public.user_group(auth.uid()) = 'owner') $$;

create or replace function public.login_context() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  uid uuid := auth.uid();
  g text;
  cid uuid;
  perms jsonb;
begin
  if uid is null then raise exception 'Unauthorized' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'Two-step verification required' using errcode = '42501'; end if;
  g := public.user_group(uid);
  cid := public.current_company_id();
  if cid is null then g := null; end if;
  select coalesce(jsonb_object_agg(permission, allowed), '{}'::jsonb) into perms
  from (
    select permission, allowed from public.role_permissions where group_key = g and company_id = cid
      and permission not in (select permission from public.user_permission_overrides where user_id = uid)
    union all
    select permission, allowed from public.user_permission_overrides where user_id = uid
  ) effective;
  return jsonb_build_object(
    'user_id', uid,
    'group', g,
    'roles', coalesce((select jsonb_agg(role) from public.user_roles where user_id = uid and cid is not null), '[]'::jsonb),
    'name', (select full_name from public.profiles where id = uid),
    'employee_id', (select id from public.employees where user_id = uid and company_id = cid limit 1),
    'initials', (select initials from public.employees where user_id = uid and company_id = cid limit 1),
    'permissions', perms,
    'company_id', cid,
    'company_name', (select name from public.companies where id = cid),
    'acting', public.acting_company(uid) is not null,
    'platform_admin', public.is_platform_admin(uid),
    'company_suspended', exists(select 1 from public.companies c where c.id = public.user_company(uid) and c.status = 'suspended')
  );
end $$;

-- ===== Object access checks gain a company check =====
create or replace function public.can_see_wo(_wo uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.work_orders w where w.id=_wo and w.company_id=public.current_company_id())
    and (public.is_staff(auth.uid()) or public.tech_can_see_wo(_wo)) $$;

create or replace function public.can_see_location(_loc uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.locations l where l.id=_loc and l.company_id=public.current_company_id())
    and (public.is_staff(auth.uid()) or exists(select 1 from public.work_orders w where w.location_id=_loc and public.tech_can_see_wo(w.id))) $$;

create or replace function public.can_see_customer(_c uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.customers c where c.id=_c and c.company_id=public.current_company_id())
    and (public.is_staff(auth.uid()) or exists(select 1 from public.work_orders w where w.customer_id=_c and public.tech_can_see_wo(w.id))) $$;

create or replace function public.can_access_media(_name text) returns boolean
language plpgsql stable security definer set search_path=public as $$
declare parts text[] := string_to_array(_name,'/');
begin
  if parts[1]='wo' then return public.can_see_wo(parts[2]::uuid); end if;
  if parts[1]='equipment' then return exists(select 1 from equipment e where e.id=parts[2]::uuid and public.can_see_location(e.location_id)); end if;
  return false;
exception when others then return false;
end $$;

create or replace function public.clear_demo_data() returns void
language plpgsql security definer set search_path=public as $$
declare cid uuid := public.current_company_id();
begin
  if cid is null or not public.has_permission(auth.uid(),'delete_records') then raise exception 'forbidden'; end if;
  perform public.write_audit('clear_demo_data', null, null, '{}'::jsonb);
  delete from work_orders where is_demo and company_id=cid;
  delete from customers where is_demo and company_id=cid;
  delete from inventory_locations where is_demo and company_id=cid;
  delete from employees where is_demo and company_id=cid;
  delete from job_groups where is_demo and company_id=cid;
  delete from price_book_items where is_demo and company_id=cid;
  delete from price_levels where is_demo and company_id=cid;
end $$;

create or replace function public.delete_work_order(_wo uuid) returns void
language plpgsql security definer set search_path=public as $$
declare n text;
begin
  if not public.has_permission(auth.uid(),'delete_records') or not public.mfa_ok() then
    raise exception 'forbidden';
  end if;
  select number into n from public.work_orders where id=_wo and company_id=public.current_company_id();
  if n is null then raise exception 'Work order not found'; end if;
  delete from public.work_orders where id=_wo;
  perform public.write_audit('delete_work_order','work_orders',_wo::text, jsonb_build_object('number', n));
end $$;

create or replace function public.process_document(_wo uuid, _type text) returns void
language plpgsql security definer set search_path=public as $$
declare sub numeric; tx numeric; rate numeric; c uuid; cid uuid := public.current_company_id();
begin
  if not public.can_see_wo(_wo) then raise exception 'forbidden'; end if;
  if _type not in ('work_order','invoice','proposal') then raise exception 'invalid type'; end if;
  update work_orders set doc_type=_type where id=_wo returning customer_id into c;
  if _type='invoice' and not exists(select 1 from invoices where work_order_id=_wo) then
    select tax_rate into rate from app_settings where company_id=cid;
    select coalesce(sum(qty*unit_price),0), coalesce(sum(case when taxable then qty*unit_price else 0 end),0) into sub, tx from work_order_line_items where work_order_id=_wo;
    tx := round(tx*coalesce(rate,0),2);
    insert into invoices(work_order_id, customer_id, status, subtotal, tax, total, issued_at, due_at, created_by)
    values (_wo, c, 'draft', sub, tx, sub+tx, current_date, current_date+30, auth.uid());
    update work_orders set status='invoiced', status_code_id=coalesce((select id from status_codes where maps_to='invoiced' and company_id=cid order by sort limit 1), status_code_id) where id=_wo;
  end if;
  insert into work_order_activity(work_order_id, kind, message, actor) values (_wo,'status','Processed as '||replace(_type,'_',' '), auth.uid());
end $$;

-- ===== Owners, sign-up =====
create or replace function public.ensure_owner_exists() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if exists (select 1 from public.user_roles group by company_id having not bool_or(role='owner')) then
    raise exception 'There must always be at least one Owner';
  end if;
  return null;
end $$;

create or replace function public.signup_open() returns boolean
language sql stable security definer set search_path=public as $$
  select not exists (select 1 from public.platform_admins) $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path=public as $$
declare cid uuid := nullif(new.raw_app_meta_data->>'company_id','')::uuid;
begin
  insert into public.profiles(id, full_name, email, company_id)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email, cid)
  on conflict (id) do nothing;
  -- The very first account is the webmaster (platform administrator), not a company member.
  if not exists (select 1 from public.platform_admins) then
    insert into public.platform_admins(user_id) values (new.id);
  end if;
  return new;
end $$;

-- ===== Platform (webmaster) functions =====
create or replace function public.platform_companies()
returns table(id uuid, name text, status text, is_demo boolean, created_at timestamptz, user_count int, wo_count int, last_activity timestamptz)
language plpgsql stable security definer set search_path=public as $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id, c.name, c.status, c.is_demo, c.created_at,
    (select count(distinct r.user_id)::int from user_roles r where r.company_id=c.id),
    (select count(*)::int from work_orders w where w.company_id=c.id),
    (select max(a.created_at) from work_order_activity a where a.company_id=c.id)
  from companies c order by c.created_at;
end $$;

create or replace function public.platform_enter(_company uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  if not exists(select 1 from companies where id=_company) then raise exception 'Company not found'; end if;
  update platform_sessions set ended_at=now() where user_id=auth.uid() and ended_at is null;
  insert into platform_sessions(user_id, company_id) values (auth.uid(), _company);
  insert into platform_audit_log(actor, company_id, action) values (auth.uid(), _company, 'enter_workspace');
end $$;

create or replace function public.platform_exit() returns void
language plpgsql security definer set search_path=public as $$
declare cid uuid;
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  cid := public.acting_company(auth.uid());
  update platform_sessions set ended_at=now() where user_id=auth.uid() and ended_at is null;
  if cid is not null then
    insert into platform_audit_log(actor, company_id, action) values (auth.uid(), cid, 'exit_workspace');
  end if;
end $$;

create or replace function public.platform_create_company(_name text) returns uuid
language plpgsql security definer set search_path=public as $$
declare nid uuid; tpl uuid := '00000000-0000-0000-0000-0000000dec00';
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(trim(_name),'') = '' then raise exception 'Company name is required'; end if;
  insert into companies(name, created_by) values (trim(_name), auth.uid()) returning id into nid;
  insert into app_settings(company_id, company_name, company_phone, company_email, company_address)
    values (nid, trim(_name), null, null, null);
  insert into finance_settings(company_id) values (nid);
  insert into role_permissions(company_id, group_key, permission, allowed)
    select nid, group_key, permission, allowed from role_permissions where company_id is null;
  insert into status_codes(company_id, code, label, color, maps_to, sort) select nid, code, label, color, maps_to, sort from status_codes where company_id=tpl;
  insert into labor_types(company_id, name, sort) select nid, name, sort from labor_types where company_id=tpl;
  insert into assistant_roles(company_id, name, sort) select nid, name, sort from assistant_roles where company_id=tpl;
  insert into summaries(company_id, name, sort) select nid, name, sort from summaries where company_id=tpl;
  insert into payment_references(company_id, name, sort) select nid, name, sort from payment_references where company_id=tpl;
  insert into price_levels(company_id, name, sort, is_default) select nid, name, sort, is_default from price_levels where company_id=tpl and not is_demo;
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), nid, 'create_company', jsonb_build_object('name', trim(_name)));
  return nid;
end $$;

create or replace function public.platform_set_status(_company uuid, _status text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  if _status not in ('active','suspended') then raise exception 'invalid status'; end if;
  update companies set status=_status, updated_at=now() where id=_company;
  insert into platform_audit_log(actor, company_id, action) values (auth.uid(), _company, case when _status='active' then 'reactivate_company' else 'suspend_company' end);
end $$;

create or replace function public.platform_activity(_limit int default 200)
returns table(created_at timestamptz, company_id uuid, company_name text, actor uuid, actor_name text, source text, action text, entity text, details jsonb)
language plpgsql stable security definer set search_path=public as $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select * from (
    select p.created_at, p.company_id, c.name, p.actor, pr.full_name, 'platform'::text, p.action, null::text, p.details
      from platform_audit_log p left join companies c on c.id=p.company_id left join profiles pr on pr.id=p.actor
    union all
    select a.created_at, a.company_id, c.name, a.actor, pr.full_name, 'company'::text, a.action, a.entity, a.details
      from audit_log a left join companies c on c.id=a.company_id left join profiles pr on pr.id=a.actor
  ) x order by 1 desc limit least(greatest(_limit,1),1000);
end $$;

-- ===== Access rules =====
create policy "own company" on public.companies for select to authenticated using (id = (select public.current_company_id()));
create policy "companies require 2fa when enrolled" on public.companies as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok());

do $$
declare t text; extra text;
begin
  for t in select table_name from information_schema.columns where table_schema='public' and column_name='company_id'
    and table_name not in ('platform_sessions','platform_audit_log')
  loop
    extra := case t when 'profiles' then ' or id = auth.uid()' when 'user_roles' then ' or user_id = auth.uid()' else '' end;
    execute format('create policy "company scope" on public.%I as restrictive for all to authenticated using (company_id = (select public.current_company_id())%s) with check (company_id = (select public.current_company_id())%s)', t, extra, extra);
  end loop;
end $$;

-- ===== Function grants =====
revoke execute on function public.is_platform_admin(uuid), public.acting_company(uuid), public.user_company(uuid), public.current_company_id(),
  public.platform_companies(), public.platform_enter(uuid), public.platform_exit(), public.platform_create_company(text),
  public.platform_set_status(uuid, text), public.platform_activity(int) from public, anon;
grant execute on function public.is_platform_admin(uuid), public.acting_company(uuid), public.user_company(uuid), public.current_company_id(),
  public.platform_companies(), public.platform_enter(uuid), public.platform_exit(), public.platform_create_company(text),
  public.platform_set_status(uuid, text), public.platform_activity(int) to authenticated, service_role;
