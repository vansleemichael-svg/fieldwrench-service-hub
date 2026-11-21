CREATE TABLE public.shop_stops (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL DEFAULT public.current_company_id() REFERENCES public.companies(id),
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 stop_date date NOT NULL,
 scheduled_start timestamptz NOT NULL,
 duration_min integer NOT NULL CHECK (duration_min > 0 AND duration_min <= 1440),
 type text NOT NULL CHECK (length(btrim(type)) BETWEEN 1 AND 100),
 notes text,
 checklist jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checklist) = 'array'),
 ride_along_employee_id uuid REFERENCES public.employees(id),
 acknowledged_at timestamptz,
 acknowledged_by uuid,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id, employee_id, stop_date),
 CHECK (ride_along_employee_id IS NULL OR ride_along_employee_id <> employee_id),
 CHECK ((acknowledged_at IS NULL) = (acknowledged_by IS NULL))
);
GRANT SELECT ON public.shop_stops TO authenticated;
GRANT ALL ON public.shop_stops TO service_role;
ALTER TABLE public.shop_stops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read managed or own stop" ON public.shop_stops FOR SELECT TO authenticated USING (
 (public.has_permission(auth.uid(),'manage_shop_stops') AND public.user_group(auth.uid()) <> 'technician')
 OR EXISTS(SELECT 1 FROM public.employees e WHERE e.id=employee_id AND e.company_id=shop_stops.company_id AND e.user_id=auth.uid())
);
CREATE POLICY "company scope" ON public.shop_stops AS RESTRICTIVE FOR ALL TO authenticated USING(company_id=(SELECT public.current_company_id())) WITH CHECK(company_id=(SELECT public.current_company_id()));
CREATE POLICY "require 2fa when enrolled" ON public.shop_stops AS RESTRICTIVE FOR ALL TO authenticated USING(public.mfa_ok()) WITH CHECK(public.mfa_ok());
CREATE INDEX shop_stops_company_date_idx ON public.shop_stops(company_id,stop_date);

CREATE FUNCTION public.validate_shop_stop() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE tz text;
BEGIN
 SELECT time_zone INTO tz FROM public.app_settings WHERE company_id=NEW.company_id;
 IF tz IS NULL OR (NEW.scheduled_start AT TIME ZONE tz)::date <> NEW.stop_date THEN
  RAISE EXCEPTION 'Stop time must match the company-local date' USING errcode='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.employee_id AND company_id=NEW.company_id) THEN
  RAISE EXCEPTION 'Technician must belong to this company' USING errcode='42501';
 END IF;
 IF NEW.ride_along_employee_id IS NOT NULL AND (NEW.ride_along_employee_id=NEW.employee_id OR NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.ride_along_employee_id AND company_id=NEW.company_id)) THEN
  RAISE EXCEPTION 'Ride-along must be a different employee in this company' USING errcode='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=NEW.created_by AND company_id=NEW.company_id) AND public.acting_company(NEW.created_by) IS DISTINCT FROM NEW.company_id THEN
  RAISE EXCEPTION 'Creator must belong to this company' USING errcode='42501';
 END IF;
 IF NEW.acknowledged_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.employees WHERE id=NEW.employee_id AND company_id=NEW.company_id AND user_id=NEW.acknowledged_by) THEN
  RAISE EXCEPTION 'Acknowledgement must match this technician' USING errcode='42501';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.validate_shop_stop() FROM PUBLIC,anon;
CREATE TRIGGER validate_shop_stop BEFORE INSERT OR UPDATE ON public.shop_stops FOR EACH ROW EXECUTE FUNCTION public.validate_shop_stop();
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.shop_stops FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.shop_stops FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE FUNCTION public.upsert_shop_stop(_employee uuid,_date date,_start timestamptz,_duration integer,_type text,_notes text DEFAULT NULL,_checklist jsonb DEFAULT '[]'::jsonb,_ride_along uuid DEFAULT NULL) RETURNS public.shop_stops LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE cid uuid:=public.current_company_id(); uid uuid:=auth.uid(); r public.shop_stops;
BEGIN
 IF uid IS NULL OR cid IS NULL OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Company and verified session required' USING errcode='42501'; END IF;
 IF NOT public.has_permission(uid,'manage_shop_stops') OR public.user_group(uid)='technician' THEN RAISE EXCEPTION 'Shop Stop management is not permitted' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND company_id=cid) AND public.acting_company(uid) IS DISTINCT FROM cid THEN RAISE EXCEPTION 'Actor must belong to this company' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees WHERE id=_employee AND company_id=cid AND active) THEN RAISE EXCEPTION 'Active technician must belong to this company' USING errcode='42501'; END IF;
 IF _ride_along IS NOT NULL AND (_ride_along=_employee OR NOT EXISTS(SELECT 1 FROM public.employees WHERE id=_ride_along AND company_id=cid AND active)) THEN RAISE EXCEPTION 'Ride-along must be a different active employee in this company' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(cid::text||_employee::text||_date::text,0));
 SELECT * INTO r FROM public.shop_stops WHERE company_id=cid AND employee_id=_employee AND stop_date=_date FOR UPDATE;
 IF FOUND AND (r.scheduled_start,r.duration_min,r.type,r.notes,r.checklist,r.ride_along_employee_id) IS NOT DISTINCT FROM (_start,_duration,btrim(_type),nullif(btrim(_notes),''),_checklist,_ride_along) THEN RETURN r; END IF;
 INSERT INTO public.shop_stops(company_id,employee_id,stop_date,scheduled_start,duration_min,type,notes,checklist,ride_along_employee_id,created_by)
 VALUES(cid,_employee,_date,_start,_duration,btrim(_type),nullif(btrim(_notes),''),_checklist,_ride_along,uid)
 ON CONFLICT(company_id,employee_id,stop_date) DO UPDATE SET scheduled_start=excluded.scheduled_start,duration_min=excluded.duration_min,type=excluded.type,notes=excluded.notes,checklist=excluded.checklist,ride_along_employee_id=excluded.ride_along_employee_id,acknowledged_at=NULL,acknowledged_by=NULL
 RETURNING * INTO r;
 RETURN r;
END $f$;

CREATE FUNCTION public.delete_shop_stop(_employee uuid,_date date) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE cid uuid:=public.current_company_id(); uid uuid:=auth.uid(); affected integer;
BEGIN
 IF uid IS NULL OR cid IS NULL OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Company and verified session required' USING errcode='42501'; END IF;
 IF NOT public.has_permission(uid,'manage_shop_stops') OR public.user_group(uid)='technician' THEN RAISE EXCEPTION 'Shop Stop management is not permitted' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND company_id=cid) AND public.acting_company(uid) IS DISTINCT FROM cid THEN RAISE EXCEPTION 'Actor must belong to this company' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees WHERE id=_employee AND company_id=cid) THEN RAISE EXCEPTION 'Technician must belong to this company' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(cid::text||_employee::text||_date::text,0));
 DELETE FROM public.shop_stops WHERE company_id=cid AND employee_id=_employee AND stop_date=_date;
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected=1;
END $f$;

CREATE FUNCTION public.acknowledge_shop_stop(_stop uuid) RETURNS public.shop_stops LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE cid uuid:=public.current_company_id(); uid uuid:=auth.uid(); r public.shop_stops;
BEGIN
 IF uid IS NULL OR cid IS NULL OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'Company and verified session required' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND company_id=cid) THEN RAISE EXCEPTION 'Actor must belong to this company' USING errcode='42501'; END IF;
 SELECT s.* INTO r FROM public.shop_stops s JOIN public.employees e ON e.id=s.employee_id AND e.company_id=s.company_id WHERE s.id=_stop AND s.company_id=cid AND e.user_id=uid FOR UPDATE OF s;
 IF NOT FOUND THEN RAISE EXCEPTION 'Own Shop Stop not found' USING errcode='42501'; END IF;
 IF r.acknowledged_at IS NOT NULL THEN RETURN r; END IF;
 UPDATE public.shop_stops SET acknowledged_at=now(),acknowledged_by=uid WHERE id=r.id AND company_id=cid RETURNING * INTO r;
 RETURN r;
END $f$;
REVOKE ALL ON FUNCTION public.upsert_shop_stop(uuid,date,timestamptz,integer,text,text,jsonb,uuid),public.delete_shop_stop(uuid,date),public.acknowledge_shop_stop(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.upsert_shop_stop(uuid,date,timestamptz,integer,text,text,jsonb,uuid),public.delete_shop_stop(uuid,date),public.acknowledge_shop_stop(uuid) TO authenticated;