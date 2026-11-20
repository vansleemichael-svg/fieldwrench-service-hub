CREATE OR REPLACE FUNCTION public.set_job_assistant(_wo uuid,_slot integer,_employee uuid DEFAULT NULL,_expected_updated_at timestamptz DEFAULT NULL) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; a public.work_order_assignments%rowtype; BEGIN
 IF NOT public.is_staff(auth.uid()) OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF _slot NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Invalid assistant slot'; END IF;
 SELECT * INTO w FROM public.work_orders WHERE id=_wo FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Job not accessible'; END IF;
 IF _expected_updated_at IS NULL OR w.updated_at IS DISTINCT FROM _expected_updated_at THEN RAISE EXCEPTION 'Job changed; refresh and try again'; END IF;
 SELECT * INTO a FROM public.work_order_assignments WHERE work_order_id=_wo AND NOT is_lead AND slot=_slot LIMIT 1;
 IF a.employee_id IS NOT DISTINCT FROM _employee THEN RETURN; END IF;
 IF a.id IS NOT NULL THEN DELETE FROM public.work_order_assignments WHERE id=a.id; END IF;
 IF _employee IS NOT NULL THEN INSERT INTO public.work_order_assignments(work_order_id,employee_id,is_lead,slot,role_id,labor_type_id) VALUES(_wo,_employee,false,_slot,a.role_id,a.labor_type_id); END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_job_assistant(uuid,integer,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_job_assistant(uuid,integer,uuid,timestamptz) TO authenticated;