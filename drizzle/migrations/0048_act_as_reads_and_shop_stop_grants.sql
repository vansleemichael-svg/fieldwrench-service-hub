-- Platform admins in an active act-as session can pass has_any_role() used by
-- SELECT policies (settings, employees, status codes, etc.). Restrictive company
-- scope and mfa_ok() still limit rows to the acted-as company.
-- Also tighten shop_stops table grants so writes go only through the RPCs.
CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
      OR public.acting_company(_user_id) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.has_any_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid) TO authenticated;

REVOKE ALL ON TABLE public.shop_stops FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.shop_stops TO authenticated;
GRANT ALL ON TABLE public.shop_stops TO service_role;
