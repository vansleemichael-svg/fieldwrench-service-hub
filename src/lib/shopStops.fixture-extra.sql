-- Isolated fw_security_test only; all people/companies come from TEST fixtures.
ALTER TABLE public.employees ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE public.employees ADD COLUMN full_name text;
UPDATE public.employees e SET full_name=p.full_name FROM public.profiles p WHERE p.id=e.user_id;
-- app_settings is created and seeded by the shared fixtures.
-- Mimic Supabase default table grants so 0046's missing REVOKE is visible, then 0048 tightens shop_stops.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
SELECT c.id,g.k,'manage_shop_stops',g.k<>'technician' FROM companies c CROSS JOIN (VALUES('admin'),('supervisor'),('office'),('technician')) g(k);
