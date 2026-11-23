-- Parts & Inventory Phase 1: technicians read stock only for their own truck and warehouses,
-- and read the parts catalog only through parts_catalog(), which hides cost without view_profit.

DROP POLICY IF EXISTS "read price book" ON public.price_book_items;
CREATE POLICY "read price book" ON public.price_book_items FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid()) AND public.user_group(auth.uid()) IS DISTINCT FROM 'technician');

DROP POLICY IF EXISTS "read inventory_stock" ON public.inventory_stock;
CREATE POLICY "read inventory_stock" ON public.inventory_stock FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid()) AND (
    public.user_group(auth.uid()) IS DISTINCT FROM 'technician'
    OR location_id IN (SELECT l.id FROM public.inventory_locations l
                       WHERE l.kind = 'warehouse' OR (l.kind = 'truck' AND l.employee_id = public.current_employee_id()))));

CREATE OR REPLACE FUNCTION public.parts_catalog()
RETURNS TABLE(id uuid, category public.pb_category, name text, description text, part_number text, unit text,
              cost numeric, price numeric, taxable boolean, active boolean, on_hand numeric, is_demo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.category, p.name, p.description, p.part_number, p.unit,
         CASE WHEN public.has_permission(auth.uid(), 'view_profit') THEN p.cost END,
         p.price, p.taxable, p.active, p.on_hand, p.is_demo
  FROM public.price_book_items p
  WHERE p.company_id = public.current_company_id()
    AND public.has_any_role(auth.uid())
    AND public.mfa_ok()
$$;
REVOKE ALL ON FUNCTION public.parts_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parts_catalog() TO authenticated;
