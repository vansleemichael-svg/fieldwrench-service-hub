CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;
REVOKE EXECUTE ON FUNCTION public.has_any_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid) TO authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies
           WHERE schemaname='public' AND cmd='SELECT' AND qual='true'
             AND tablename IN ('app_settings','assistant_roles','crew_members','crews','employees','inventory_locations','inventory_stock','job_group_line_items','job_groups','labor_types','payment_references','price_book_items','price_level_prices','price_levels','project_managers','status_codes','summaries','tax_codes','udf_definitions')
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.has_any_role(auth.uid()))', r.policyname, r.tablename);
  END LOOP;
END $$;