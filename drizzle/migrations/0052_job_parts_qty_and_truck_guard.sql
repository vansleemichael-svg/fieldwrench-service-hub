-- Close two job-parts stock holes found in review of 0049:
-- 1) a stocked part line with zero or negative quantity would add stock to a truck;
-- 2) a technician could point a part line at another technician's truck.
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
    -- Stock parts need a positive quantity; a negative one would add stock outside the manager-only adjust.
    IF NEW.qty IS NULL OR NEW.qty <= 0 THEN RAISE EXCEPTION 'Part quantity must be greater than zero'; END IF;
    -- Technicians may take parts only from their own truck or a warehouse.
    IF NEW.inventory_location_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.inventory_location_id IS DISTINCT FROM OLD.inventory_location_id)
       AND public.user_group(auth.uid()) IS NOT DISTINCT FROM 'technician'
       AND NOT EXISTS (SELECT 1 FROM inventory_locations
                       WHERE id = NEW.inventory_location_id AND company_id = cid
                         AND (kind = 'warehouse' OR (kind = 'truck' AND employee_id = public.current_employee_id()))) THEN
      RAISE EXCEPTION 'Technicians can use parts only from their own truck or a warehouse';
    END IF;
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
REVOKE ALL ON FUNCTION public.apply_line_inventory() FROM PUBLIC, anon, authenticated;
