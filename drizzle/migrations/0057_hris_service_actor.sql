CREATE OR REPLACE FUNCTION public.hr_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE diff jsonb; act text; why text := nullif(btrim(current_setting('fieldwrench.hr_reason', true)), '');
  who uuid := coalesce(auth.uid(), CASE WHEN auth.uid() IS NULL THEN nullif(current_setting('fieldwrench.hr_actor', true), '')::uuid END);
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Worker not found' USING errcode = '42501';
  END IF;
  IF TG_TABLE_NAME = 'worker_compensation' THEN
    INSERT INTO hr_audit_log(company_id, actor_user_id, worker_id, table_name, action, changed_fields, reason)
    VALUES (NEW.company_id, who, NEW.worker_id, 'worker_compensation', 'create',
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
  VALUES (NEW.company_id, who, NEW.id, 'workers', act, diff, why);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.hr_audit() FROM PUBLIC, anon, authenticated;

-- Server-only: create the linked worker for a new account, recording the admin as actor.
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
  VALUES (_company, _user, emp, left(_name, 100), _email, _type, 'onboarding') RETURNING id INTO wid;
  RETURN wid;
END $$;
REVOKE ALL ON FUNCTION public.service_ensure_worker(uuid, uuid, text, text, worker_type, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_ensure_worker(uuid, uuid, text, text, worker_type, uuid) TO service_role;

-- Server-only: moving a user to Technician promotes a dispatch_office worker to w2_technician.
CREATE OR REPLACE FUNCTION public.service_promote_worker_to_tech(_company uuid, _user uuid, _actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'forbidden' USING errcode = '42501'; END IF;
  PERFORM set_config('fieldwrench.hr_actor', _actor::text, true);
  PERFORM set_config('fieldwrench.hr_reason', 'Group changed', true);
  UPDATE workers SET worker_type = 'w2_technician'
   WHERE company_id = _company AND user_id = _user AND worker_type = 'dispatch_office';
END $$;
REVOKE ALL ON FUNCTION public.service_promote_worker_to_tech(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_promote_worker_to_tech(uuid, uuid, uuid) TO service_role;