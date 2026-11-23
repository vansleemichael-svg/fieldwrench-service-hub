-- Status/archive changes need a reason (recorded by hr_audit via fieldwrench.hr_reason).
CREATE OR REPLACE FUNCTION public.workers_require_reason() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.archived_at IS DISTINCT FROM OLD.archived_at)
     AND nullif(btrim(coalesce(current_setting('fieldwrench.hr_reason', true), '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason is required to change status or archive a worker' USING errcode = '22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.workers_require_reason() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER workers_require_reason BEFORE UPDATE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.workers_require_reason();

-- Invoker-rights save so RLS (company scope, mfa, manage_workers) still applies; only adds the reason.
CREATE OR REPLACE FUNCTION public.save_worker(_worker uuid, _changes jsonb, _reason text DEFAULT NULL)
RETURNS public.workers LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r workers;
BEGIN
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required' USING errcode = '42501'; END IF;
  IF _reason IS NOT NULL AND length(btrim(_reason)) > 500 THEN RAISE EXCEPTION 'Reason too long'; END IF;
  PERFORM set_config('fieldwrench.hr_reason', coalesce(btrim(_reason), ''), true);
  UPDATE workers w SET
    full_name = CASE WHEN _changes ? 'full_name' THEN _changes->>'full_name' ELSE w.full_name END,
    phone = CASE WHEN _changes ? 'phone' THEN _changes->>'phone' ELSE w.phone END,
    email = CASE WHEN _changes ? 'email' THEN _changes->>'email' ELSE w.email END,
    worker_type = CASE WHEN _changes ? 'worker_type' THEN (_changes->>'worker_type')::worker_type ELSE w.worker_type END,
    status = CASE WHEN _changes ? 'status' THEN (_changes->>'status')::worker_status ELSE w.status END,
    trades = CASE WHEN _changes ? 'trades' THEN ARRAY(SELECT jsonb_array_elements_text(_changes->'trades')) ELSE w.trades END,
    hire_date = CASE WHEN _changes ? 'hire_date' THEN (_changes->>'hire_date')::date ELSE w.hire_date END,
    termination_date = CASE WHEN _changes ? 'termination_date' THEN (_changes->>'termination_date')::date ELSE w.termination_date END,
    home_shop = CASE WHEN _changes ? 'home_shop' THEN _changes->>'home_shop' ELSE w.home_shop END,
    supervisor_id = CASE WHEN _changes ? 'supervisor_id' THEN (_changes->>'supervisor_id')::uuid ELSE w.supervisor_id END,
    emergency_contact_name = CASE WHEN _changes ? 'emergency_contact_name' THEN _changes->>'emergency_contact_name' ELSE w.emergency_contact_name END,
    emergency_contact_phone = CASE WHEN _changes ? 'emergency_contact_phone' THEN _changes->>'emergency_contact_phone' ELSE w.emergency_contact_phone END,
    payroll_ref = CASE WHEN _changes ? 'payroll_ref' THEN _changes->>'payroll_ref' ELSE w.payroll_ref END,
    employee_id = CASE WHEN _changes ? 'employee_id' THEN (_changes->>'employee_id')::uuid ELSE w.employee_id END,
    archived_at = CASE WHEN _changes ? 'archived' THEN CASE WHEN (_changes->>'archived')::boolean THEN coalesce(w.archived_at, now()) ELSE NULL END ELSE w.archived_at END
  WHERE w.id = _worker
  RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Worker not found' USING errcode = 'P0002'; END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.save_worker(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_worker(uuid, jsonb, text) TO authenticated;

-- Backfill: one worker per active non-demo employee without a worker yet.
SELECT set_config('fieldwrench.hr_reason', 'Backfill from employees', true);
INSERT INTO public.workers (company_id, employee_id, user_id, full_name, phone, email, worker_type, status)
SELECT e.company_id, e.id,
  CASE WHEN e.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.company_member_ids(e.company_id) m WHERE m = e.user_id)
        AND NOT EXISTS (SELECT 1 FROM public.workers w2 WHERE w2.company_id = e.company_id AND w2.user_id = e.user_id)
       THEN e.user_id END,
  left(btrim(e.full_name), 100), left(e.phone, 40), left(e.email, 255),
  CASE WHEN e.user_id IS NULL OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = e.user_id AND r.role = 'technician')
       THEN 'w2_technician'::public.worker_type ELSE 'dispatch_office'::public.worker_type END,
  'active'
FROM public.employees e
WHERE e.active AND NOT e.is_demo AND length(btrim(e.full_name)) > 0
  AND NOT EXISTS (SELECT 1 FROM public.workers w WHERE w.company_id = e.company_id AND w.employee_id = e.id);