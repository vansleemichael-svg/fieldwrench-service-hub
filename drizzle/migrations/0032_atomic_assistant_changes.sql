CREATE OR REPLACE FUNCTION public.set_job_assistant(_wo uuid,_slot integer,_employee uuid,_expected_updated_at timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; a public.work_order_assignments%rowtype; BEGIN
 IF NOT public.is_staff(auth.uid()) OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF _slot NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Invalid assistant slot'; END IF;
 SELECT * INTO w FROM public.work_orders WHERE id=_wo FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Job not accessible'; END IF;
 IF w.updated_at IS DISTINCT FROM _expected_updated_at THEN RAISE EXCEPTION 'Job changed; refresh and try again'; END IF;
 SELECT * INTO a FROM public.work_order_assignments WHERE work_order_id=_wo AND NOT is_lead AND slot=_slot LIMIT 1;
 IF a.employee_id IS NOT DISTINCT FROM _employee THEN RETURN; END IF;
 IF a.id IS NOT NULL THEN DELETE FROM public.work_order_assignments WHERE id=a.id; END IF;
 IF _employee IS NOT NULL THEN INSERT INTO public.work_order_assignments(work_order_id,employee_id,is_lead,slot,role_id,labor_type_id) VALUES(_wo,_employee,false,_slot,a.role_id,a.labor_type_id); END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_job_assistant(uuid,integer,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_job_assistant(uuid,integer,uuid,timestamptz) TO authenticated;
CREATE OR REPLACE FUNCTION public.validate_tech_checkout() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE req text[]; missing boolean:=false; BEGIN
 IF NEW.actual_end IS NOT DISTINCT FROM OLD.actual_end OR NEW.actual_end IS NULL OR public.is_staff(auth.uid()) THEN RETURN NEW; END IF;
 SELECT required_fields INTO req FROM public.job_groups WHERE id=NEW.job_group_id;
 req:=coalesce(req,ARRAY['completion_notes']::text[]);
 missing:=('description'=ANY(req) AND coalesce(trim(NEW.description),'')='') OR ('completion_notes'=ANY(req) AND coalesce(trim(NEW.completion_notes),'')='') OR ('status_code'=ANY(req) AND NEW.status_code_id IS NULL) OR ('signature'=ANY(req) AND NEW.signature_path IS NULL) OR ('equipment'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_equipment WHERE work_order_id=NEW.id)) OR ('line_items'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_line_items WHERE work_order_id=NEW.id)) OR ('photo'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_photos WHERE work_order_id=NEW.id)) OR ('checklist'=ANY(req) AND EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.checklist) x WHERE NOT coalesce((x->>'done')::boolean,false)));
 IF missing THEN RAISE EXCEPTION 'Complete the required technician fields before checking out'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_tech_checkout() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER validate_tech_checkout BEFORE UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.validate_tech_checkout();