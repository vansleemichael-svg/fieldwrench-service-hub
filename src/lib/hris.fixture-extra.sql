-- Extra shape/rows for the isolated Workforce (HRIS) suite (fw_security_test only; fictional TEST data).
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS full_name text, ADD COLUMN IF NOT EXISTS phone text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.inventory_locations ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.price_book_items ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.customers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, is_demo boolean DEFAULT false);
CREATE TABLE IF NOT EXISTS public.job_groups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, is_demo boolean DEFAULT false);
CREATE TABLE IF NOT EXISTS public.price_levels(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, is_demo boolean DEFAULT false);
CREATE OR REPLACE FUNCTION public.write_audit(_action text, _entity text, _entity_id text, _details jsonb) RETURNS void LANGUAGE sql AS $$ SELECT $$;
UPDATE public.employees SET full_name = 'TEST Emp ' || right(id::text, 3);
INSERT INTO public.employees(id,user_id,company_id,full_name,is_demo) VALUES
 ('00000000-0000-0000-0000-000000000102',NULL,'00000000-0000-0000-0000-000000000001','TEST Demo Emp',true);
INSERT INTO public.companies(id,name) VALUES ('00000000-0000-0000-0000-000000000003','TEST Gamma');
INSERT INTO public.profiles(id,company_id,full_name,email) VALUES ('00000000-0000-0000-0000-000000000030','00000000-0000-0000-0000-000000000003','TEST Admin C','admin-c@example.test');
INSERT INTO public.user_roles(user_id,company_id,role) VALUES ('00000000-0000-0000-0000-000000000030','00000000-0000-0000-0000-000000000003','admin');
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000000030','admin-c@example.test');
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
 SELECT c.id,g.k,p.p,
   CASE WHEN g.k='admin' THEN true WHEN p.p='view_workers' THEN g.k IN ('office','supervisor') ELSE false END
 FROM companies c CROSS JOIN (VALUES('admin'),('office'),('supervisor'),('technician')) g(k)
 CROSS JOIN (VALUES('view_workers'),('manage_workers'),('view_compensation'),('manage_compensation')) p(p);
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
 SELECT c.id,g.k,'delete_records',g.k='admin' FROM companies c CROSS JOIN (VALUES('admin'),('office'),('supervisor'),('technician')) g(k);
