CREATE OR REPLACE FUNCTION public.mfa_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = auth.uid() AND status = 'verified')
$$;
REVOKE EXECUTE ON FUNCTION public.mfa_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_ok() TO authenticated;

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "require 2fa when enrolled" ON public.%I', t.relname);
    EXECUTE format('CREATE POLICY "require 2fa when enrolled" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_ok()) WITH CHECK (public.mfa_ok())', t.relname);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "field-media require 2fa when enrolled" ON storage.objects;
CREATE POLICY "field-media require 2fa when enrolled" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id <> 'field-media' OR public.mfa_ok())
  WITH CHECK (bucket_id <> 'field-media' OR public.mfa_ok());