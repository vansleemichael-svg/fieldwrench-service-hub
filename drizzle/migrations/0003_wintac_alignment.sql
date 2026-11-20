
-- ===== Lookup tables =====
create table public.price_levels (id uuid primary key default gen_random_uuid(), name text not null, sort int not null default 0, is_default boolean not null default false, is_demo boolean not null default false, created_at timestamptz not null default now());
create table public.status_codes (id uuid primary key default gen_random_uuid(), code text not null, label text not null, color text not null default '#64748b', maps_to wo_status not null default 'scheduled', sort int not null default 0, created_at timestamptz not null default now());
create table public.summaries (id uuid primary key default gen_random_uuid(), name text not null, sort int not null default 0, created_at timestamptz not null default now());
create table public.project_managers (id uuid primary key default gen_random_uuid(), name text not null, email text, phone text, sort int not null default 0, created_at timestamptz not null default now());
create table public.payment_references (id uuid primary key default gen_random_uuid(), name text not null, sort int not null default 0, created_at timestamptz not null default now());
create table public.tax_codes (id uuid primary key default gen_random_uuid(), code text not null, name text not null, tax1_rate numeric(6,4) not null default 0, tax2_rate numeric(6,4) not null default 0, tax3_rate numeric(6,4) not null default 0, created_at timestamptz not null default now());
create table public.assistant_roles (id uuid primary key default gen_random_uuid(), name text not null, sort int not null default 0, created_at timestamptz not null default now());
create table public.labor_types (id uuid primary key default gen_random_uuid(), name text not null, sort int not null default 0, created_at timestamptz not null default now());
create table public.udf_definitions (id uuid primary key default gen_random_uuid(), entity text not null check (entity in ('work_order','customer')), key text not null, label text not null, field_type text not null default 'checkbox' check (field_type in ('checkbox','text','select')), options text[] not null default '{}', sort int not null default 0, active boolean not null default true, created_at timestamptz not null default now(), unique(entity, key));
create table public.inventory_locations (id uuid primary key default gen_random_uuid(), name text not null, kind text not null default 'warehouse' check (kind in ('warehouse','truck')), employee_id uuid references public.employees(id) on delete set null, is_demo boolean not null default false, created_at timestamptz not null default now());

create table public.price_level_prices (item_id uuid references public.price_book_items(id) on delete cascade, level_id uuid references public.price_levels(id) on delete cascade, price numeric(12,2) not null, primary key(item_id, level_id));
create table public.inventory_stock (item_id uuid references public.price_book_items(id) on delete cascade, location_id uuid references public.inventory_locations(id) on delete cascade, qty numeric(12,2) not null default 0, primary key(item_id, location_id));

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  reference_id uuid references public.payment_references(id) on delete set null,
  ref_number text, amount numeric(12,2) not null,
  applied_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table public.time_clock_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  employee_id uuid references public.employees(id) on delete set null,
  kind text not null default 'work' check (kind in ('work','break')),
  started_at timestamptz not null default now(), ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.time_clock_entries(user_id, started_at);

-- ===== Columns on existing tables =====
alter table public.employees add column employee_code text unique, add column initials text;
create sequence public.customer_number_seq start 1001;
alter table public.customers
  add column customer_number int not null default nextval('public.customer_number_seq'),
  add column first_name text, add column address2 text, add column county text, add column salutation text,
  add column account_manager text, add column tax_code_id uuid references public.tax_codes(id) on delete set null,
  add column ref_code text, add column home_phone text, add column cell_phone text, add column office_phone text, add column fax text,
  add column email2 text, add column misc1 text, add column misc2 text, add column misc3 text,
  add column custom jsonb not null default '{}',
  add column price_level_id uuid references public.price_levels(id) on delete set null;
create sequence public.job_number_seq start 47001;
alter table public.work_orders
  add column job_number int not null default nextval('public.job_number_seq'),
  add column doc_type text not null default 'work_order' check (doc_type in ('work_order','invoice','proposal')),
  add column status_code_id uuid references public.status_codes(id) on delete set null,
  add column summary_id uuid references public.summaries(id) on delete set null,
  add column po_number text,
  add column project_manager_id uuid references public.project_managers(id) on delete set null,
  add column price_level_id uuid references public.price_levels(id) on delete set null,
  add column custom jsonb not null default '{}',
  add column actual_start timestamptz, add column actual_end timestamptz;
alter table public.work_order_assignments add column slot int, add column role_id uuid references public.assistant_roles(id) on delete set null, add column labor_type_id uuid references public.labor_types(id) on delete set null;
alter table public.work_order_line_items
  add column model_number text, add column serial_number text,
  add column equipment_id uuid references public.equipment(id) on delete set null,
  add column item_type text, add column notes text,
  add column tax1 boolean not null default false, add column tax2 boolean not null default false, add column tax3 boolean not null default false,
  add column do_not_print boolean not null default false,
  add column inventory_location_id uuid references public.inventory_locations(id) on delete set null;
alter table public.price_book_items add column on_hand numeric(12,2) not null default 0;
alter table public.job_groups add column is_task_group boolean not null default true;

-- ===== Grants + RLS =====
grant select, insert, update, delete on public.price_levels, public.status_codes, public.summaries, public.project_managers, public.payment_references, public.tax_codes, public.assistant_roles, public.labor_types, public.udf_definitions, public.inventory_locations, public.price_level_prices, public.inventory_stock, public.payments, public.time_clock_entries to authenticated;
grant all on public.price_levels, public.status_codes, public.summaries, public.project_managers, public.payment_references, public.tax_codes, public.assistant_roles, public.labor_types, public.udf_definitions, public.inventory_locations, public.price_level_prices, public.inventory_stock, public.payments, public.time_clock_entries to service_role;
grant usage on sequence public.customer_number_seq, public.job_number_seq to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['price_levels','status_codes','summaries','project_managers','payment_references','tax_codes','assistant_roles','labor_types','udf_definitions','inventory_locations','price_level_prices','inventory_stock'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read %1$s" on public.%1$I for select to authenticated using (true)', t);
    execute format('create policy "admin %1$s" on public.%1$I for all to authenticated using (public.has_role(auth.uid(),''admin'')) with check (public.has_role(auth.uid(),''admin''))', t);
  end loop;
end $$;
alter table public.payments enable row level security;
create policy "payments" on public.payments for all to authenticated using (public.can_see_wo(work_order_id)) with check (public.can_see_wo(work_order_id));
alter table public.time_clock_entries enable row level security;
create policy "own clock" on public.time_clock_entries for all to authenticated using (user_id = auth.uid() or public.is_staff(auth.uid())) with check (user_id = auth.uid() or public.is_staff(auth.uid()));

-- ===== Inventory: decrement stock when a part is added to a job =====
create or replace function public.apply_line_inventory() returns trigger language plpgsql security definer set search_path=public as $$
declare loc uuid; delta numeric; cat pb_category;
begin
  if tg_op='DELETE' then
    if old.price_book_item_id is not null and old.line_type='material' then
      update price_book_items set on_hand = on_hand + old.qty where id=old.price_book_item_id;
      if old.inventory_location_id is not null then
        update inventory_stock set qty = qty + old.qty where item_id=old.price_book_item_id and location_id=old.inventory_location_id;
      end if;
    end if;
    return old;
  end if;
  if new.price_book_item_id is null or new.line_type <> 'material' then return new; end if;
  if tg_op='INSERT' then
    if new.inventory_location_id is null then
      select id into loc from inventory_locations where kind='truck' and employee_id=public.current_employee_id() limit 1;
      if loc is null then select id into loc from inventory_locations where kind='warehouse' order by created_at limit 1; end if;
      new.inventory_location_id := loc;
    end if;
    delta := new.qty;
  else
    delta := new.qty - old.qty;
  end if;
  update price_book_items set on_hand = on_hand - delta where id=new.price_book_item_id;
  if new.inventory_location_id is not null then
    insert into inventory_stock(item_id, location_id, qty) values (new.price_book_item_id, new.inventory_location_id, -delta)
    on conflict (item_id, location_id) do update set qty = inventory_stock.qty - delta;
  end if;
  return new;
end $$;
create trigger line_inventory before insert or update of qty on public.work_order_line_items for each row execute function public.apply_line_inventory();
create trigger line_inventory_del after delete on public.work_order_line_items for each row execute function public.apply_line_inventory();
revoke execute on function public.apply_line_inventory() from anon, public, authenticated;

-- ===== Duplicate work order (techs can't insert WOs directly) =====
create or replace function public.duplicate_work_order(_wo uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare nid uuid;
begin
  if not public.can_see_wo(_wo) then raise exception 'forbidden'; end if;
  insert into work_orders(customer_id, location_id, job_group_id, priority, description, tech_instructions, office_notes, checklist, duration_min, summary_id, po_number, project_manager_id, price_level_id, custom, status, created_by)
  select customer_id, location_id, job_group_id, priority, description, tech_instructions, office_notes,
         (select coalesce(jsonb_agg(jsonb_set(x,'{done}','false')),'[]') from jsonb_array_elements(checklist) x),
         duration_min, summary_id, po_number, project_manager_id, price_level_id, custom, 'unscheduled', auth.uid()
  from work_orders where id=_wo returning id into nid;
  insert into work_order_assignments(work_order_id, employee_id, is_lead, slot, role_id, labor_type_id)
  select nid, employee_id, is_lead, slot, role_id, labor_type_id from work_order_assignments where work_order_id=_wo;
  insert into work_order_equipment(work_order_id, equipment_id) select nid, equipment_id from work_order_equipment where work_order_id=_wo;
  insert into work_order_activity(work_order_id, kind, message) values (nid,'created','Duplicated from another work order');
  return nid;
end $$;
revoke execute on function public.duplicate_work_order(uuid) from anon, public;
grant execute on function public.duplicate_work_order(uuid) to authenticated;

-- Employee ID → email lookup used only by the server-side login function (service role).
create or replace function public.employee_login_email(_code text) returns text language sql stable security definer set search_path=public as $$
  select p.email from employees e join profiles p on p.id=e.user_id where lower(e.employee_code)=lower(trim(_code)) and e.active limit 1 $$;
revoke execute on function public.employee_login_email(text) from anon, public, authenticated;
grant execute on function public.employee_login_email(text) to service_role;

-- Site history with invoice/balance info
create or replace function public.site_history(_location uuid, _since date default null)
returns table(work_order_id uuid, job_number int, customer_number int, doc_type text, status wo_status, job_date date, inv_date date, due_date date, description text, completion_notes text, techs text, inv_amt numeric, paid numeric, line_count int, checklist jsonb)
language sql stable security definer set search_path=public as $$
  select w.id, w.job_number, c.customer_number, w.doc_type, w.status, w.scheduled_date, i.issued_at, i.due_at, w.description, w.completion_notes,
    (select string_agg(e.full_name, ', ' order by a.is_lead desc) from work_order_assignments a join employees e on e.id=a.employee_id where a.work_order_id=w.id),
    coalesce(i.total, (select sum(qty*unit_price) from work_order_line_items li where li.work_order_id=w.id)),
    (select coalesce(sum(amount),0) from payments p where p.work_order_id=w.id),
    (select count(*)::int from work_order_line_items li where li.work_order_id=w.id),
    w.checklist
  from work_orders w join customers c on c.id=w.customer_id
  left join lateral (select * from invoices where work_order_id=w.id order by created_at desc limit 1) i on true
  where w.location_id=_location and public.can_see_location(_location)
    and (_since is null or coalesce(w.scheduled_date, w.created_at::date) >= _since)
  order by coalesce(w.scheduled_date, w.created_at::date) desc
$$;
revoke execute on function public.site_history(uuid,date) from anon, public;
grant execute on function public.site_history(uuid,date) to authenticated;

-- clear_demo_data also clears new demo rows
create or replace function public.clear_demo_data() returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  delete from work_orders where is_demo;
  delete from customers where is_demo;
  delete from inventory_locations where is_demo;
  delete from employees where is_demo;
  delete from job_groups where is_demo;
  delete from price_book_items where is_demo;
  delete from price_levels where is_demo;
end $$;

alter publication supabase_realtime add table public.time_clock_entries;
