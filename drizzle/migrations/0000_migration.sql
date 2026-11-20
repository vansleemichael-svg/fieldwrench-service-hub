
create extension if not exists pg_trgm;

-- ===== ENUMS =====
create type public.app_role as enum ('admin','office','technician');
create type public.wo_status as enum ('unscheduled','scheduled','dispatched','en_route','in_progress','on_hold','completed','invoiced','cancelled');
create type public.wo_priority as enum ('low','normal','high','emergency');
create type public.line_type as enum ('labor','material','service_call','other');
create type public.pb_category as enum ('labor','service_call','material','motor','other');

-- ===== updated_at helper =====
create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path=public as $$
begin new.updated_at = now(); return new; end $$;

-- ===== PROFILES & ROLES =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  created_at timestamptz not null default now(),
  unique(user_id, role)
);
grant select, insert, update, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
create or replace function public.is_staff(_user_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.user_roles where user_id=_user_id and role in ('admin','office')) $$;

create policy "own profile" on public.profiles for select to authenticated using (id=auth.uid() or public.is_staff(auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated using (id=auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "insert own profile" on public.profiles for insert to authenticated with check (id=auth.uid());
create policy "read roles" on public.user_roles for select to authenticated using (user_id=auth.uid() or public.is_staff(auth.uid()));
create policy "admin manage roles" on public.user_roles for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id, full_name, email) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  if not exists (select 1 from public.user_roles where role='admin') then
    insert into public.user_roles(user_id, role) values (new.id,'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== SETTINGS =====
create table public.app_settings (
  id int primary key default 1 check (id=1),
  brand_name text not null default 'FieldWrench Pro',
  company_name text not null default 'FieldWrench Pro',
  company_phone text default '(555) 201-4400', company_email text default 'office@northwindhvac.example',
  company_address text default '1200 Industrial Pkwy, Springfield',
  tax_rate numeric(6,4) not null default 0.0725,
  tier_names text[] not null default array['Standard','After Hours','Weekend','Holiday'],
  day_start time not null default '08:00',
  updated_at timestamptz not null default now()
);
grant select, update on public.app_settings to authenticated;
grant all on public.app_settings to service_role;
alter table public.app_settings enable row level security;
create policy "read settings" on public.app_settings for select to authenticated using (true);
create policy "admin settings" on public.app_settings for update to authenticated using (public.has_role(auth.uid(),'admin'));
insert into public.app_settings(id) values (1);

-- ===== EMPLOYEES & CREWS =====
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique,
  full_name text not null, email text, phone text,
  color text not null default '#2563eb',
  skills text[] not null default '{}',
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.crews (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now());
create table public.crew_members (crew_id uuid references public.crews(id) on delete cascade, employee_id uuid references public.employees(id) on delete cascade, primary key(crew_id, employee_id));
grant select, insert, update, delete on public.employees, public.crews, public.crew_members to authenticated;
grant all on public.employees, public.crews, public.crew_members to service_role;
alter table public.employees enable row level security;
alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
create policy "read employees" on public.employees for select to authenticated using (true);
create policy "admin employees" on public.employees for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read crews" on public.crews for select to authenticated using (true);
create policy "admin crews" on public.crews for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read crew members" on public.crew_members for select to authenticated using (true);
create policy "admin crew members" on public.crew_members for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- ===== CUSTOMERS / LOCATIONS / EQUIPMENT =====
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'residential' check (kind in ('residential','commercial')),
  name text not null, company text, phone text, alt_phone text, email text,
  billing_address text, billing_city text, billing_state text, billing_zip text,
  notes text, tags text[] not null default '{}', legacy_id text,
  is_demo boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label text, address text not null, city text, state text, zip text,
  access_notes text, pets text, directions text, legacy_id text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  equipment_type text not null, manufacturer text, model text, serial text,
  install_date date, warranty_expires date, refrigerant text, capacity text,
  notes text, status text not null default 'active', data_plate_path text, legacy_id text,
  is_demo boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.locations(customer_id);
create index on public.equipment(location_id);
create index customers_name_trgm on public.customers using gin (name gin_trgm_ops);

-- ===== JOB GROUPS =====
create table public.job_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null, color text not null default '#64748b',
  default_description text, default_instructions text,
  default_checklist text[] not null default '{}',
  default_duration_min int not null default 60,
  default_priority wo_priority not null default 'normal',
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ===== PRICE BOOK =====
create table public.price_book_items (
  id uuid primary key default gen_random_uuid(),
  category pb_category not null,
  name text not null, description text, part_number text, unit text not null default 'ea',
  cost numeric(12,2) not null default 0,
  price numeric(12,2) not null default 0,
  tier_prices numeric(12,2)[],
  taxable boolean not null default true,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index pb_name_trgm on public.price_book_items using gin ((name || ' ' || coalesce(part_number,'')) gin_trgm_ops);
create index on public.price_book_items(category);

create table public.job_group_line_items (
  id uuid primary key default gen_random_uuid(),
  job_group_id uuid not null references public.job_groups(id) on delete cascade,
  price_book_item_id uuid references public.price_book_items(id) on delete set null,
  description text not null, line_type line_type not null default 'other', qty numeric(10,2) not null default 1, unit_price numeric(12,2) not null default 0
);

-- ===== WORK ORDERS =====
create sequence public.wo_number_seq start 10001;
create table public.work_orders (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  customer_id uuid not null references public.customers(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  job_group_id uuid references public.job_groups(id) on delete set null,
  status wo_status not null default 'unscheduled',
  priority wo_priority not null default 'normal',
  description text, office_notes text, tech_instructions text,
  checklist jsonb not null default '[]',
  scheduled_date date, scheduled_start timestamptz, scheduled_end timestamptz,
  duration_min int not null default 60,
  sort_order int not null default 0,
  completed_at timestamptz, completion_notes text,
  signature_path text, signed_by text, signed_at timestamptz,
  legacy_id text,
  is_demo boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.work_orders(scheduled_date);
create index on public.work_orders(location_id);
create index on public.work_orders(status);

create or replace function public.set_wo_number() returns trigger language plpgsql set search_path=public as $$
begin if new.number is null then new.number := 'WO-' || nextval('public.wo_number_seq'); end if; return new; end $$;
create trigger wo_number before insert on public.work_orders for each row execute function public.set_wo_number();

create table public.work_order_assignments (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  is_lead boolean not null default false,
  created_at timestamptz not null default now(),
  unique(work_order_id, employee_id)
);
create index on public.work_order_assignments(employee_id);

create or replace function public.current_employee_id() returns uuid language sql stable security definer set search_path=public as $$
  select id from public.employees where user_id=auth.uid() limit 1 $$;

create or replace function public.tech_can_see_wo(_wo uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(
    select 1 from public.work_order_assignments a join public.employees e on e.id=a.employee_id
    where a.work_order_id=_wo and (e.user_id=auth.uid()
      or exists(select 1 from public.crew_members cm1 join public.crew_members cm2 on cm1.crew_id=cm2.crew_id
                join public.employees me on me.id=cm2.employee_id
                where cm1.employee_id=e.id and me.user_id=auth.uid()))
  ) $$;
create or replace function public.can_see_wo(_wo uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public.is_staff(auth.uid()) or public.tech_can_see_wo(_wo) $$;
create or replace function public.can_see_location(_loc uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public.is_staff(auth.uid()) or exists(select 1 from public.work_orders w where w.location_id=_loc and public.tech_can_see_wo(w.id)) $$;
create or replace function public.can_see_customer(_c uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public.is_staff(auth.uid()) or exists(select 1 from public.work_orders w where w.customer_id=_c and public.tech_can_see_wo(w.id)) $$;

create table public.work_order_equipment (
  work_order_id uuid references public.work_orders(id) on delete cascade,
  equipment_id uuid references public.equipment(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(work_order_id, equipment_id)
);
create table public.work_order_line_items (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  price_book_item_id uuid references public.price_book_items(id) on delete set null,
  line_type line_type not null default 'other',
  tier int check (tier between 1 and 4),
  description text not null, qty numeric(10,2) not null default 1,
  unit_price numeric(12,2) not null default 0, unit_cost numeric(12,2) not null default 0,
  taxable boolean not null default true,
  added_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.work_order_line_items(work_order_id);
create table public.work_order_photos (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  equipment_id uuid references public.equipment(id) on delete set null,
  storage_path text not null, caption text,
  taken_by uuid, created_at timestamptz not null default now()
);
create index on public.work_order_photos(work_order_id);
create table public.work_order_activity (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  kind text not null default 'note', message text not null,
  actor uuid default auth.uid(), created_at timestamptz not null default now()
);
create index on public.work_order_activity(work_order_id);
create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  user_id uuid default auth.uid(),
  clock_in timestamptz not null default now(), clock_out timestamptz,
  kind text not null default 'work',
  created_at timestamptz not null default now()
);
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','sent','paid','void')),
  subtotal numeric(12,2) not null default 0, tax numeric(12,2) not null default 0, total numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  issued_at date default current_date, due_at date,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create sequence public.inv_number_seq start 5001;
create or replace function public.set_inv_number() returns trigger language plpgsql set search_path=public as $$
begin if new.number is null then new.number := 'INV-' || nextval('public.inv_number_seq'); end if; return new; end $$;
create trigger inv_number before insert on public.invoices for each row execute function public.set_inv_number();

-- updated_at triggers
create trigger t1 before update on public.customers for each row execute function public.touch_updated_at();
create trigger t2 before update on public.locations for each row execute function public.touch_updated_at();
create trigger t3 before update on public.equipment for each row execute function public.touch_updated_at();
create trigger t4 before update on public.work_orders for each row execute function public.touch_updated_at();
create trigger t5 before update on public.price_book_items for each row execute function public.touch_updated_at();
create trigger t6 before update on public.job_groups for each row execute function public.touch_updated_at();
create trigger t7 before update on public.employees for each row execute function public.touch_updated_at();
create trigger t8 before update on public.invoices for each row execute function public.touch_updated_at();
create trigger t9 before update on public.work_order_line_items for each row execute function public.touch_updated_at();

-- activity logging
create or replace function public.log_wo_changes() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    insert into public.work_order_activity(work_order_id, kind, message) values (new.id,'created','Work order created');
  else
    if new.status is distinct from old.status then
      insert into public.work_order_activity(work_order_id, kind, message) values (new.id,'status','Status changed from '||old.status||' to '||new.status);
    end if;
    if new.scheduled_start is distinct from old.scheduled_start then
      insert into public.work_order_activity(work_order_id, kind, message) values (new.id,'schedule','Rescheduled to '||coalesce(to_char(new.scheduled_start at time zone 'UTC','Mon DD HH24:MI'),'unscheduled'));
    end if;
  end if;
  return new;
end $$;
create trigger wo_log after insert or update on public.work_orders for each row execute function public.log_wo_changes();

create or replace function public.log_assignment() returns trigger language plpgsql security definer set search_path=public as $$
declare n text;
begin
  if tg_op='DELETE' then
    select full_name into n from public.employees where id=old.employee_id;
    insert into public.work_order_activity(work_order_id,kind,message) values (old.work_order_id,'assignment','Unassigned '||coalesce(n,'technician'));
    return old;
  end if;
  select full_name into n from public.employees where id=new.employee_id;
  if tg_op='INSERT' then
    insert into public.work_order_activity(work_order_id,kind,message) values (new.work_order_id,'assignment','Assigned '||coalesce(n,'technician')||case when new.is_lead then ' (lead)' else '' end);
  end if;
  return new;
end $$;
create trigger wo_assign_log after insert or delete on public.work_order_assignments for each row execute function public.log_assignment();

-- ===== GRANTS & RLS (operational tables) =====
grant select, insert, update, delete on public.customers, public.locations, public.equipment, public.job_groups, public.job_group_line_items, public.price_book_items,
  public.work_orders, public.work_order_assignments, public.work_order_equipment, public.work_order_line_items, public.work_order_photos,
  public.work_order_activity, public.time_entries, public.invoices to authenticated;
grant all on public.customers, public.locations, public.equipment, public.job_groups, public.job_group_line_items, public.price_book_items,
  public.work_orders, public.work_order_assignments, public.work_order_equipment, public.work_order_line_items, public.work_order_photos,
  public.work_order_activity, public.time_entries, public.invoices to service_role;
grant usage on sequence public.wo_number_seq, public.inv_number_seq to authenticated, service_role;

alter table public.customers enable row level security;
alter table public.locations enable row level security;
alter table public.equipment enable row level security;
alter table public.job_groups enable row level security;
alter table public.job_group_line_items enable row level security;
alter table public.price_book_items enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_assignments enable row level security;
alter table public.work_order_equipment enable row level security;
alter table public.work_order_line_items enable row level security;
alter table public.work_order_photos enable row level security;
alter table public.work_order_activity enable row level security;
alter table public.time_entries enable row level security;
alter table public.invoices enable row level security;

create policy "staff customers" on public.customers for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read customers" on public.customers for select to authenticated using (public.can_see_customer(id));
create policy "staff locations" on public.locations for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read locations" on public.locations for select to authenticated using (public.can_see_location(id));
create policy "staff equipment" on public.equipment for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read equipment" on public.equipment for select to authenticated using (public.can_see_location(location_id));
create policy "tech add equipment" on public.equipment for insert to authenticated with check (public.can_see_location(location_id));
create policy "tech update equipment" on public.equipment for update to authenticated using (public.can_see_location(location_id));

create policy "read job groups" on public.job_groups for select to authenticated using (true);
create policy "admin job groups" on public.job_groups for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read jg lines" on public.job_group_line_items for select to authenticated using (true);
create policy "admin jg lines" on public.job_group_line_items for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read price book" on public.price_book_items for select to authenticated using (true);
create policy "admin price book" on public.price_book_items for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create policy "staff wo" on public.work_orders for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read wo" on public.work_orders for select to authenticated using (public.tech_can_see_wo(id));
create policy "tech update wo" on public.work_orders for update to authenticated using (public.tech_can_see_wo(id)) with check (public.tech_can_see_wo(id));

create policy "staff assign" on public.work_order_assignments for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read assign" on public.work_order_assignments for select to authenticated using (public.tech_can_see_wo(work_order_id));

create policy "wo eq" on public.work_order_equipment for all to authenticated using (public.can_see_wo(work_order_id)) with check (public.can_see_wo(work_order_id));
create policy "wo lines" on public.work_order_line_items for all to authenticated using (public.can_see_wo(work_order_id)) with check (public.can_see_wo(work_order_id));
create policy "wo photos" on public.work_order_photos for all to authenticated using (public.can_see_wo(work_order_id)) with check (public.can_see_wo(work_order_id));
create policy "wo activity read" on public.work_order_activity for select to authenticated using (public.can_see_wo(work_order_id));
create policy "wo activity add" on public.work_order_activity for insert to authenticated with check (public.can_see_wo(work_order_id));
create policy "time entries" on public.time_entries for all to authenticated using (public.can_see_wo(work_order_id)) with check (public.can_see_wo(work_order_id));
create policy "staff invoices" on public.invoices for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "tech read invoices" on public.invoices for select to authenticated using (public.tech_can_see_wo(work_order_id));

-- ===== SERVICE HISTORY (derived) =====
create or replace function public.service_history(_location uuid default null, _equipment uuid default null)
returns table(work_order_id uuid, number text, status wo_status, scheduled_date date, completed_at timestamptz, job_group text, description text, completion_notes text, techs text, parts text, photo_count int)
language sql stable security definer set search_path=public as $$
  select w.id, w.number, w.status, w.scheduled_date, w.completed_at, g.name, w.description, w.completion_notes,
    (select string_agg(e.full_name, ', ') from work_order_assignments a join employees e on e.id=a.employee_id where a.work_order_id=w.id),
    (select string_agg(li.qty::text||' × '||li.description, '; ') from work_order_line_items li where li.work_order_id=w.id and li.line_type in ('material')),
    (select count(*)::int from work_order_photos p where p.work_order_id=w.id and (_equipment is null or p.equipment_id=_equipment or p.equipment_id is null))
  from work_orders w left join job_groups g on g.id=w.job_group_id
  where ((_location is not null and w.location_id=_location)
      or (_equipment is not null and exists(select 1 from work_order_equipment we where we.work_order_id=w.id and we.equipment_id=_equipment)))
    and public.can_see_location(w.location_id)
  order by coalesce(w.completed_at, w.scheduled_start, w.created_at) desc
$$;
grant execute on function public.service_history(uuid,uuid) to authenticated;

-- ===== Dispatch reorder (atomic) =====
create or replace function public.dispatch_apply(_items jsonb) returns void
language plpgsql security invoker set search_path=public as $$
declare it jsonb;
begin
  if not public.is_staff(auth.uid()) then raise exception 'forbidden'; end if;
  for it in select * from jsonb_array_elements(_items) loop
    update work_orders set
      scheduled_date = nullif(it->>'scheduled_date','')::date,
      scheduled_start = nullif(it->>'scheduled_start','')::timestamptz,
      scheduled_end = nullif(it->>'scheduled_end','')::timestamptz,
      sort_order = coalesce((it->>'sort_order')::int,0),
      status = case when it->>'scheduled_start' is null or it->>'scheduled_start'='' then 'unscheduled'::wo_status
                    when status='unscheduled' then 'scheduled'::wo_status else status end
    where id=(it->>'id')::uuid;
    if it ? 'lead_employee_id' then
      if it->>'lead_employee_id' is null then
        delete from work_order_assignments where work_order_id=(it->>'id')::uuid and is_lead;
      else
        delete from work_order_assignments where work_order_id=(it->>'id')::uuid and (is_lead or employee_id=(it->>'lead_employee_id')::uuid);
        insert into work_order_assignments(work_order_id, employee_id, is_lead) values ((it->>'id')::uuid,(it->>'lead_employee_id')::uuid,true);
      end if;
    end if;
  end loop;
end $$;
grant execute on function public.dispatch_apply(jsonb) to authenticated;

-- ===== Clear demo data =====
create or replace function public.clear_demo_data() returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  delete from work_orders where is_demo;
  delete from customers where is_demo;
  delete from employees where is_demo;
  delete from job_groups where is_demo;
  delete from price_book_items where is_demo;
end $$;
grant execute on function public.clear_demo_data() to authenticated;

-- realtime
alter publication supabase_realtime add table public.work_orders;
alter publication supabase_realtime add table public.work_order_assignments;
