CREATE OR REPLACE FUNCTION public.flush_notification_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE w public.work_orders%rowtype; final_ids uuid[]; emp uuid; uid uuid; typ text; msg text; tz text; customer text; address text; label text; old_time text; new_time text; changed boolean; BEGIN
 SELECT * INTO w FROM public.work_orders WHERE id=NEW.work_order_id;
 DELETE FROM public.notification_changes WHERE transaction_id=NEW.transaction_id AND work_order_id=NEW.work_order_id;
 IF NOT FOUND OR w.id IS NULL THEN RETURN NULL; END IF;
 final_ids:=public.job_notification_recipients(w.id);
 changed:=(NEW.before_date,NEW.before_start,NEW.before_end) IS DISTINCT FROM (w.scheduled_date,w.scheduled_start,w.scheduled_end);
 SELECT time_zone INTO tz FROM public.app_settings WHERE id=1; tz:=coalesce(tz,'America/New_York');
 SELECT c.name INTO customer FROM public.customers c WHERE c.id=w.customer_id;
 SELECT concat_ws(', ',l.address,l.city,l.state,l.zip) INTO address FROM public.locations l WHERE l.id=w.location_id;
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