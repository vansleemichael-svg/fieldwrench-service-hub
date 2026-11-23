-- Workforce sample data: fictional HVAC/plumbing crew, only for a company with no workers, on explicit request.
CREATE OR REPLACE FUNCTION public.seed_sample_workers() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := public.current_company_id(); lead uuid := gen_random_uuid(); plead uuid := gen_random_uuid(); ofc uuid := gen_random_uuid(); n int; acting boolean;
BEGIN
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required' USING errcode = '42501'; END IF;
  IF cid IS NULL OR NOT public.has_permission(auth.uid(), 'manage_workers') THEN RAISE EXCEPTION 'forbidden' USING errcode = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM workers WHERE company_id = cid) THEN RAISE EXCEPTION 'Sample workers can only be added to an empty workforce'; END IF;
  acting := public.acting_company(auth.uid()) IS NOT NULL;
  PERFORM set_config('fieldwrench.hr_reason', 'Sample workers', true);
  INSERT INTO workers(id, company_id, full_name, phone, email, worker_type, status, trades, hire_date, termination_date, home_shop, supervisor_id, emergency_contact_name, emergency_contact_phone, is_demo) VALUES
   (ofc,   cid, 'TEST Dana Whitfield',   '555-0100', 'dana.w@example.test',   'dispatch_office',  'active',     '{}',                 '2016-03-14', NULL, 'Main Shop',  NULL, 'TEST Sam Whitfield', '555-0190', true);
  INSERT INTO workers(id, company_id, full_name, phone, email, worker_type, status, trades, hire_date, termination_date, home_shop, supervisor_id, emergency_contact_name, emergency_contact_phone, is_demo) VALUES
   (lead,  cid, 'TEST Marcus Bell',      '555-0101', 'marcus.b@example.test', 'w2_technician',    'active',     '{hvac}',             '2015-06-01', NULL, 'Main Shop',  ofc,  'TEST Rita Bell',     '555-0191', true),
   (plead, cid, 'TEST Elena Ruiz',       '555-0102', 'elena.r@example.test',  'w2_technician',    'active',     '{plumbing}',         '2017-09-18', NULL, 'North Shop', ofc,  'TEST Luis Ruiz',     '555-0192', true);
  INSERT INTO workers(company_id, full_name, phone, email, worker_type, status, trades, hire_date, termination_date, home_shop, supervisor_id, is_demo) VALUES
   (cid, 'TEST Jordan Pike',     '555-0103', 'jordan.p@example.test', 'w2_technician',     'active',     '{hvac,electrical}', '2019-04-08', NULL,         'Main Shop',  lead,  true),
   (cid, 'TEST Priya Nair',      '555-0104', 'priya.n@example.test',  'w2_technician',     'on_leave',   '{hvac}',            '2020-01-13', NULL,         'Main Shop',  lead,  true),
   (cid, 'TEST Caleb Moore',     '555-0105', NULL,                    'apprentice_helper', 'active',     '{hvac}',            '2024-05-20', NULL,         'Main Shop',  lead,  true),
   (cid, 'TEST Tyrese Grant',    '555-0106', NULL,                    'apprentice_helper', 'onboarding', '{plumbing}',        '2026-11-02', NULL,         'North Shop', plead, true),
   (cid, 'TEST Owen Fitch',      '555-0107', 'owen.f@example.test',   'w2_technician',     'active',     '{plumbing}',        '2018-07-23', NULL,         'North Shop', plead, true),
   (cid, 'TEST Brightline Solar (Kim Tran)', '555-0108', 'kim@example.test', 'sub_1099',   'active',     '{solar,electrical}', '2022-02-01', NULL,        'North Shop', NULL,  true),
   (cid, 'TEST Ace Duct Co. (Ray Holt)',     '555-0109', 'ray@example.test', 'sub_1099',   'active',     '{hvac}',            '2021-10-11', NULL,         'Main Shop',  NULL,  true),
   (cid, 'TEST Mia Castillo',    '555-0110', 'mia.c@example.test',    'dispatch_office',   'active',     '{}',                '2023-03-06', NULL,         'North Shop', ofc,   true),
   (cid, 'TEST Grant Ellison',   '555-0111', NULL,                    'w2_technician',     'inactive',   '{electrical}',      '2019-08-12', '2025-12-19', 'Main Shop',  lead,  true);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF NOT acting THEN
    INSERT INTO worker_compensation(company_id, worker_id, pay_type, base_rate, effective_date, reason, created_by)
    SELECT cid, w.id,
      (CASE w.worker_type WHEN 'sub_1099' THEN 'flat_rate' WHEN 'dispatch_office' THEN 'salary' ELSE 'hourly' END)::pay_type,
      CASE w.worker_type WHEN 'sub_1099' THEN 185 WHEN 'dispatch_office' THEN 52000 WHEN 'apprentice_helper' THEN 19.5 ELSE 34 END,
      coalesce(w.hire_date, current_date), 'Sample workers', auth.uid()
    FROM workers w WHERE w.company_id = cid AND w.is_demo;
  END IF;
  RETURN n + 3;
END $$;
REVOKE EXECUTE ON FUNCTION public.seed_sample_workers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_sample_workers() TO authenticated;