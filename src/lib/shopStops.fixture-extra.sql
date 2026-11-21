-- Isolated fw_security_test only; all people/companies come from TEST fixtures.
ALTER TABLE public.employees ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE public.employees ADD COLUMN full_name text;
UPDATE public.employees e SET full_name=p.full_name FROM public.profiles p WHERE p.id=e.user_id;
CREATE TABLE public.app_settings(company_id uuid PRIMARY KEY, time_zone text NOT NULL);
INSERT INTO public.app_settings SELECT id,'America/New_York' FROM public.companies;
CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
SELECT c.id,g.k,'manage_shop_stops',g.k<>'technician' FROM companies c CROSS JOIN (VALUES('admin'),('supervisor'),('office'),('technician')) g(k);