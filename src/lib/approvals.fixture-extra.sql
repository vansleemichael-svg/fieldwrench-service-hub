-- Extra shape/rows for the isolated discount & refund approval suite (fw_security_test only; fictional TEST data).
CREATE TABLE IF NOT EXISTS public.invoices(id uuid PRIMARY KEY, company_id uuid, work_order_id uuid REFERENCES work_orders(id), total numeric DEFAULT 0, subtotal numeric DEFAULT 0);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS ref_number text;
ALTER TABLE public.work_order_line_items ADD COLUMN IF NOT EXISTS taxable boolean DEFAULT true, ADD COLUMN IF NOT EXISTS notes text;
INSERT INTO public.invoices(id,company_id,work_order_id) VALUES
 ('00000000-0000-0000-0000-000000000700','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000300'),
 ('00000000-0000-0000-0000-000000000710','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000302');
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
 SELECT c.id,g.k,p.p,g.k IN ('admin','supervisor')
 FROM companies c CROSS JOIN (VALUES('admin'),('office'),('supervisor'),('technician')) g(k) CROSS JOIN (VALUES('approve_discounts'),('approve_refunds')) p(p);
