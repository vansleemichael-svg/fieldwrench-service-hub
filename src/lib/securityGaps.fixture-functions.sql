CREATE OR REPLACE FUNCTION public.acting_company(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.company_id from public.platform_sessions s
  where s.user_id=_user_id and s.ended_at is null and s.expires_at > now()
    and exists(select 1 from public.platform_admins p where p.user_id=_user_id)
  order by s.started_at desc limit 1 $function$
;

CREATE OR REPLACE FUNCTION public.audit_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb := coalesce(to_jsonb(new), to_jsonb(old));
begin
  insert into public.audit_log(actor, action, entity, entity_id, details, company_id)
  values (auth.uid(), lower(tg_op), tg_table_name,
          r->>(case when tg_table_name in ('user_permission_overrides') then 'user_id' when tg_table_name='role_permissions' then 'group_key' else 'id' end),
          jsonb_strip_nulls(jsonb_build_object('old', case when tg_op<>'INSERT' then to_jsonb(old) end, 'new', case when tg_op<>'DELETE' then to_jsonb(new) end)),
          nullif(r->>'company_id','')::uuid);
  return coalesce(new, old);
end $function$
;

CREATE OR REPLACE FUNCTION public.can_see_wo(_wo uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.work_orders w where w.id=_wo and w.company_id=public.current_company_id())
    and (public.is_staff(auth.uid()) or public.tech_can_see_wo(_wo)) $function$
;

CREATE OR REPLACE FUNCTION public.company_member_ids(_company uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select user_id from user_roles where company_id=_company
  union select id from profiles where company_id=_company
  union select user_id from employees where company_id=_company and user_id is not null $function$
;

CREATE OR REPLACE FUNCTION public.current_company_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id from public.companies c
  where c.id = public.user_company(auth.uid())
    and (c.status='active' or public.acting_company(auth.uid()) is not null) $function$
;

CREATE OR REPLACE FUNCTION public.current_employee_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id from public.employees where user_id=auth.uid() limit 1 $function$
;

CREATE OR REPLACE FUNCTION public.guard_clock_out()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or public.is_staff(auth.uid()) then return new; end if;
  if old.ended_at is not null or new.ended_at is null
     or new.started_at is distinct from old.started_at or new.kind is distinct from old.kind
     or new.user_id is distinct from old.user_id or new.employee_id is distinct from old.employee_id
     or new.company_id is distinct from old.company_id then
    raise exception 'Punches can''t be edited; ask the office' using errcode='42501';
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.guard_financial_edit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); priv boolean; st public.wo_status; owner_old uuid; owner_new uuid;
begin
  if uid is null then return new; end if;
  priv := public.has_permission(uid, 'delete_financials');
  select status into st from public.work_orders where id = old.work_order_id;
  if st = 'invoiced' and not priv then raise exception 'This job is invoiced; only the office can change it' using errcode='42501'; end if;
  if priv then return new; end if;
  if new.work_order_id is distinct from old.work_order_id then raise exception 'You can''t move this entry to another job' using errcode='42501'; end if;
  if tg_table_name = 'payments' then
    owner_old := old.applied_by; owner_new := new.applied_by;
    if new.amount < old.amount then raise exception 'You can''t lower a payment amount' using errcode='42501'; end if;
  elsif tg_table_name = 'time_entries' then
    owner_old := old.user_id; owner_new := new.user_id;
    if new.clock_in is distinct from old.clock_in and new.clock_in > old.clock_in then raise exception 'You can''t shorten recorded time' using errcode='42501'; end if;
    if old.clock_out is not null and (new.clock_out is null or new.clock_out < old.clock_out) then raise exception 'You can''t shorten recorded time' using errcode='42501'; end if;
  else
    owner_old := old.added_by; owner_new := new.added_by;
    if new.qty < old.qty then raise exception 'You can''t lower a quantity' using errcode='42501'; end if;
  end if;
  if owner_old is distinct from uid or owner_new is distinct from uid then raise exception 'You can only change entries you added' using errcode='42501'; end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.guard_money()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name='payments' then
    if new.amount < 0 and not public.has_permission(auth.uid(),'approve_refunds') then
      raise exception 'Refunds need a supervisor or admin';
    end if;
  end if;
  if tg_table_name='work_order_line_items' then
    if new.unit_price < 0 and not public.has_permission(auth.uid(),'approve_discounts') then
      raise exception 'Discounts need a supervisor or admin';
    end if;
  end if;
  if tg_table_name='invoices' and tg_op='UPDATE' then
    if (new.total < old.total or new.subtotal < old.subtotal) and not public.has_permission(auth.uid(),'approve_discounts') then
      raise exception 'Lowering an invoice needs a supervisor or admin';
    end if;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.guard_profile_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'role','') = 'service_role' then return new; end if;
  if new.company_id is distinct from old.company_id or new.username is distinct from old.username then
    raise exception 'Company and username can only be changed by an administrator' using errcode='42501';
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when _user_id is null then false
    when public.user_group(_user_id) = 'owner' then true
    else coalesce(
      (select allowed from public.user_permission_overrides where user_id=_user_id and permission=_permission),
      (select allowed from public.role_permissions where group_key=public.user_group(_user_id) and permission=_permission
         and company_id = public.user_company(_user_id)),
      false)
  end $function$
;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.platform_admins where user_id=_user_id) $function$
;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.acting_company(_user_id) is not null
    or exists(select 1 from public.user_roles where user_id=_user_id and role in ('owner','admin','office')) $function$
;

CREATE OR REPLACE FUNCTION public.mfa_ok()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = auth.uid() AND status = 'verified')
$function$
;

CREATE OR REPLACE FUNCTION public.platform_activity(_limit integer DEFAULT 200)
 RETURNS TABLE(created_at timestamp with time zone, company_id uuid, company_name text, actor uuid, actor_name text, source text, action text, entity text, details jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;

CREATE OR REPLACE FUNCTION public.platform_activity_filters()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'actions', (select coalesce(jsonb_agg(distinct a), '[]') from (select action a from platform_audit_log union select action from audit_log) x),
    'actors', (select coalesce(jsonb_agg(jsonb_build_object('id', x.actor, 'name', coalesce(p.full_name, p.email, 'Unknown'))), '[]')
               from (select distinct actor from platform_audit_log where actor is not null union select distinct actor from audit_log where actor is not null) x
               left join profiles p on p.id=x.actor));
end $function$
;

CREATE OR REPLACE FUNCTION public.platform_activity_page(_company uuid DEFAULT NULL::uuid, _actor uuid DEFAULT NULL::uuid, _action text DEFAULT NULL::text, _from date DEFAULT NULL::date, _to date DEFAULT NULL::date, _page integer DEFAULT 0)
 RETURNS TABLE(created_at timestamp with time zone, company_id uuid, company_name text, actor uuid, actor_name text, source text, action text, entity text, details jsonb, n integer, total bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  with raw as (
    select p.created_at, p.company_id, p.actor, 'platform'::text src, p.action, null::text entity, p.details from platform_audit_log p
    union all
    select a.created_at, a.company_id, a.actor, 'company'::text, a.action, a.entity, a.details from audit_log a
  ), f as (
    select * from raw r
    where (_company is null or r.company_id=_company) and (_actor is null or r.actor=_actor)
      and (_action is null or r.action=_action)
      and (_from is null or r.created_at >= _from) and (_to is null or r.created_at < _to + 1)
  ), g as (
    select f.created_at, f.company_id, f.actor, f.src, f.action, f.entity, (array_agg(f.details))[1] details, count(*)::int n
    from f group by f.created_at, f.company_id, f.actor, f.src, f.action, f.entity
  )
  select g.created_at, g.company_id, c.name, g.actor, pr.full_name, g.src, g.action, g.entity, g.details, g.n, count(*) over ()
  from g left join companies c on c.id=g.company_id left join profiles pr on pr.id=g.actor
  order by g.created_at desc limit 50 offset greatest(_page,0)*50;
end $function$
;

CREATE OR REPLACE FUNCTION public.platform_companies()
 RETURNS TABLE(id uuid, name text, slug text, plan text, status text, is_demo boolean, created_at timestamp with time zone, user_count integer, wo_count integer, last_activity timestamp with time zone, open_invites integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id, c.name, c.slug, c.plan, c.status, c.is_demo, c.created_at,
    (select count(*)::int from public.company_member_ids(c.id)),
    (select count(*)::int from work_orders w where w.company_id=c.id),
    greatest((select max(a.created_at) from work_order_activity a where a.company_id=c.id),
             (select max(a.created_at) from audit_log a where a.company_id=c.id),
             (select max(a.created_at) from platform_audit_log a where a.company_id=c.id)),
    (select count(*)::int from auth.users u join public.company_member_ids(c.id) m on m=u.id where u.last_sign_in_at is null and u.invited_at is not null)
  from companies c order by c.created_at;
end $function$
;

CREATE OR REPLACE FUNCTION public.platform_company_users(_company uuid)
 RETURNS TABLE(user_id uuid, full_name text, email text, role text, preset text, invited_at timestamp with time zone, last_sign_in_at timestamp with time zone, pending boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select m.id, p.full_name, coalesce(p.email, u.email::text), r.r_role, r.r_preset, u.invited_at, u.last_sign_in_at,
    (u.invited_at is not null and u.last_sign_in_at is null)
  from (select x as id from public.company_member_ids(_company) x) m
  left join public.profiles p on p.id=m.id
  left join auth.users u on u.id=m.id
  left join lateral (select ur.role::text r_role, ur.preset r_preset from public.user_roles ur where ur.user_id=m.id and ur.company_id=_company limit 1) r on true
  order by 8 desc, 2;
end $function$
;

CREATE OR REPLACE FUNCTION public.platform_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d0 date := current_date - 29;
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'companies', (select count(*) from companies where status <> 'archived'),
    'active_users', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '30 days' and not exists(select 1 from platform_admins p where p.user_id=u.id)),
    'jobs_week', (select count(*) from work_orders where created_at > now() - interval '7 days'),
    'open_invites', (select count(*) from auth.users where invited_at is not null and last_sign_in_at is null),
    'series', (select jsonb_agg(jsonb_build_object(
        'day', d,
        'companies', (select count(*) from companies c where c.created_at::date <= d and (c.archived_at is null or c.archived_at::date > d)),
        'active_users', (select count(distinct x.actor) from (select actor, created_at from audit_log union all select actor, created_at from work_order_activity) x where x.created_at::date = d and x.actor is not null),
        'jobs', (select count(*) from work_orders w where w.created_at::date between d - 6 and d),
        'invites', (select count(*) from auth.users u where u.invited_at::date <= d and (u.last_sign_in_at is null or u.last_sign_in_at::date > d))
      ) order by d) from generate_series(d0, current_date, interval '1 day') g(d0x) cross join lateral (select g.d0x::date d) dd)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.require_aal2()
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(auth.jwt()->>'aal','aal1') <> 'aal2' then raise exception 'Two-step verification is required for the console' using errcode='42501'; end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.tech_can_see_wo(_wo uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(
    select 1 from public.work_order_assignments a join public.employees e on e.id=a.employee_id
    where a.work_order_id=_wo and (e.user_id=auth.uid()
      or exists(select 1 from public.crew_members cm1 join public.crew_members cm2 on cm1.crew_id=cm2.crew_id
                join public.employees me on me.id=cm2.employee_id
                where cm1.employee_id=e.id and me.user_id=auth.uid()))
  ) $function$
;

CREATE OR REPLACE FUNCTION public.user_company(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.acting_company(_user_id),
    (select company_id from public.user_roles where user_id=_user_id limit 1),
    (select company_id from public.profiles where id=_user_id)) $function$
;

CREATE OR REPLACE FUNCTION public.user_group(_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when public.acting_company(_user_id) is not null then 'owner' else (
    select case
      when bool_or(role='owner') then 'owner'
      when bool_or(role='admin') then 'admin'
      when bool_or(role='office' and preset='supervisor') then 'supervisor'
      when bool_or(role='office') then 'office'
      when bool_or(role='technician') then 'technician'
    end from public.user_roles where user_id=_user_id) end $function$
;
CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
      OR public.acting_company(_user_id) IS NOT NULL $$;
CREATE OR REPLACE FUNCTION public.can_manage_user(_target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_permission(auth.uid(), 'manage_users')
    AND (public.user_company(_target) IS NULL OR public.user_company(_target) = public.current_company_id())
    AND (public.user_group(_target) NOT IN ('owner','admin') OR public.user_group(_target) IS NULL OR public.user_group(auth.uid()) = 'owner') $$;
CREATE OR REPLACE FUNCTION public.apply_line_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE loc uuid; delta numeric; cat pb_category;
BEGIN
  IF tg_op='DELETE' THEN
    IF old.price_book_item_id IS NOT NULL AND old.line_type='material' THEN
      UPDATE price_book_items SET on_hand=on_hand+old.qty WHERE id=old.price_book_item_id;
      IF old.inventory_location_id IS NOT NULL THEN
        UPDATE inventory_stock SET qty=qty+old.qty WHERE item_id=old.price_book_item_id AND location_id=old.inventory_location_id;
      END IF;
    END IF;
    RETURN old;
  END IF;
  IF new.price_book_item_id IS NULL OR new.line_type <> 'material' THEN RETURN new; END IF;
  IF tg_op='INSERT' THEN
    IF new.inventory_location_id IS NULL THEN
      SELECT id INTO loc FROM inventory_locations WHERE kind='truck' AND employee_id=public.current_employee_id() LIMIT 1;
      IF loc IS NULL THEN SELECT id INTO loc FROM inventory_locations WHERE kind='warehouse' ORDER BY created_at LIMIT 1; END IF;
      new.inventory_location_id := loc;
    END IF;
    delta := new.qty;
  ELSE delta := new.qty-old.qty;
  END IF;
  UPDATE price_book_items SET on_hand=on_hand-delta WHERE id=new.price_book_item_id;
  IF new.inventory_location_id IS NOT NULL THEN
    INSERT INTO inventory_stock(item_id,location_id,qty) VALUES(new.price_book_item_id,new.inventory_location_id,-delta)
      ON CONFLICT(item_id,location_id) DO UPDATE SET qty=inventory_stock.qty-delta;
  END IF;
  RETURN new;
END $$;
