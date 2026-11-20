
-- Office "Supervisor" preset lives next to the role
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS preset text CHECK (preset IN ('supervisor'));

-- Existing admins become owners
UPDATE public.user_roles SET role = 'owner' WHERE role = 'admin';

-- Role helpers: owner satisfies admin checks; owner counts as staff
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists(select 1 from public.user_roles where user_id=_user_id
    and (role=_role or (_role='admin' and role='owner'))) $$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists(select 1 from public.user_roles where user_id=_user_id and role in ('owner','admin','office')) $$;

CREATE OR REPLACE FUNCTION public.user_group(_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select case
    when bool_or(role='owner') then 'owner'
    when bool_or(role='admin') then 'admin'
    when bool_or(role='office' and preset='supervisor') then 'supervisor'
    when bool_or(role='office') then 'office'
    when bool_or(role='technician') then 'technician'
  end from public.user_roles where user_id=_user_id $$;

CREATE OR REPLACE FUNCTION public.signup_open()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role IN ('owner','admin')) $$;

-- Permission catalogue + presets
CREATE TABLE public.role_permissions (
  group_key text NOT NULL CHECK (group_key IN ('admin','supervisor','office','technician')),
  permission text NOT NULL,
  allowed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_key, permission)
);
CREATE TABLE public.user_permission_overrides (
  user_id uuid NOT NULL,
  permission text NOT NULL,
  allowed boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission)
);
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid,
  action text NOT NULL,
  entity text,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_permission_overrides TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.role_permissions, public.user_permission_overrides, public.audit_log TO service_role;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- Owners: everything, always. Others: per-user override, else group preset.
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select case
    when _user_id is null then false
    when public.user_group(_user_id) = 'owner' then true
    else coalesce(
      (select allowed from public.user_permission_overrides where user_id=_user_id and permission=_permission),
      (select allowed from public.role_permissions where group_key=public.user_group(_user_id) and permission=_permission),
      false)
  end $$;

-- Can the caller manage this target user? Owner/admin targets are owner-only.
CREATE OR REPLACE FUNCTION public.can_manage_user(_target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.has_permission(auth.uid(), 'manage_users')
    and (public.user_group(_target) not in ('owner','admin') or public.user_group(_target) is null
         or public.user_group(auth.uid()) = 'owner') $$;

CREATE OR REPLACE FUNCTION public.write_audit(_action text, _entity text, _entity_id text, _details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  insert into public.audit_log(actor, action, entity, entity_id, details) values (auth.uid(), _action, _entity, _entity_id, coalesce(_details,'{}'::jsonb)) $$;
REVOKE EXECUTE ON FUNCTION public.write_audit(text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_audit(text,text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid,text), public.user_group(uuid), public.can_manage_user(uuid) TO authenticated;

INSERT INTO public.role_permissions(group_key, permission, allowed)
SELECT g, p, (g, p) IN (
  ('admin','view_profit'),('admin','view_wages'),('admin','edit_price_book'),('admin','manage_users'),('admin','manage_roles'),
  ('admin','approve_refunds'),('admin','approve_discounts'),('admin','edit_time_entries'),('admin','export_data'),('admin','import_data'),
  ('admin','view_analytics'),('admin','manage_settings'),('admin','view_full_dispatch'),('admin','view_as_technician'),
  ('supervisor','view_profit'),('supervisor','approve_refunds'),('supervisor','approve_discounts'),('supervisor','edit_time_entries'),
  ('supervisor','view_analytics'),('supervisor','view_full_dispatch'),('supervisor','view_as_technician'),
  ('office','view_analytics'),('office','view_as_technician')
)
FROM unnest(array['admin','supervisor','office','technician']) g,
     unnest(array['view_profit','view_wages','edit_price_book','manage_users','manage_roles','approve_refunds','approve_discounts',
                  'edit_time_entries','export_data','import_data','delete_records','view_analytics','manage_settings','view_billing',
                  'view_full_dispatch','view_as_technician']) p;

-- Policies for the new tables
CREATE POLICY "read presets" ON public.role_permissions FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));
CREATE POLICY "edit presets" ON public.role_permissions FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(),'manage_roles') AND (group_key <> 'admin' OR public.user_group(auth.uid())='owner'))
  WITH CHECK (public.has_permission(auth.uid(),'manage_roles') AND (group_key <> 'admin' OR public.user_group(auth.uid())='owner'));
CREATE POLICY "read overrides" ON public.user_permission_overrides FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(),'manage_roles'));
CREATE POLICY "write overrides" ON public.user_permission_overrides FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(),'manage_roles') AND public.can_manage_user(user_id) AND user_id <> auth.uid())
  WITH CHECK (public.has_permission(auth.uid(),'manage_roles') AND public.can_manage_user(user_id) AND user_id <> auth.uid());
CREATE POLICY "read audit" ON public.audit_log FOR SELECT TO authenticated USING (public.has_permission(auth.uid(),'manage_users'));
CREATE POLICY "require 2fa when enrolled" ON public.role_permissions AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
CREATE POLICY "require 2fa when enrolled" ON public.user_permission_overrides AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
CREATE POLICY "require 2fa when enrolled" ON public.audit_log AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());

-- Replace admin-only policies with permission checks
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY array['price_book_items','price_levels','price_level_prices','inventory_stock','inventory_locations'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'admin '||replace(t,'price_book_items','price book'), t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'admin '||t, t);
    EXECUTE format('CREATE POLICY "price book editors" ON public.%I FOR ALL TO authenticated USING (public.has_permission(auth.uid(),''edit_price_book'')) WITH CHECK (public.has_permission(auth.uid(),''edit_price_book''))', t);
  END LOOP;
  FOREACH t IN ARRAY array['job_groups','status_codes','summaries','project_managers','payment_references','tax_codes','assistant_roles','labor_types','udf_definitions','employees','crews','crew_members'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'admin '||t, t);
    EXECUTE format('CREATE POLICY "settings managers" ON public.%I FOR ALL TO authenticated USING (public.has_permission(auth.uid(),''manage_settings'')) WITH CHECK (public.has_permission(auth.uid(),''manage_settings''))', t);
  END LOOP;
  -- deleting core records needs delete_records
  FOREACH t IN ARRAY array['customers','locations','equipment','work_orders','invoices'] LOOP
    EXECUTE format('CREATE POLICY "delete needs permission" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.has_permission(auth.uid(),''delete_records''))', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS "admin jg lines" ON public.job_group_line_items;
CREATE POLICY "settings managers" ON public.job_group_line_items FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'manage_settings')) WITH CHECK (public.has_permission(auth.uid(),'manage_settings'));
DROP POLICY IF EXISTS "admin settings" ON public.app_settings;
CREATE POLICY "settings managers" ON public.app_settings FOR UPDATE TO authenticated USING (public.has_permission(auth.uid(),'manage_settings')) WITH CHECK (public.has_permission(auth.uid(),'manage_settings'));
DROP POLICY IF EXISTS "finance read" ON public.finance_settings;
DROP POLICY IF EXISTS "finance admin insert" ON public.finance_settings;
DROP POLICY IF EXISTS "finance admin update" ON public.finance_settings;
CREATE POLICY "wages read" ON public.finance_settings FOR SELECT TO authenticated USING (public.has_permission(auth.uid(),'view_wages'));
CREATE POLICY "wages insert" ON public.finance_settings FOR INSERT TO authenticated WITH CHECK (public.has_permission(auth.uid(),'view_wages') AND public.has_permission(auth.uid(),'manage_settings'));
CREATE POLICY "wages update" ON public.finance_settings FOR UPDATE TO authenticated USING (public.has_permission(auth.uid(),'view_wages') AND public.has_permission(auth.uid(),'manage_settings')) WITH CHECK (public.has_permission(auth.uid(),'view_wages') AND public.has_permission(auth.uid(),'manage_settings'));
-- roles are written only by server functions (admin client) after permission checks
DROP POLICY IF EXISTS "admin manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "update own profile" ON public.profiles;
CREATE POLICY "update own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid() OR public.can_manage_user(id));
COMMENT ON COLUMN public.app_settings.office_sees_financials IS 'DEPRECATED: replaced by role_permissions view_profit';

-- At least one owner must always remain
CREATE OR REPLACE FUNCTION public.ensure_owner_exists()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if exists (select 1 from public.user_roles) and not exists (select 1 from public.user_roles where role='owner') then
    raise exception 'There must always be at least one Owner';
  end if;
  return null;
end $$;
CREATE TRIGGER ensure_owner_exists AFTER UPDATE OR DELETE ON public.user_roles FOR EACH STATEMENT EXECUTE FUNCTION public.ensure_owner_exists();

-- Audit triggers
CREATE OR REPLACE FUNCTION public.audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  insert into public.audit_log(actor, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(to_jsonb(new), to_jsonb(old))->>(case when tg_table_name in ('user_permission_overrides') then 'user_id' when tg_table_name='role_permissions' then 'group_key' else 'id' end),
          jsonb_strip_nulls(jsonb_build_object('old', case when tg_op<>'INSERT' then to_jsonb(old) end, 'new', case when tg_op<>'DELETE' then to_jsonb(new) end)));
  return coalesce(new, old);
end $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY array['user_roles','role_permissions','user_permission_overrides','finance_settings','app_settings','price_book_items','price_level_prices','payments','customers','work_orders','invoices'] LOOP
    IF t IN ('customers','work_orders') THEN
      EXECUTE format('CREATE TRIGGER audit_delete AFTER DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row()', t);
    ELSE
      EXECUTE format('CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row()', t);
    END IF;
  END LOOP;
END $$;

-- Refunds (negative payments) and discounts (negative line prices) need approval permissions
CREATE OR REPLACE FUNCTION public.guard_money()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name='payments' and new.amount < 0 and not public.has_permission(auth.uid(),'approve_refunds') then
    raise exception 'Refunds need a supervisor or admin';
  end if;
  if tg_table_name='work_order_line_items' and new.unit_price < 0 and not public.has_permission(auth.uid(),'approve_discounts') then
    raise exception 'Discounts need a supervisor or admin';
  end if;
  if tg_table_name='invoices' and tg_op='UPDATE' and (new.total < old.total or new.subtotal < old.subtotal) and not public.has_permission(auth.uid(),'approve_discounts') then
    raise exception 'Lowering an invoice needs a supervisor or admin';
  end if;
  return new;
end $$;
CREATE TRIGGER guard_money BEFORE INSERT OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.guard_money();
CREATE TRIGGER guard_money BEFORE INSERT OR UPDATE ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.guard_money();
CREATE TRIGGER guard_money BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.guard_money();

-- Check-in/out corrections need edit_time_entries (audit logged)
CREATE OR REPLACE FUNCTION public.guard_check_times()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean := public.has_permission(auth.uid(), 'edit_time_entries');
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF OLD.actual_start IS NOT NULL AND NEW.actual_start IS DISTINCT FROM OLD.actual_start THEN
    IF NOT ok THEN RAISE EXCEPTION 'Only a supervisor or admin can change a recorded check-in time'; END IF;
    INSERT INTO public.work_order_activity (work_order_id, kind, message, actor)
    VALUES (NEW.id, 'audit', 'Check-in corrected from ' || to_char(OLD.actual_start AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC to ' || coalesce(to_char(NEW.actual_start AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'cleared'), auth.uid());
    PERFORM public.write_audit('correct_check_in','work_orders',NEW.id::text, jsonb_build_object('from',OLD.actual_start,'to',NEW.actual_start));
  END IF;
  IF OLD.actual_end IS NOT NULL AND NEW.actual_end IS DISTINCT FROM OLD.actual_end THEN
    IF NOT ok THEN RAISE EXCEPTION 'Only a supervisor or admin can change a recorded check-out time'; END IF;
    INSERT INTO public.work_order_activity (work_order_id, kind, message, actor)
    VALUES (NEW.id, 'audit', 'Check-out corrected from ' || to_char(OLD.actual_end AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC to ' || coalesce(to_char(NEW.actual_end AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'cleared'), auth.uid());
    PERFORM public.write_audit('correct_check_out','work_orders',NEW.id::text, jsonb_build_object('from',OLD.actual_end,'to',NEW.actual_end));
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.clear_demo_data()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if not public.has_permission(auth.uid(),'delete_records') then raise exception 'forbidden'; end if;
  perform public.write_audit('clear_demo_data', null, null, '{}'::jsonb);
  delete from work_orders where is_demo;
  delete from customers where is_demo;
  delete from inventory_locations where is_demo;
  delete from employees where is_demo;
  delete from job_groups where is_demo;
  delete from price_book_items where is_demo;
  delete from price_levels where is_demo;
end $$;

-- First account becomes Owner
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  insert into public.profiles(id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email)
  on conflict (id) do nothing;
  if not exists (select 1 from public.user_roles where role in ('owner','admin')) then
    insert into public.user_roles(user_id, role) values (new.id,'owner');
  end if;
  return new;
end $$;
