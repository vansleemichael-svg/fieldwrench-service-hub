-- Workforce (HRIS) Phase 1: workers, append-only compensation (RPC-only access), HR audit log.
CREATE TYPE public.worker_type AS ENUM ('w2_technician','apprentice_helper','sub_1099','dispatch_office');
CREATE TYPE public.worker_status AS ENUM ('active','onboarding','on_leave','inactive');
CREATE TYPE public.pay_type AS ENUM ('hourly','flat_rate','salary','blended');

CREATE TABLE public.workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT public.current_company_id() REFERENCES public.companies(id),
  user_id uuid,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 100),
  phone text CHECK (phone IS NULL OR length(phone) <= 40),
  email text CHECK (email IS NULL OR length(email) <= 255),
  worker_type public.worker_type NOT NULL DEFAULT 'w2_technician',
  status public.worker_status NOT NULL DEFAULT 'onboarding',
  trades text[] NOT NULL DEFAULT '{}' CHECK (trades <@ ARRAY['hvac','plumbing','electrical','solar']),
  hire_date date,
  termination_date date,
  home_shop text CHECK (home_shop IS NULL OR length(home_shop) <= 100),
  supervisor_id uuid REFERENCES public.workers(id),
  emergency_contact_name text CHECK (emergency_contact_name IS NULL OR length(emergency_contact_name) <= 100),
  emergency_contact_phone text CHECK (emergency_contact_phone IS NULL OR length(emergency_contact_phone) <= 40),
  payroll_ref text CHECK (payroll_ref IS NULL OR length(payroll_ref) <= 100),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT workers_inactive_needs_termination CHECK (status <> 'inactive' OR termination_date IS NOT NULL),
  CONSTRAINT workers_termination_after_hire CHECK (termination_date IS NULL OR hire_date IS NULL OR termination_date >= hire_date),
  CONSTRAINT workers_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id)
);
CREATE UNIQUE INDEX workers_company_employee_key ON public.workers(company_id, employee_id) WHERE employee_id IS NOT NULL;
CREATE UNIQUE INDEX workers_company_user_key ON public.workers(company_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX workers_company_status_idx ON public.workers(company_id, status);
CREATE INDEX workers_supervisor_idx ON public.workers(supervisor_id);
COMMENT ON TABLE public.workers IS 'HR source of truth for people. Never store SSN, bank, full DOB or tax IDs; payroll_ref only.';

CREATE TABLE public.worker_compensation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  worker_id uuid NOT NULL REFERENCES public.workers(id),
  pay_type public.pay_type NOT NULL,
  base_rate numeric(12,2) NOT NULL CHECK (base_rate >= 0),
  pay_notes text CHECK (pay_notes IS NULL OR length(pay_notes) <= 500),
  effective_date date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX worker_compensation_worker_effective_idx ON public.worker_compensation(worker_id, effective_date);

CREATE TABLE public.hr_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  actor_user_id uuid,
  worker_id uuid,
  table_name text NOT NULL CHECK (table_name IN ('workers','worker_compensation')),
  action text NOT NULL CHECK (action IN ('view','create','update','archive')),
  changed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_audit_log_worker_idx ON public.hr_audit_log(company_id, worker_id, created_at DESC);

-- Grants: workers readable/writable through RLS; pay has no client grants at all; audit read-only.
REVOKE ALL ON public.workers, public.worker_compensation, public.hr_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.workers TO authenticated;
GRANT SELECT ON public.hr_audit_log TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.workers TO service_role;
GRANT SELECT, INSERT ON public.worker_compensation, public.hr_audit_log TO service_role;

ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_compensation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "company scope" ON public.workers AS RESTRICTIVE FOR ALL TO authenticated
  USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "mfa required" ON public.workers AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
CREATE POLICY "read workers" ON public.workers FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(),'view_workers') OR public.has_permission(auth.uid(),'manage_workers') OR user_id = auth.uid());
CREATE POLICY "add workers" ON public.workers FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(),'manage_workers'));
CREATE POLICY "edit workers" ON public.workers FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(),'manage_workers')) WITH CHECK (public.has_permission(auth.uid(),'manage_workers'));

CREATE POLICY "company scope" ON public.worker_compensation AS RESTRICTIVE FOR ALL TO authenticated
  USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "mfa required" ON public.worker_compensation AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());

CREATE POLICY "company scope" ON public.hr_audit_log AS RESTRICTIVE FOR ALL TO authenticated
  USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "mfa required" ON public.hr_audit_log AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
CREATE POLICY "read hr audit" ON public.hr_audit_log FOR SELECT TO authenticated
  USING (CASE WHEN table_name = 'worker_compensation'
    THEN public.has_permission(auth.uid(),'view_compensation') AND public.acting_company(auth.uid()) IS NULL
    ELSE public.has_permission(auth.uid(),'manage_workers') END);

-- Integrity: company match, immutability, supervisor same-company and acyclic, linked user/employee in company.
CREATE OR REPLACE FUNCTION public.workers_integrity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur uuid; n int := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = '42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.company_id <> OLD.company_id OR NEW.id <> OLD.id OR NEW.is_demo <> OLD.is_demo OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Worker company and identity cannot change' USING errcode = '42501';
    END IF;
    NEW.updated_at := now();
  END IF;
  IF NEW.supervisor_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM workers WHERE id = NEW.supervisor_id AND company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'Supervisor must be a worker in the same company';
    END IF;
    cur := NEW.supervisor_id;
    WHILE cur IS NOT NULL LOOP
      IF cur = NEW.id THEN RAISE EXCEPTION 'Supervisor chain cannot loop back to this worker'; END IF;
      n := n + 1;
      IF n > 500 THEN RAISE EXCEPTION 'Supervisor chain too deep'; END IF;
      SELECT supervisor_id INTO cur FROM workers WHERE id = cur;
    END LOOP;
  END IF;
  IF NEW.employee_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM employees WHERE id = NEW.employee_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Linked employee must belong to the same company';
  END IF;
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.company_member_ids(NEW.company_id) m WHERE m = NEW.user_id) THEN
    RAISE EXCEPTION 'Linked user must belong to the same company';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workers_integrity BEFORE INSERT OR UPDATE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.workers_integrity();

-- Soft delete only; the single exception is clear_demo_data() removing is_demo rows.
CREATE OR REPLACE FUNCTION public.hr_block_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE demo boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING errcode = '42501'; END IF;
  IF TG_TABLE_NAME = 'workers' THEN demo := OLD.is_demo;
  ELSIF TG_TABLE_NAME = 'worker_compensation' THEN SELECT w.is_demo INTO demo FROM workers w WHERE w.id = OLD.worker_id;
  ELSE demo := false; END IF;
  IF coalesce(current_setting('fieldwrench.hr_demo_clear', true), '') = 'on' AND coalesce(demo, false) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'HR records cannot be deleted; archive instead' USING errcode = '42501';
END $$;
CREATE TRIGGER workers_no_delete BEFORE DELETE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.hr_block_delete();
CREATE TRIGGER worker_compensation_append_only BEFORE UPDATE OR DELETE ON public.worker_compensation FOR EACH ROW EXECUTE FUNCTION public.hr_block_delete();
CREATE TRIGGER hr_audit_log_append_only BEFORE UPDATE OR DELETE ON public.hr_audit_log FOR EACH ROW EXECUTE FUNCTION public.hr_block_delete();

-- One-way sync of name/phone/email to the linked dispatch employee (same company only).
CREATE OR REPLACE FUNCTION public.workers_sync_employee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = '42501';
  END IF;
  IF NEW.employee_id IS NOT NULL THEN
    UPDATE employees SET full_name = NEW.full_name, phone = NEW.phone, email = NEW.email
     WHERE id = NEW.employee_id AND company_id = NEW.company_id
       AND (full_name, phone, email) IS DISTINCT FROM (NEW.full_name, NEW.phone, NEW.email);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workers_sync_employee AFTER INSERT OR UPDATE OF full_name, phone, email, employee_id ON public.workers
  FOR EACH ROW EXECUTE FUNCTION public.workers_sync_employee();

-- HR audit: create/update/archive on workers (old/new per changed field), create on compensation.
CREATE OR REPLACE FUNCTION public.hr_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE diff jsonb; act text; why text := nullif(btrim(current_setting('fieldwrench.hr_reason', true)), '');
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = '42501';
  END IF;
  IF TG_TABLE_NAME = 'worker_compensation' THEN
    INSERT INTO hr_audit_log(company_id, actor_user_id, worker_id, table_name, action, changed_fields, reason)
    VALUES (NEW.company_id, auth.uid(), NEW.worker_id, 'worker_compensation', 'create',
      jsonb_build_object('pay_type', NEW.pay_type, 'base_rate', NEW.base_rate, 'pay_notes', NEW.pay_notes, 'effective_date', NEW.effective_date),
      NEW.reason);
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    act := 'create';
    diff := to_jsonb(NEW) - 'company_id' - 'created_at' - 'updated_at';
  ELSE
    SELECT jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)) INTO diff
      FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
     WHERE n.value IS DISTINCT FROM o.value AND n.key <> 'updated_at';
    IF diff IS NULL THEN RETURN NEW; END IF;
    act := CASE WHEN OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN 'archive' ELSE 'update' END;
  END IF;
  INSERT INTO hr_audit_log(company_id, actor_user_id, worker_id, table_name, action, changed_fields, reason)
  VALUES (NEW.company_id, auth.uid(), NEW.id, 'workers', act, diff, why);
  RETURN NEW;
END $$;
CREATE TRIGGER workers_hr_audit AFTER INSERT OR UPDATE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.hr_audit();
CREATE TRIGGER worker_compensation_hr_audit AFTER INSERT ON public.worker_compensation FOR EACH ROW EXECUTE FUNCTION public.hr_audit();

-- Pay read: only view_compensation outside act-as; writes the view audit in the same call.
CREATE OR REPLACE FUNCTION public.get_worker_compensation(_worker uuid) RETURNS SETOF public.worker_compensation
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.current_company_id();
BEGIN
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required' USING errcode = '42501'; END IF;
  IF cid IS NULL OR NOT EXISTS (SELECT 1 FROM workers WHERE id = _worker AND company_id = cid) THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = 'P0002';
  END IF;
  IF NOT public.has_permission(auth.uid(), 'view_compensation') OR public.acting_company(auth.uid()) IS NOT NULL THEN RETURN; END IF;
  INSERT INTO hr_audit_log(company_id, actor_user_id, worker_id, table_name, action) VALUES (cid, auth.uid(), _worker, 'worker_compensation', 'view');
  RETURN QUERY SELECT * FROM worker_compensation WHERE worker_id = _worker AND company_id = cid ORDER BY effective_date DESC, created_at DESC;
END $$;

-- Pay write: append a new effective-dated row; manage_compensation outside act-as; reason required.
CREATE OR REPLACE FUNCTION public.set_worker_compensation(_worker uuid, _pay_type public.pay_type, _base_rate numeric, _effective_date date, _reason text, _pay_notes text DEFAULT NULL)
RETURNS public.worker_compensation LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.current_company_id(); r worker_compensation;
BEGIN
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required' USING errcode = '42501'; END IF;
  IF cid IS NULL OR NOT EXISTS (SELECT 1 FROM workers WHERE id = _worker AND company_id = cid) THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = 'P0002';
  END IF;
  IF NOT public.has_permission(auth.uid(), 'manage_compensation') OR public.acting_company(auth.uid()) IS NOT NULL THEN
    RAISE EXCEPTION 'You do not have permission to change pay' USING errcode = '42501';
  END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  IF _base_rate IS NULL OR _base_rate < 0 THEN RAISE EXCEPTION 'Rate must be zero or more'; END IF;
  IF _effective_date IS NULL THEN RAISE EXCEPTION 'Effective date is required'; END IF;
  INSERT INTO worker_compensation(company_id, worker_id, pay_type, base_rate, pay_notes, effective_date, reason, created_by)
  VALUES (cid, _worker, _pay_type, _base_rate, nullif(btrim(_pay_notes), ''), _effective_date, btrim(_reason), auth.uid())
  RETURNING * INTO r;
  RETURN r;
END $$;

-- Demo cleanup: demo pay and demo workers before demo employees.
CREATE OR REPLACE FUNCTION public.clear_demo_data() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.current_company_id();
BEGIN
  IF cid IS NULL OR NOT public.has_permission(auth.uid(),'delete_records') OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'forbidden'; END IF;
  PERFORM public.write_audit('clear_demo_data', null, null, '{}'::jsonb);
  PERFORM set_config('fieldwrench.hr_demo_clear', 'on', true);
  DELETE FROM worker_compensation c USING workers w WHERE w.id = c.worker_id AND w.is_demo AND w.company_id = cid AND c.company_id = cid;
  UPDATE workers SET supervisor_id = NULL WHERE company_id = cid AND NOT is_demo AND supervisor_id IN (SELECT id FROM workers WHERE is_demo AND company_id = cid);
  DELETE FROM workers WHERE is_demo AND company_id = cid;
  PERFORM set_config('fieldwrench.hr_demo_clear', '', true);
  DELETE FROM work_orders WHERE is_demo AND company_id = cid;
  DELETE FROM customers WHERE is_demo AND company_id = cid;
  DELETE FROM inventory_locations WHERE is_demo AND company_id = cid;
  DELETE FROM employees WHERE is_demo AND company_id = cid;
  DELETE FROM job_groups WHERE is_demo AND company_id = cid;
  DELETE FROM price_book_items WHERE is_demo AND company_id = cid;
  DELETE FROM price_levels WHERE is_demo AND company_id = cid;
END $$;

REVOKE EXECUTE ON FUNCTION public.workers_integrity(), public.hr_block_delete(), public.workers_sync_employee(), public.hr_audit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_worker_compensation(uuid), public.set_worker_compensation(uuid, public.pay_type, numeric, date, text, text), public.clear_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_worker_compensation(uuid), public.set_worker_compensation(uuid, public.pay_type, numeric, date, text, text), public.clear_demo_data() TO authenticated;