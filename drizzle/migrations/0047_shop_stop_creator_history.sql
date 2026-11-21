CREATE OR REPLACE FUNCTION public.validate_shop_stop() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE tz text;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.company_id,NEW.employee_id,NEW.stop_date,NEW.created_by) IS DISTINCT FROM (OLD.company_id,OLD.employee_id,OLD.stop_date,OLD.created_by) THEN RAISE EXCEPTION 'Shop Stop identity cannot change' USING errcode='42501'; END IF;
 SELECT time_zone INTO tz FROM public.app_settings WHERE company_id=NEW.company_id;
 IF tz IS NULL OR (NEW.scheduled_start AT TIME ZONE tz)::date <> NEW.stop_date THEN RAISE EXCEPTION 'Stop time must match the company-local date' USING errcode='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.employee_id AND company_id=NEW.company_id) THEN RAISE EXCEPTION 'Technician must belong to this company' USING errcode='42501'; END IF;
 IF NEW.ride_along_employee_id IS NOT NULL AND (NEW.ride_along_employee_id=NEW.employee_id OR NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.ride_along_employee_id AND company_id=NEW.company_id)) THEN RAISE EXCEPTION 'Ride-along must be a different employee in this company' USING errcode='42501'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=NEW.created_by AND company_id=NEW.company_id) AND public.acting_company(NEW.created_by) IS DISTINCT FROM NEW.company_id THEN RAISE EXCEPTION 'Creator must belong to this company' USING errcode='42501'; END IF;
 IF NEW.acknowledged_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.employee_id AND company_id=NEW.company_id AND user_id=NEW.acknowledged_by) THEN RAISE EXCEPTION 'Acknowledgement must match this technician' USING errcode='42501'; END IF;
 RETURN NEW;
END $f$;