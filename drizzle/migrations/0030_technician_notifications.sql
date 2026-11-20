ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS time_zone text NOT NULL DEFAULT 'America/New_York';
CREATE OR REPLACE FUNCTION public.validate_company_timezone() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.time_zone) THEN RAISE EXCEPTION 'Choose a valid company time zone'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.validate_company_timezone() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER validate_company_timezone BEFORE INSERT OR UPDATE OF time_zone ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.validate_company_timezone();
CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient_employee_id uuid NOT NULL,recipient_user_id uuid NOT NULL,work_order_id uuid REFERENCES public.work_orders(id) ON DELETE SET NULL,type text NOT NULL CHECK(type IN ('assigned','removed','rescheduled')),message text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz, payload jsonb NOT NULL DEFAULT '{}'::jsonb);
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE(read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_notifications_read ON public.notifications FOR SELECT TO authenticated USING(recipient_user_id=(SELECT auth.uid()));
CREATE POLICY own_notifications_read_at ON public.notifications FOR UPDATE TO authenticated USING(recipient_user_id=(SELECT auth.uid())) WITH CHECK(recipient_user_id=(SELECT auth.uid()));
CREATE POLICY notification_mfa ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING(public.mfa_ok()) WITH CHECK(public.mfa_ok());
CREATE INDEX notifications_recipient_created ON public.notifications(recipient_user_id,created_at DESC);
CREATE INDEX notifications_unread ON public.notifications(recipient_user_id,work_order_id) WHERE read_at IS NULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
CREATE TABLE public.notification_changes(transaction_id bigint NOT NULL,work_order_id uuid NOT NULL,before_recipients uuid[] NOT NULL,before_date date,before_start timestamptz,before_end timestamptz,actor uuid,PRIMARY KEY(transaction_id,work_order_id));
GRANT ALL ON public.notification_changes TO service_role;
ALTER TABLE public.notification_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_changes_mfa ON public.notification_changes AS RESTRICTIVE FOR ALL TO authenticated USING(public.mfa_ok()) WITH CHECK(public.mfa_ok());
CREATE OR REPLACE FUNCTION public.job_notification_recipients(_wo uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(array_agg(DISTINCT e.id ORDER BY e.id),'{}'::uuid[]) FROM public.employees e WHERE e.active AND e.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.work_order_assignments a WHERE a.work_order_id=_wo AND (a.employee_id=e.id OR EXISTS(SELECT 1 FROM public.crew_members c1 JOIN public.crew_members c2 ON c2.crew_id=c1.crew_id WHERE c1.employee_id=a.employee_id AND c2.employee_id=e.id))) $$;
REVOKE ALL ON FUNCTION public.job_notification_recipients(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.capture_notification_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; jid uuid; BEGIN
 IF TG_TABLE_NAME='work_orders' THEN
   IF (NEW.scheduled_date,NEW.scheduled_start,NEW.scheduled_end) IS NOT DISTINCT FROM (OLD.scheduled_date,OLD.scheduled_start,OLD.scheduled_end) THEN RETURN NEW; END IF;
   w:=OLD; jid:=OLD.id;
 ELSE
   jid:=CASE WHEN TG_OP='DELETE' THEN OLD.work_order_id ELSE NEW.work_order_id END;
   SELECT * INTO w FROM public.work_orders WHERE id=jid FOR UPDATE;
   IF NOT FOUND THEN RETURN coalesce(NEW,OLD); END IF;
 END IF;
 INSERT INTO public.notification_changes VALUES(txid_current(),jid,public.job_notification_recipients(jid),w.scheduled_date,w.scheduled_start,w.scheduled_end,auth.uid()) ON CONFLICT DO NOTHING;
 IF TG_TABLE_NAME='work_order_assignments' THEN UPDATE public.work_orders SET updated_at=clock_timestamp() WHERE id=jid; END IF;
 RETURN coalesce(NEW,OLD);
END $$;
REVOKE ALL ON FUNCTION public.capture_notification_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notification_capture_schedule BEFORE UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.capture_notification_change();
CREATE TRIGGER notification_capture_assignment BEFORE INSERT OR UPDATE OR DELETE ON public.work_order_assignments FOR EACH ROW EXECUTE FUNCTION public.capture_notification_change();
CREATE OR REPLACE FUNCTION public.flush_notification_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; final_ids uuid[]; emp uuid; uid uuid; typ text; msg text; tz text; customer text; address text; label text; old_time text; new_time text; changed boolean; BEGIN
 SELECT * INTO w FROM public.work_orders WHERE id=NEW.work_order_id;
 DELETE FROM public.notification_changes WHERE transaction_id=NEW.transaction_id AND work_order_id=NEW.work_order_id;
 IF NOT FOUND OR w.id IS NULL THEN RETURN NULL; END IF;
 final_ids:=public.job_notification_recipients(w.id);
 changed:=(NEW.before_date,NEW.before_start,NEW.before_end) IS DISTINCT FROM (w.scheduled_date,w.scheduled_start,w.scheduled_end);
 SELECT time_zone INTO tz FROM public.app_settings WHERE id=1; tz:=coalesce(tz,'America/New_York');
 SELECT name INTO customer FROM public.customers WHERE id=w.customer_id;
 SELECT concat_ws(', ',address,city,state,zip) INTO address FROM public.locations WHERE id=w.location_id;
 label:=coalesce(w.number,'#'||w.job_number::text);
 old_time:=coalesce(to_char(NEW.before_start AT TIME ZONE tz,'Mon DD YYYY FMHH12:MI AM'),NEW.before_date::text,'unscheduled')||CASE WHEN NEW.before_end IS NOT NULL THEN '–'||to_char(NEW.before_end AT TIME ZONE tz,'FMHH12:MI AM') ELSE '' END;
 new_time:=coalesce(to_char(w.scheduled_start AT TIME ZONE tz,'Mon DD YYYY FMHH12:MI AM'),w.scheduled_date::text,'unscheduled')||CASE WHEN w.scheduled_end IS NOT NULL THEN '–'||to_char(w.scheduled_end AT TIME ZONE tz,'FMHH12:MI AM') ELSE '' END;
 FOR emp IN SELECT DISTINCT unnest(NEW.before_recipients||final_ids) LOOP
   typ:=NULL;
   IF emp=ANY(NEW.before_recipients) AND NOT(emp=ANY(final_ids)) THEN
     typ:='removed'; msg:='Job '||label||' was moved off your schedule';
     UPDATE public.time_entries SET clock_out=clock_timestamp() WHERE work_order_id=w.id AND clock_out IS NULL AND (employee_id=emp OR user_id=(SELECT user_id FROM public.employees WHERE id=emp));
   ELSIF emp=ANY(final_ids) AND NOT(emp=ANY(NEW.before_recipients)) THEN typ:='assigned'; msg:='New job: '||label||', '||coalesce(customer,'')||', '||coalesce(address,'')||', '||new_time;
   ELSIF changed THEN typ:='rescheduled'; msg:='Job '||label||' moved from '||old_time||' to '||new_time;
   END IF;
   SELECT user_id INTO uid FROM public.employees WHERE id=emp;
   IF typ IS NOT NULL AND uid IS NOT NULL AND uid IS DISTINCT FROM NEW.actor THEN
     INSERT INTO public.notifications(recipient_employee_id,recipient_user_id,work_order_id,type,message,payload) VALUES(emp,uid,w.id,typ,msg,jsonb_build_object('version',1,'job_number',label,'customer',customer,'address',address,'time_zone',tz,'before_date',NEW.before_date,'before_start',NEW.before_start,'before_end',NEW.before_end,'scheduled_date',w.scheduled_date,'scheduled_start',w.scheduled_start,'scheduled_end',w.scheduled_end));
   END IF;
 END LOOP;
 IF changed THEN INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(w.id,'schedule','Rescheduled from '||old_time||' to '||new_time||' ('||tz||')',NEW.actor); END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.flush_notification_change() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER notification_flush AFTER INSERT ON public.notification_changes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.flush_notification_change();
CREATE OR REPLACE FUNCTION public.log_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE n text; jid uuid; eid uuid; BEGIN
 jid:=CASE WHEN TG_OP='DELETE' THEN OLD.work_order_id ELSE NEW.work_order_id END;
 IF NOT EXISTS(SELECT 1 FROM public.work_orders WHERE id=jid) THEN RETURN coalesce(NEW,OLD); END IF;
 eid:=CASE WHEN TG_OP='DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
 SELECT full_name INTO n FROM public.employees WHERE id=eid;
 INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(jid,'assignment',CASE WHEN TG_OP='DELETE' THEN 'Unassigned ' ELSE 'Assigned ' END||coalesce(n,'technician'),auth.uid());
 RETURN coalesce(NEW,OLD); END $$;
REVOKE ALL ON FUNCTION public.log_assignment() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.log_wo_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_OP='INSERT' THEN INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(NEW.id,'created','Work order created',auth.uid());
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(NEW.id,'status','Status changed from '||OLD.status||' to '||NEW.status,auth.uid()); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.log_wo_changes() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.guard_completed_schedule() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.status IN ('completed','invoiced') AND (OLD.scheduled_date,OLD.scheduled_start,OLD.scheduled_end,OLD.sort_order) IS DISTINCT FROM (NEW.scheduled_date,NEW.scheduled_start,NEW.scheduled_end,NEW.sort_order) THEN RAISE EXCEPTION 'Completed jobs cannot be moved'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_completed_schedule() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_completed_schedule BEFORE UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.guard_completed_schedule();
CREATE OR REPLACE FUNCTION public.guard_completed_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE jid uuid; BEGIN jid:=CASE WHEN TG_OP='DELETE' THEN OLD.work_order_id ELSE NEW.work_order_id END; IF EXISTS(SELECT 1 FROM public.work_orders WHERE id=jid AND status IN ('completed','invoiced')) THEN RAISE EXCEPTION 'Completed jobs cannot be moved'; END IF; RETURN coalesce(NEW,OLD); END $$;
REVOKE ALL ON FUNCTION public.guard_completed_assignment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_completed_assignment BEFORE INSERT OR UPDATE OR DELETE ON public.work_order_assignments FOR EACH ROW EXECUTE FUNCTION public.guard_completed_assignment();
CREATE OR REPLACE FUNCTION public.tech_job_action(_wo uuid,_action text,_position jsonb DEFAULT NULL) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; s public.wo_status; t timestamptz:=clock_timestamp(); BEGIN
 SELECT * INTO w FROM public.work_orders WHERE id=_wo FOR UPDATE;
 IF NOT FOUND OR NOT public.can_see_wo(_wo) OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'This job was moved off your schedule or you no longer have access' USING ERRCODE='42501'; END IF;
 IF w.status IN ('completed','invoiced','cancelled') OR w.actual_end IS NOT NULL THEN RAISE EXCEPTION 'Job is already closed'; END IF;
 IF _action NOT IN ('en_route','in_progress','on_hold','check_in','check_out') THEN RAISE EXCEPTION 'Invalid job action'; END IF;
 IF _action='check_in' AND w.actual_start IS NOT NULL THEN RAISE EXCEPTION 'Already checked in'; END IF;
 IF _action='check_out' AND w.actual_start IS NULL THEN RAISE EXCEPTION 'Check in first'; END IF;
 s:=CASE WHEN _action='check_in' THEN 'in_progress'::public.wo_status WHEN _action='check_out' THEN 'completed'::public.wo_status ELSE _action::public.wo_status END;
 UPDATE public.work_orders SET status=s,status_code_id=coalesce((SELECT id FROM public.status_codes WHERE maps_to=s ORDER BY sort LIMIT 1),status_code_id),actual_start=CASE WHEN _action='check_in' THEN t ELSE actual_start END,actual_end=CASE WHEN _action='check_out' THEN t ELSE actual_end END,completed_at=CASE WHEN _action='check_out' THEN t ELSE completed_at END,check_in_lat=CASE WHEN _action='check_in' THEN (_position->>'lat')::double precision ELSE check_in_lat END,check_in_lng=CASE WHEN _action='check_in' THEN (_position->>'lng')::double precision ELSE check_in_lng END,check_in_accuracy=CASE WHEN _action='check_in' THEN (_position->>'acc')::double precision ELSE check_in_accuracy END WHERE id=_wo;
 IF NOT FOUND THEN RAISE EXCEPTION 'Job update blocked' USING ERRCODE='42501'; END IF;
 UPDATE public.time_entries SET clock_out=t WHERE work_order_id=_wo AND user_id=auth.uid() AND clock_out IS NULL;
 IF _action IN ('en_route','in_progress','check_in') THEN INSERT INTO public.time_entries(work_order_id,employee_id,user_id,kind,clock_in) VALUES(_wo,public.current_employee_id(),auth.uid(),CASE WHEN _action='en_route' THEN 'travel' ELSE 'work' END,t); END IF;
 INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(_wo,'time',replace(_action,'_',' '),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.tech_job_action(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tech_job_action(uuid,text,jsonb) TO authenticated;
