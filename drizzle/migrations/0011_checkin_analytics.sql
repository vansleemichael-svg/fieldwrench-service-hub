ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS check_in_lat double precision, ADD COLUMN IF NOT EXISTS check_in_lng double precision, ADD COLUMN IF NOT EXISTS check_in_accuracy double precision;
COMMENT ON COLUMN public.work_orders.actual_start IS 'Technician check-in (on-site start)';
COMMENT ON COLUMN public.work_orders.actual_end IS 'Technician check-out (on-site end)';
ALTER TABLE public.job_groups ADD COLUMN IF NOT EXISTS required_fields text[] NOT NULL DEFAULT '{completion_notes}';
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS office_sees_financials boolean NOT NULL DEFAULT false;

CREATE TABLE public.finance_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  labor_cost_rate numeric,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.finance_settings TO authenticated;
GRANT ALL ON public.finance_settings TO service_role;
ALTER TABLE public.finance_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "finance read" ON public.finance_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR (public.has_role(auth.uid(), 'office') AND (SELECT office_sees_financials FROM public.app_settings WHERE id = 1)));
CREATE POLICY "finance admin insert" ON public.finance_settings FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "finance admin update" ON public.finance_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "require 2fa when enrolled" ON public.finance_settings AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());
INSERT INTO public.finance_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.guard_check_times()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF OLD.actual_start IS NOT NULL AND NEW.actual_start IS DISTINCT FROM OLD.actual_start THEN
    IF NOT is_admin THEN RAISE EXCEPTION 'Only an admin can change a recorded check-in time'; END IF;
    INSERT INTO public.work_order_activity (work_order_id, kind, message, actor)
    VALUES (NEW.id, 'audit', 'Check-in corrected from ' || to_char(OLD.actual_start AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC to ' || coalesce(to_char(NEW.actual_start AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'cleared'), auth.uid());
  END IF;
  IF OLD.actual_end IS NOT NULL AND NEW.actual_end IS DISTINCT FROM OLD.actual_end THEN
    IF NOT is_admin THEN RAISE EXCEPTION 'Only an admin can change a recorded check-out time'; END IF;
    INSERT INTO public.work_order_activity (work_order_id, kind, message, actor)
    VALUES (NEW.id, 'audit', 'Check-out corrected from ' || to_char(OLD.actual_end AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC to ' || coalesce(to_char(NEW.actual_end AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'cleared'), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_check_times BEFORE UPDATE OF actual_start, actual_end ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.guard_check_times();