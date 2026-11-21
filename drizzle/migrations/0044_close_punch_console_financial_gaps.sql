-- Preserve 0042's tenant audit payload, adding reasons only for staff punch writes.
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE r jsonb := coalesce(to_jsonb(new), to_jsonb(old)); d jsonb;
BEGIN
  d := jsonb_strip_nulls(jsonb_build_object(
    'old', CASE WHEN tg_op <> 'INSERT' THEN to_jsonb(old) END,
    'new', CASE WHEN tg_op <> 'DELETE' THEN to_jsonb(new) END));
  IF tg_table_name = 'time_clock_entries' AND tg_op IN ('INSERT', 'UPDATE') AND public.is_staff(auth.uid()) THEN
    d := d || jsonb_build_object('reason', nullif(btrim(current_setting('fieldwrench.clock_reason', true)), ''));
  END IF;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, details, company_id)
  VALUES (auth.uid(), lower(tg_op), tg_table_name,
    r->>(CASE WHEN tg_table_name = 'user_permission_overrides' THEN 'user_id' WHEN tg_table_name = 'role_permissions' THEN 'group_key' ELSE 'id' END),
    d, nullif(r->>'company_id', '')::uuid);
  RETURN coalesce(new, old);
END $f$;

CREATE OR REPLACE FUNCTION public.guard_clock_out() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE uid uuid := auth.uid(); cid uuid; staff boolean;
BEGIN
  -- Retain the existing trusted backend write path; authenticated callers never bypass this guard.
  IF uid IS NULL THEN RETURN new; END IF;
  cid := public.current_company_id();
  IF cid IS NULL OR new.company_id IS DISTINCT FROM cid THEN
    RAISE EXCEPTION 'Punch must belong to your current company' USING errcode = '42501';
  END IF;
  IF tg_op = 'UPDATE' AND new.company_id IS DISTINCT FROM old.company_id THEN
    RAISE EXCEPTION 'A punch cannot be moved to another company' USING errcode = '42501';
  END IF;
  staff := public.is_staff(uid);
  IF new.user_id IS NULL OR NOT (
    EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = new.user_id AND r.company_id = cid)
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = new.user_id AND p.company_id = cid)
    OR EXISTS (SELECT 1 FROM public.employees e WHERE e.user_id = new.user_id AND e.company_id = cid)
    OR (new.user_id = uid AND public.acting_company(uid) = cid)
  ) THEN
    RAISE EXCEPTION 'Punch user must belong to this company' USING errcode = '42501';
  END IF;
  IF new.employee_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = new.employee_id AND e.user_id = new.user_id AND e.company_id = cid
  ) THEN
    RAISE EXCEPTION 'Punch employee must match its user and company' USING errcode = '42501';
  END IF;
  IF new.started_at IS NULL OR (new.ended_at IS NOT NULL AND
    (new.ended_at <= new.started_at OR new.ended_at > now() + interval '1 minute')) THEN
    RAISE EXCEPTION 'Clock-out must be after clock-in and no later than one minute from now' USING errcode = '42501';
  END IF;
  IF staff THEN
    IF coalesce(btrim(current_setting('fieldwrench.clock_reason', true)), '') = '' THEN
      RAISE EXCEPTION 'A reason is required for staff punch changes' USING errcode = '42501';
    END IF;
    RETURN new;
  END IF;
  IF new.user_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'You can only record your own punches' USING errcode = '42501';
  END IF;
  IF tg_op = 'INSERT' THEN
    IF new.started_at < now() - interval '5 minutes' OR new.started_at > now() + interval '5 minutes' OR new.ended_at IS NOT NULL THEN
      RAISE EXCEPTION 'Clock-in must be within five minutes of now and must not already be finished' USING errcode = '42501';
    END IF;
  ELSE
    IF old.user_id IS DISTINCT FROM uid OR old.ended_at IS NOT NULL OR new.ended_at IS NULL
      OR new.started_at IS DISTINCT FROM old.started_at OR new.kind IS DISTINCT FROM old.kind
      OR new.user_id IS DISTINCT FROM old.user_id OR new.employee_id IS DISTINCT FROM old.employee_id
      OR new.company_id IS DISTINCT FROM old.company_id THEN
      RAISE EXCEPTION 'Punches cannot be edited; ask the office' USING errcode = '42501';
    END IF;
  END IF;
  RETURN new;
END $f$;
DROP TRIGGER guard_clock_out ON public.time_clock_entries;
CREATE TRIGGER guard_clock_out BEFORE INSERT OR UPDATE ON public.time_clock_entries FOR EACH ROW EXECUTE FUNCTION public.guard_clock_out();
DROP TRIGGER audit_changes ON public.time_clock_entries;
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.time_clock_entries FOR EACH ROW EXECUTE FUNCTION public.audit_row();
DROP POLICY "clock insert own" ON public.time_clock_entries;
CREATE POLICY "clock insert own or staff" ON public.time_clock_entries FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND (user_id = auth.uid() OR public.is_staff(auth.uid())));

CREATE OR REPLACE FUNCTION public.staff_save_punch(
  _entry uuid DEFAULT NULL, _user uuid DEFAULT NULL, _employee uuid DEFAULT NULL, _kind text DEFAULT 'work',
  _start timestamptz DEFAULT NULL, _end timestamptz DEFAULT NULL, _reason text DEFAULT NULL
) RETURNS public.time_clock_entries
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $f$
DECLARE cid uuid := public.current_company_id(); result public.time_clock_entries;
  previous_reason text := coalesce(current_setting('fieldwrench.clock_reason', true), '');
BEGIN
  IF auth.uid() IS NULL OR cid IS NULL OR NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff access in a company is required' USING errcode = '42501';
  END IF;
  IF coalesce(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'A reason is required' USING errcode = '42501'; END IF;
  PERFORM set_config('fieldwrench.clock_reason', btrim(_reason), true);
  IF _entry IS NULL THEN
    INSERT INTO public.time_clock_entries(company_id, user_id, employee_id, kind, started_at, ended_at)
      VALUES (cid, _user, _employee, _kind, coalesce(_start, now()), _end) RETURNING * INTO result;
  ELSE
    UPDATE public.time_clock_entries SET user_id = _user, employee_id = _employee, kind = _kind,
      started_at = _start, ended_at = _end
      WHERE id = _entry AND company_id = cid RETURNING * INTO result;
    IF NOT FOUND THEN RAISE EXCEPTION 'Punch not found in your company' USING errcode = '42501'; END IF;
  END IF;
  PERFORM set_config('fieldwrench.clock_reason', previous_reason, true);
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('fieldwrench.clock_reason', previous_reason, true);
  RAISE;
END $f$;
REVOKE ALL ON FUNCTION public.staff_save_punch(uuid, uuid, uuid, text, timestamptz, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_save_punch(uuid, uuid, uuid, text, timestamptz, timestamptz, text) TO authenticated;

-- Rewrite only the authorization prelude, keeping the live read bodies/signatures intact.
DO $ddl$
DECLARE sig text; def text; gate text := 'if not public.is_platform_admin(auth.uid()) then raise exception ''forbidden'' using errcode=''42501''; end if;';
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.platform_companies()', 'public.platform_company_users(uuid)', 'public.platform_activity(integer)',
    'public.platform_activity_page(uuid,uuid,text,date,date,integer)', 'public.platform_overview()', 'public.platform_activity_filters()'
  ] LOOP
    def := pg_get_functiondef(sig::regprocedure);
    IF position(gate IN def) = 0 THEN RAISE EXCEPTION 'Expected authorization check missing in %', sig; END IF;
    IF position('perform public.require_aal2()' IN lower(def)) = 0 THEN
      EXECUTE replace(def, gate, gate || E'\n  perform public.require_aal2();');
    END IF;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', sig);
  END LOOP;
END $ddl$;

CREATE OR REPLACE FUNCTION public.guard_financial_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE uid uuid := auth.uid(); cid uuid; priv boolean; st public.wo_status; owner_old uuid; owner_new uuid;
BEGIN
  IF uid IS NULL THEN RETURN new; END IF;
  cid := public.current_company_id();
  IF cid IS NULL OR new.company_id IS DISTINCT FROM cid THEN
    RAISE EXCEPTION 'Entry must belong to your current company' USING errcode = '42501';
  END IF;
  IF tg_op = 'UPDATE' AND new.company_id IS DISTINCT FROM old.company_id THEN
    RAISE EXCEPTION 'An entry cannot be moved to another company' USING errcode = '42501';
  END IF;
  -- NO KEY UPDATE serializes with invoicing without conflicting with FK KEY SHARE locks.
  SELECT w.status INTO st FROM public.work_orders w
    WHERE w.id = new.work_order_id AND w.company_id = cid FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job not found in your company' USING errcode = '42501'; END IF;
  priv := public.has_permission(uid, 'delete_financials');
  IF st = 'invoiced' AND NOT priv THEN
    RAISE EXCEPTION 'This job is invoiced; only authorized office staff can change it' USING errcode = '42501';
  END IF;
  IF tg_op = 'INSERT' OR priv THEN RETURN new; END IF;
  IF new.work_order_id IS DISTINCT FROM old.work_order_id THEN
    RAISE EXCEPTION 'You cannot move this entry to another job' USING errcode = '42501';
  END IF;
  IF tg_table_name = 'payments' THEN
    owner_old := old.applied_by; owner_new := new.applied_by;
    IF new.amount < old.amount THEN RAISE EXCEPTION 'You cannot lower a payment amount' USING errcode = '42501'; END IF;
  ELSIF tg_table_name = 'time_entries' THEN
    owner_old := old.user_id; owner_new := new.user_id;
    IF new.clock_in IS DISTINCT FROM old.clock_in AND new.clock_in > old.clock_in THEN
      RAISE EXCEPTION 'You cannot shorten recorded time' USING errcode = '42501';
    END IF;
    IF old.clock_out IS NOT NULL AND (new.clock_out IS NULL OR new.clock_out < old.clock_out) THEN
      RAISE EXCEPTION 'You cannot shorten recorded time' USING errcode = '42501'; END IF;
  ELSE
    owner_old := old.added_by; owner_new := new.added_by;
    IF new.qty < old.qty THEN RAISE EXCEPTION 'You cannot lower a quantity' USING errcode = '42501'; END IF;
    IF new.unit_price < old.unit_price THEN RAISE EXCEPTION 'You cannot lower a unit price' USING errcode = '42501'; END IF;
  END IF;
  IF owner_old IS DISTINCT FROM uid OR owner_new IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'You can only change entries you added' USING errcode = '42501'; END IF;
  RETURN new;
END $f$;
DROP TRIGGER guard_financial_edit ON public.payments;
CREATE TRIGGER guard_financial_edit BEFORE INSERT OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.guard_financial_edit();
DROP TRIGGER guard_financial_edit ON public.work_order_line_items;
CREATE TRIGGER guard_financial_edit BEFORE INSERT OR UPDATE ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.guard_financial_edit();
-- The time_entries UPDATE trigger and every other 0042/0043 protection are retained.