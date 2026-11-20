CREATE OR REPLACE FUNCTION public.validate_tech_checkout() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE req text[]; missing boolean:=false; BEGIN
 IF public.is_staff(auth.uid()) OR NOT ((NEW.actual_end IS DISTINCT FROM OLD.actual_end AND NEW.actual_end IS NOT NULL) OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('completed','invoiced'))) THEN RETURN NEW; END IF;
 SELECT required_fields INTO req FROM public.job_groups WHERE id=NEW.job_group_id;
 req:=coalesce(req,ARRAY['completion_notes']::text[]);
 missing:=('description'=ANY(req) AND coalesce(trim(NEW.description),'')='') OR ('completion_notes'=ANY(req) AND coalesce(trim(NEW.completion_notes),'')='') OR ('status_code'=ANY(req) AND NEW.status_code_id IS NULL) OR ('equipment'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_equipment WHERE work_order_id=NEW.id)) OR ('line_items'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_line_items WHERE work_order_id=NEW.id)) OR ('photo'=ANY(req) AND NOT EXISTS(SELECT 1 FROM public.work_order_photos WHERE work_order_id=NEW.id));
 IF missing THEN RAISE EXCEPTION 'Complete the required technician fields before checking out'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_tech_checkout() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.record_optional_signature() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.signature_path IS NULL AND ((NEW.actual_end IS DISTINCT FROM OLD.actual_end AND NEW.actual_end IS NOT NULL) OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('completed','invoiced'))) THEN
 NEW.signed_by:='No signature'; NEW.signed_at:=NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.record_optional_signature() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER record_optional_signature BEFORE UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.record_optional_signature();
COMMENT ON FUNCTION public.record_optional_signature() IS 'Records skipped optional signatures atomically on office and technician ticket closing without changing historical checklist data or real signatures.';