CREATE OR REPLACE FUNCTION public.service_ensure_worker(_company uuid, _user uuid, _name text, _email text, _type worker_type, _actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE wid uuid; emp uuid;
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'forbidden' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = _actor AND company_id = _company) THEN
    RAISE EXCEPTION 'Actor not in company' USING errcode = '42501';
  END IF;
  SELECT id INTO wid FROM workers WHERE company_id = _company AND user_id = _user;
  IF wid IS NOT NULL THEN RETURN wid; END IF;
  SELECT e.id INTO emp FROM employees e WHERE e.company_id = _company AND e.user_id = _user
    AND NOT EXISTS (SELECT 1 FROM workers w WHERE w.company_id = _company AND w.employee_id = e.id);
  PERFORM set_config('fieldwrench.hr_actor', _actor::text, true);
  PERFORM set_config('fieldwrench.hr_reason', 'Account created', true);
  INSERT INTO workers(company_id, user_id, employee_id, full_name, email, worker_type, status)
  VALUES (_company, _user, emp, left(_name, 100), nullif(btrim(_email), ''), _type, 'onboarding') RETURNING id INTO wid;
  RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.service_ensure_worker(uuid, uuid, text, text, worker_type, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_ensure_worker(uuid, uuid, text, text, worker_type, uuid) TO service_role;