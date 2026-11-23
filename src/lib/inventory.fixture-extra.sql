-- Extra columns/rows for the isolated Parts & Inventory suite (fw_security_test only; fictional TEST data).
ALTER TABLE public.price_book_items ADD COLUMN category public.pb_category DEFAULT 'material', ADD COLUMN name text, ADD COLUMN description text,
  ADD COLUMN part_number text, ADD COLUMN unit text DEFAULT 'ea', ADD COLUMN cost numeric NOT NULL DEFAULT 0, ADD COLUMN price numeric NOT NULL DEFAULT 0,
  ADD COLUMN tier_prices numeric[], ADD COLUMN taxable boolean DEFAULT true, ADD COLUMN active boolean DEFAULT true, ADD COLUMN is_demo boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE public.inventory_locations ADD COLUMN name text, ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE public.work_order_line_items ADD COLUMN unit_cost numeric NOT NULL DEFAULT 0, ADD COLUMN description text;
ALTER TABLE public.inventory_stock ALTER COLUMN qty SET DEFAULT 0;
UPDATE public.price_book_items SET name='TEST Filter', part_number='T-FLT', cost=4, price=12;
UPDATE public.inventory_locations SET name='TEST Truck A';
INSERT INTO public.inventory_locations(id,company_id,kind,employee_id,name) VALUES
 ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000001','warehouse',NULL,'TEST Warehouse A'),
 ('00000000-0000-0000-0000-000000000502','00000000-0000-0000-0000-000000000001','truck','00000000-0000-0000-0000-000000000101','TEST Truck A2'),
 ('00000000-0000-0000-0000-000000000510','00000000-0000-0000-0000-000000000002','warehouse',NULL,'TEST Warehouse B');
INSERT INTO public.price_book_items(id,company_id,on_hand,name,part_number,cost,price) VALUES
 ('00000000-0000-0000-0000-000000000601','00000000-0000-0000-0000-000000000001',0,'TEST Belt','T-BLT',7,20),
 ('00000000-0000-0000-0000-000000000610','00000000-0000-0000-0000-000000000002',0,'TEST Beta Part','T-BETA',3,9);
INSERT INTO public.inventory_stock(company_id,item_id,location_id,qty) VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000600','00000000-0000-0000-0000-000000000502',5);
UPDATE public.price_book_items SET on_hand=15 WHERE id='00000000-0000-0000-0000-000000000600';
INSERT INTO public.role_permissions(company_id,group_key,permission,allowed)
 SELECT c.id, g.k, p.p, CASE WHEN p.p='manage_inventory' THEN g.k IN ('admin','parts') ELSE g.k IN ('admin','supervisor') END
 FROM companies c CROSS JOIN (VALUES('admin'),('office'),('supervisor'),('technician'),('parts')) g(k) CROSS JOIN (VALUES('manage_inventory'),('view_profit')) p(p);
INSERT INTO public.profiles(id,company_id,full_name,email) VALUES ('00000000-0000-0000-0000-000000000016','00000000-0000-0000-0000-000000000001','TEST Parts A','parts@example.test');
INSERT INTO public.user_roles(user_id,company_id,role,preset) VALUES ('00000000-0000-0000-0000-000000000016','00000000-0000-0000-0000-000000000001','office','parts');
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000000016','parts@example.test');
-- Mirror the pre-0051 live constraints (NOT VALID so the TEST parts rows above load) so 0051 can replace them.
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_group_key_check CHECK (group_key = ANY (ARRAY['admin','supervisor','office','technician'])) NOT VALID;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_preset_check CHECK (preset = 'supervisor') NOT VALID;
