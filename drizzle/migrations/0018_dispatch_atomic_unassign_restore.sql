CREATE OR REPLACE FUNCTION public.dispatch_apply(_items jsonb)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $$
DECLARE it jsonb; a jsonb; job public.work_orders%rowtype; source public.work_order_assignments%rowtype; target public.work_order_assignments%rowtype; jid uuid; dest uuid; src uuid;
BEGIN
  IF NOT public.is_staff(auth.uid()) OR NOT public.mfa_ok() THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    jid := (it->>'id')::uuid;
    SELECT * INTO job FROM public.work_orders WHERE id=jid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Job not accessible'; END IF;
    IF it ? 'expected_updated_at' AND job.updated_at IS DISTINCT FROM (it->>'expected_updated_at')::timestamptz THEN RAISE EXCEPTION 'Job changed; refresh and try again'; END IF;
    IF it->>'action'='unassign' OR (it ? 'lead_employee_id' AND it->>'lead_employee_id' IS NULL) THEN
      DELETE FROM public.work_order_assignments WHERE work_order_id=jid;
      UPDATE public.work_orders SET scheduled_date=NULL, scheduled_start=NULL, scheduled_end=NULL, sort_order=0, status='unscheduled', status_code_id=NULL WHERE id=jid;
      INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(jid,'assignment','Unassigned all technicians and cleared schedule',auth.uid());
    ELSIF it->>'action'='restore' THEN
      IF job.status <> 'unscheduled' OR job.scheduled_date IS NOT NULL OR job.scheduled_start IS NOT NULL OR EXISTS(SELECT 1 FROM public.work_order_assignments WHERE work_order_id=jid) THEN RAISE EXCEPTION 'Job changed since unassignment; Undo is no longer available'; END IF;
      FOR a IN SELECT * FROM jsonb_array_elements(it->'restore_assignments') LOOP
        INSERT INTO public.work_order_assignments(work_order_id,employee_id,is_lead,slot,role_id,labor_type_id) VALUES(jid,(a->>'employee_id')::uuid,(a->>'is_lead')::boolean,(a->>'slot')::int,(a->>'role_id')::uuid,(a->>'labor_type_id')::uuid);
      END LOOP;
      UPDATE public.work_orders SET scheduled_date=(it->>'scheduled_date')::date, scheduled_start=(it->>'scheduled_start')::timestamptz, scheduled_end=(it->>'scheduled_end')::timestamptz, sort_order=coalesce((it->>'sort_order')::int,0), status=(it->>'status')::public.wo_status, status_code_id=(it->>'status_code_id')::uuid WHERE id=jid;
      INSERT INTO public.work_order_activity(work_order_id,kind,message,actor) VALUES(jid,'assignment','Undid unassignment; restored technicians and schedule',auth.uid());
    ELSE
      UPDATE public.work_orders SET scheduled_date=nullif(it->>'scheduled_date','')::date, scheduled_start=nullif(it->>'scheduled_start','')::timestamptz, scheduled_end=nullif(it->>'scheduled_end','')::timestamptz, sort_order=coalesce((it->>'sort_order')::int,0), status=CASE WHEN nullif(it->>'scheduled_start','') IS NULL THEN 'unscheduled'::public.wo_status WHEN status='unscheduled' THEN 'scheduled'::public.wo_status ELSE status END WHERE id=jid;
      IF it ? 'lead_employee_id' THEN
        dest := (it->>'lead_employee_id')::uuid;
        src := (it->>'from_employee_id')::uuid;
        IF src IS NULL THEN SELECT employee_id INTO src FROM public.work_order_assignments WHERE work_order_id=jid AND is_lead LIMIT 1; END IF;
        IF src IS DISTINCT FROM dest THEN
          SELECT * INTO source FROM public.work_order_assignments WHERE work_order_id=jid AND employee_id=src;
          SELECT * INTO target FROM public.work_order_assignments WHERE work_order_id=jid AND employee_id=dest;
          IF target.id IS NOT NULL THEN
            DELETE FROM public.work_order_assignments WHERE work_order_id=jid AND employee_id=src;
            UPDATE public.work_order_assignments SET is_lead=is_lead OR coalesce(source.is_lead,false) WHERE id=target.id;
          ELSIF source.id IS NOT NULL THEN
            DELETE FROM public.work_order_assignments WHERE id=source.id;
            INSERT INTO public.work_order_assignments(work_order_id,employee_id,is_lead,slot,role_id,labor_type_id) VALUES(jid,dest,source.is_lead,source.slot,source.role_id,source.labor_type_id);
          ELSE
            INSERT INTO public.work_order_assignments(work_order_id,employee_id,is_lead) VALUES(jid,dest,NOT EXISTS(SELECT 1 FROM public.work_order_assignments WHERE work_order_id=jid AND is_lead));
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.dispatch_apply(jsonb) TO authenticated;