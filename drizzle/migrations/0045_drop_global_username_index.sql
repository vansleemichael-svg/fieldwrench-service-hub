DO $verify$
DECLARE def text;
BEGIN
  SELECT pg_get_indexdef(i.indexrelid) INTO def FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.profiles_company_username_key') AND i.indisunique AND i.indisvalid
      AND i.indrelid = 'public.profiles'::regclass;
  IF def IS NULL OR position('(company_id, lower(username))' IN def) = 0 THEN
    RAISE EXCEPTION 'Valid per-company username uniqueness index is required';
  END IF;
END $verify$;
DROP INDEX IF EXISTS public.profiles_username_lower_key;