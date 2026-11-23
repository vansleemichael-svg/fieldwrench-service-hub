-- Parts & Inventory Phase 1: stock ledger, locked-down stock writes, company-safe job-parts trigger,
-- server-set job part cost, and the "parts" group preset.

-- Group resolution gains the office "parts" preset.
CREATE OR REPLACE FUNCTION public.user_group(_user_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select case when public.acting_company(_user_id) is not null then 'owner' else (
    select case
      when bool_or(role='owner') then 'owner'
      when bool_or(role='admin') then 'admin'
      when bool_or(role='office' and preset='supervisor') then 'supervisor'
      when bool_or(role='office' and preset='parts') then 'parts'
      when bool_or(role='office') then 'office'
      when bool_or(role='technician') then 'technician'
    end from public.user_roles where user_id=_user_id) end $function$;

-- Ledger
CREATE TABLE public.inventory_movements(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT public.current_company_id() REFERENCES public.companies(id),
  item_id uuid NOT NULL REFERENCES public.price_book_items(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.inventory_locations(id) ON DELETE CASCADE,
  change numeric NOT NULL,
  reason text NOT NULL CHECK (reason IN ('opening','adjustment','transfer_in','transfer_out','job_use','job_return','count')),
  note text,
  work_order_id uuid REFERENCES public.work_orders(id) ON DELETE SET NULL,
  actor uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_item_idx ON public.inventory_movements(company_id, item_id, created_at DESC);
CREATE INDEX inventory_movements_location_idx ON public.inventory_movements(location_id);
REVOKE ALL ON TABLE public.inventory_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;
GRANT ALL ON TABLE public.inventory_movements TO service_role;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "company scope" ON public.inventory_movements AS RESTRICTIVE FOR ALL TO authenticated
  USING (company_id = (SELECT public.current_company_id())) WITH CHECK (company_id = (SELECT public.current_company_id()));
CREATE POLICY "require 2fa when enrolled" ON public.inventory_movements AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
CREATE POLICY "inventory managers read movements" ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'manage_inventory'));

-- Reorder point
ALTER TABLE public.inventory_stock ADD COLUMN min_qty numeric CHECK (min_qty IS NULL OR min_qty >= 0);

-- Uniqueness (verified no existing collisions)
CREATE UNIQUE INDEX price_book_items_company_part_key ON public.price_book_items(company_id, lower(part_number)) WHERE part_number IS NOT NULL;
CREATE UNIQUE INDEX inventory_locations_company_name_key ON public.inventory_locations(company_id, lower(name));

-- Access lockdown
REVOKE ALL ON TABLE public.inventory_stock, public.inventory_locations, public.price_book_items FROM anon, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.inventory_stock FROM authenticated;
GRANT SELECT ON TABLE public.inventory_stock TO authenticated;
DROP POLICY IF EXISTS "price book editors" ON public.inventory_stock;
REVOKE TRUNCATE ON TABLE public.inventory_locations, public.price_book_items FROM authenticated;
REVOKE INSERT, UPDATE ON TABLE public.price_book_items FROM authenticated;
GRANT INSERT (id, category, name, description, part_number, unit, cost, price, tier_prices, taxable, active, is_demo, company_id) ON TABLE public.price_book_items TO authenticated;
GRANT UPDATE (category, name, description, part_number, unit, cost, price, tier_prices, taxable, active, updated_at) ON TABLE public.price_book_items TO authenticated;
DROP POLICY IF EXISTS "price book editors" ON public.inventory_locations;
CREATE POLICY "inventory managers" ON public.inventory_locations FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'manage_inventory')) WITH CHECK (public.has_permission(auth.uid(), 'manage_inventory'));

-- Stock company = location company = item company
CREATE OR REPLACE FUNCTION public.validate_inventory_stock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lc uuid; ic uuid;
BEGIN
  SELECT company_id INTO lc FROM inventory_locations WHERE id = NEW.location_id;
  SELECT company_id INTO ic FROM price_book_items WHERE id = NEW.item_id;
  IF lc IS NULL OR ic IS NULL OR lc <> ic THEN RAISE EXCEPTION 'Stock item and location must belong to the same company'; END IF;
  NEW.company_id := lc;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_inventory_stock BEFORE INSERT OR UPDATE ON public.inventory_stock FOR EACH ROW EXECUTE FUNCTION public.validate_inventory_stock();

CREATE OR REPLACE FUNCTION public.validate_inventory_location() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.employee_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM employees WHERE id = NEW.employee_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Truck technician must belong to the same company';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.company_id IS DISTINCT FROM OLD.company_id THEN RAISE EXCEPTION 'Location company cannot change'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_inventory_location BEFORE INSERT OR UPDATE ON public.inventory_locations FOR EACH ROW EXECUTE FUNCTION public.validate_inventory_location();

-- on_hand = sum of location quantities
CREATE OR REPLACE FUNCTION public.sync_item_on_hand() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i uuid;
BEGIN
  FOREACH i IN ARRAY (CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW.item_id] WHEN 'DELETE' THEN ARRAY[OLD.item_id] ELSE ARRAY[OLD.item_id, NEW.item_id] END) LOOP
    UPDATE price_book_items p SET on_hand = s.total
      FROM (SELECT coalesce(sum(qty), 0) AS total FROM inventory_stock WHERE item_id = i) s
      WHERE p.id = i AND p.on_hand IS DISTINCT FROM s.total;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER sync_item_on_hand AFTER INSERT OR UPDATE OR DELETE ON public.inventory_stock FOR EACH ROW EXECUTE FUNCTION public.sync_item_on_hand();

CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.inventory_stock FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.inventory_locations FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Internal: change one stock row and write its ledger row in the same transaction.
CREATE OR REPLACE FUNCTION public.inv_apply(_company uuid, _item uuid, _location uuid, _change numeric, _reason text, _wo uuid, _note text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q numeric; demo boolean;
BEGIN
  IF _change = 0 THEN SELECT qty INTO q FROM inventory_stock WHERE item_id=_item AND location_id=_location; RETURN coalesce(q,0); END IF;
  INSERT INTO inventory_stock(company_id, item_id, location_id, qty) VALUES (_company, _item, _location, _change)
    ON CONFLICT (item_id, location_id) DO UPDATE SET qty = inventory_stock.qty + _change RETURNING qty INTO q;
  SELECT (p.is_demo OR l.is_demo) INTO demo FROM price_book_items p, inventory_locations l WHERE p.id=_item AND l.id=_location;
  INSERT INTO inventory_movements(company_id, item_id, location_id, change, reason, note, work_order_id, actor, is_demo)
    VALUES (_company, _item, _location, _change, _reason, _note, _wo, auth.uid(), coalesce(demo,false));
  RETURN q;
END $$;
REVOKE ALL ON FUNCTION public.inv_apply(uuid,uuid,uuid,numeric,text,uuid,text) FROM PUBLIC, anon, authenticated;

-- Job-parts stock trigger: company-safe, handles item/location/type changes, writes ledger rows.
CREATE OR REPLACE FUNCTION public.apply_line_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; loc uuid; old_on boolean := false; new_on boolean := false; d numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_on := OLD.price_book_item_id IS NOT NULL AND OLD.line_type::text = 'material' AND OLD.inventory_location_id IS NOT NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF old_on THEN PERFORM public.inv_apply(OLD.company_id, OLD.price_book_item_id, OLD.inventory_location_id, OLD.qty, 'job_return', NULL, NULL); END IF;
    RETURN OLD;
  END IF;
  cid := coalesce(NEW.company_id, public.current_company_id());
  IF NEW.price_book_item_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM price_book_items WHERE id = NEW.price_book_item_id AND company_id = cid) THEN
    RAISE EXCEPTION 'Price book item belongs to another company';
  END IF;
  IF NEW.inventory_location_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inventory_locations WHERE id = NEW.inventory_location_id AND company_id = cid) THEN
    RAISE EXCEPTION 'Inventory location belongs to another company';
  END IF;
  IF NEW.price_book_item_id IS NOT NULL AND NEW.line_type::text = 'material' THEN
    IF NEW.inventory_location_id IS NULL THEN
      SELECT id INTO loc FROM inventory_locations WHERE company_id = cid AND kind = 'truck' AND employee_id = public.current_employee_id() ORDER BY created_at LIMIT 1;
      IF loc IS NULL THEN SELECT id INTO loc FROM inventory_locations WHERE company_id = cid AND kind = 'warehouse' ORDER BY created_at LIMIT 1; END IF;
      NEW.inventory_location_id := loc;
    END IF;
    new_on := NEW.inventory_location_id IS NOT NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND old_on AND new_on AND OLD.price_book_item_id = NEW.price_book_item_id AND OLD.inventory_location_id = NEW.inventory_location_id THEN
    d := NEW.qty - OLD.qty;
    IF d <> 0 THEN PERFORM public.inv_apply(cid, NEW.price_book_item_id, NEW.inventory_location_id, -d, CASE WHEN d > 0 THEN 'job_use' ELSE 'job_return' END, NEW.work_order_id, NULL); END IF;
    RETURN NEW;
  END IF;
  IF old_on THEN PERFORM public.inv_apply(OLD.company_id, OLD.price_book_item_id, OLD.inventory_location_id, OLD.qty, 'job_return', OLD.work_order_id, NULL); END IF;
  IF new_on THEN PERFORM public.inv_apply(cid, NEW.price_book_item_id, NEW.inventory_location_id, -NEW.qty, 'job_use', NEW.work_order_id, NULL); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS line_inventory ON public.work_order_line_items;
CREATE TRIGGER line_inventory BEFORE INSERT OR UPDATE OF qty, price_book_item_id, inventory_location_id, line_type ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.apply_line_inventory();
REVOKE ALL ON FUNCTION public.apply_line_inventory() FROM PUBLIC, anon, authenticated;

-- Server-set job part cost: never trust unit_cost from the browser.
CREATE OR REPLACE FUNCTION public.set_line_cost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c numeric;
BEGIN
  IF NEW.price_book_item_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR NEW.price_book_item_id IS DISTINCT FROM OLD.price_book_item_id THEN
      SELECT cost INTO c FROM price_book_items WHERE id = NEW.price_book_item_id AND company_id = coalesce(NEW.company_id, public.current_company_id());
      NEW.unit_cost := coalesce(c, 0);
    ELSE
      NEW.unit_cost := OLD.unit_cost;
    END IF;
  ELSIF auth.uid() IS NOT NULL AND NOT public.has_permission(auth.uid(), 'view_profit') THEN
    NEW.unit_cost := CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.unit_cost END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER line_cost BEFORE INSERT OR UPDATE OF price_book_item_id, unit_cost ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.set_line_cost();
REVOKE ALL ON FUNCTION public.set_line_cost() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_inventory_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_inventory_location() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_item_on_hand() FROM PUBLIC, anon, authenticated;

-- Caller checks shared by the stock functions.
CREATE OR REPLACE FUNCTION public.inv_require_manager() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR cid IS NULL OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Company and verified session required' USING errcode = '42501'; END IF;
  IF public.user_group(auth.uid()) IS NOT DISTINCT FROM 'technician' OR NOT public.has_permission(auth.uid(), 'manage_inventory') THEN
    RAISE EXCEPTION 'Inventory management is not permitted' USING errcode = '42501';
  END IF;
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.inv_require_manager() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.inv_check_refs(_cid uuid, _item uuid, _location uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM price_book_items WHERE id = _item AND company_id = _cid) THEN RAISE EXCEPTION 'Item not found in this company'; END IF;
  IF NOT EXISTS (SELECT 1 FROM inventory_locations WHERE id = _location AND company_id = _cid) THEN RAISE EXCEPTION 'Location not found in this company'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.inv_check_refs(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.inventory_adjust(_item uuid, _location uuid, _change numeric, _note text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.inv_require_manager();
BEGIN
  PERFORM public.inv_check_refs(cid, _item, _location);
  IF _change IS NULL OR _change = 0 THEN RAISE EXCEPTION 'Change must not be zero'; END IF;
  IF nullif(btrim(_note), '') IS NULL THEN RAISE EXCEPTION 'A reason is required'; END IF;
  RETURN public.inv_apply(cid, _item, _location, _change, 'adjustment', NULL, btrim(_note));
END $$;

CREATE OR REPLACE FUNCTION public.inventory_transfer(_item uuid, _from uuid, _to uuid, _qty numeric, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.inv_require_manager();
BEGIN
  PERFORM public.inv_check_refs(cid, _item, _from);
  PERFORM public.inv_check_refs(cid, _item, _to);
  IF _from = _to THEN RAISE EXCEPTION 'Choose two different locations'; END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
  INSERT INTO inventory_stock(company_id, item_id, location_id, qty) VALUES (cid, _item, _from, 0), (cid, _item, _to, 0) ON CONFLICT (item_id, location_id) DO NOTHING;
  PERFORM 1 FROM inventory_stock WHERE item_id = _item AND location_id IN (_from, _to) ORDER BY location_id FOR UPDATE;
  PERFORM public.inv_apply(cid, _item, _from, -_qty, 'transfer_out', NULL, nullif(btrim(_note), ''));
  PERFORM public.inv_apply(cid, _item, _to, _qty, 'transfer_in', NULL, nullif(btrim(_note), ''));
END $$;

-- Physical / bulk count: rows = [{item_id, location_id, qty, min_qty?}]. Used by the price book editor, Inventory page and importer.
CREATE OR REPLACE FUNCTION public.inventory_count(_rows jsonb, _note text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.inv_require_manager(); r jsonb; cur numeric; n integer := 0; it uuid; lo uuid; q numeric;
BEGIN
  IF jsonb_typeof(_rows) <> 'array' THEN RAISE EXCEPTION 'Rows must be a list'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(_rows) x ORDER BY x->>'item_id', x->>'location_id' LOOP
    it := (r->>'item_id')::uuid; lo := (r->>'location_id')::uuid; q := (r->>'qty')::numeric;
    IF q IS NULL THEN RAISE EXCEPTION 'Quantity is required'; END IF;
    PERFORM public.inv_check_refs(cid, it, lo);
    INSERT INTO inventory_stock(company_id, item_id, location_id, qty) VALUES (cid, it, lo, 0) ON CONFLICT (item_id, location_id) DO NOTHING;
    SELECT qty INTO cur FROM inventory_stock WHERE item_id = it AND location_id = lo FOR UPDATE;
    PERFORM public.inv_apply(cid, it, lo, q - cur, 'count', NULL, nullif(btrim(_note), ''));
    IF r ? 'min_qty' THEN UPDATE inventory_stock SET min_qty = nullif(r->>'min_qty', '')::numeric WHERE item_id = it AND location_id = lo; END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.inventory_set_min(_item uuid, _location uuid, _min numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.inv_require_manager();
BEGIN
  PERFORM public.inv_check_refs(cid, _item, _location);
  INSERT INTO inventory_stock(company_id, item_id, location_id, qty, min_qty) VALUES (cid, _item, _location, 0, _min)
    ON CONFLICT (item_id, location_id) DO UPDATE SET min_qty = _min;
END $$;

REVOKE ALL ON FUNCTION public.inventory_adjust(uuid,uuid,numeric,text), public.inventory_transfer(uuid,uuid,uuid,numeric,text), public.inventory_count(jsonb,text), public.inventory_set_min(uuid,uuid,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inventory_adjust(uuid,uuid,numeric,text), public.inventory_transfer(uuid,uuid,uuid,numeric,text), public.inventory_count(jsonb,text), public.inventory_set_min(uuid,uuid,numeric) TO authenticated;

-- Opening balance: one ledger row per existing stock row, equal to its current signed quantity.
INSERT INTO public.inventory_movements(company_id, item_id, location_id, change, reason, note, actor, is_demo)
SELECT s.company_id, s.item_id, s.location_id, s.qty, 'opening', 'Opening balance', NULL, (p.is_demo OR l.is_demo OR c.is_demo)
FROM public.inventory_stock s
JOIN public.price_book_items p ON p.id = s.item_id
JOIN public.inventory_locations l ON l.id = s.location_id
JOIN public.companies c ON c.id = s.company_id
WHERE s.qty <> 0;
