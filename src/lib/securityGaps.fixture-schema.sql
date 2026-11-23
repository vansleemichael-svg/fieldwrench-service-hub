-- Reduced table shape for isolated PostgreSQL tests. Functions/policies below
-- are captured from the real pre-0044 database, not mocked guard implementations.
SET check_function_bodies = off;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(auth.jwt()->>'sub', '')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, invited_at timestamptz, last_sign_in_at timestamptz);
CREATE TABLE auth.mfa_factors(user_id uuid, status text);
CREATE TYPE public.wo_status AS ENUM ('unscheduled','scheduled','dispatched','en_route','in_progress','on_hold','completed','invoiced','cancelled');
CREATE TYPE public.app_role AS ENUM ('owner','admin','office','technician');
CREATE TYPE public.pb_category AS ENUM ('labor','service_call','material','motor','other');
CREATE TABLE public.companies(id uuid PRIMARY KEY, name text, slug text, plan text DEFAULT 'Standard', status text DEFAULT 'active', is_demo boolean DEFAULT false, created_at timestamptz DEFAULT now(), archived_at timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY, company_id uuid, full_name text, email text, username text);
CREATE UNIQUE INDEX profiles_username_lower_key ON public.profiles(lower(username)) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX profiles_company_username_key ON public.profiles(company_id,lower(username)) WHERE username IS NOT NULL;
CREATE TABLE public.user_roles(user_id uuid, company_id uuid, role public.app_role, preset text);
CREATE TABLE public.user_permission_overrides(user_id uuid, company_id uuid, permission text, allowed boolean);
CREATE TABLE public.role_permissions(company_id uuid, group_key text, permission text, allowed boolean);
CREATE TABLE public.employees(id uuid PRIMARY KEY, user_id uuid, company_id uuid);
CREATE TABLE public.platform_admins(user_id uuid PRIMARY KEY);
CREATE TABLE public.platform_sessions(id uuid DEFAULT gen_random_uuid(), user_id uuid, company_id uuid, started_at timestamptz DEFAULT now(), ended_at timestamptz, expires_at timestamptz);
CREATE TABLE public.platform_audit_log(id uuid DEFAULT gen_random_uuid(), company_id uuid, actor uuid, created_at timestamptz DEFAULT now(), action text, details jsonb);
CREATE TABLE public.audit_log(id uuid DEFAULT gen_random_uuid(), company_id uuid, actor uuid, created_at timestamptz DEFAULT now(), action text, entity text, entity_id text, details jsonb);
CREATE TABLE public.work_orders(id uuid PRIMARY KEY, company_id uuid, status public.wo_status DEFAULT 'scheduled', created_at timestamptz DEFAULT now());
CREATE TABLE public.work_order_assignments(id uuid DEFAULT gen_random_uuid(), company_id uuid, work_order_id uuid, employee_id uuid);
CREATE TABLE public.crew_members(company_id uuid, crew_id uuid, employee_id uuid);
CREATE TABLE public.work_order_activity(company_id uuid, actor uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.time_clock_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, user_id uuid DEFAULT auth.uid(), employee_id uuid, kind text DEFAULT 'work', started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz, created_at timestamptz DEFAULT now());
CREATE TABLE public.payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, work_order_id uuid REFERENCES work_orders(id), amount numeric NOT NULL, applied_by uuid DEFAULT auth.uid());
CREATE TABLE public.time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, work_order_id uuid REFERENCES work_orders(id), user_id uuid DEFAULT auth.uid(), clock_in timestamptz NOT NULL, clock_out timestamptz);
CREATE TABLE public.work_order_line_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, work_order_id uuid REFERENCES work_orders(id), added_by uuid DEFAULT auth.uid(), qty numeric NOT NULL, unit_price numeric NOT NULL, line_type text DEFAULT 'material', price_book_item_id uuid, inventory_location_id uuid);
CREATE TABLE public.price_book_items(id uuid PRIMARY KEY, company_id uuid, on_hand numeric);
CREATE TABLE public.inventory_locations(id uuid PRIMARY KEY, company_id uuid, kind text, employee_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.inventory_stock(company_id uuid, item_id uuid, location_id uuid, qty numeric, PRIMARY KEY(item_id,location_id));
CREATE TABLE public.app_settings(company_id uuid PRIMARY KEY, time_zone text NOT NULL);
CREATE TABLE public.status_codes(id uuid PRIMARY KEY, company_id uuid NOT NULL, name text);
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
-- Enable RLS on every fixture table; permissions without policies confer no access.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  END LOOP;
END $$;