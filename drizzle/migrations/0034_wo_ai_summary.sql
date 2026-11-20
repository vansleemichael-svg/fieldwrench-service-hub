ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS ai_summary text,
  ADD COLUMN IF NOT EXISTS ai_summary_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_summary_source_hash text,
  ADD COLUMN IF NOT EXISTS ai_summary_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_summary_attempted_at timestamptz;

CREATE OR REPLACE FUNCTION public.guard_ai_summary()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff(auth.uid()) AND (
     NEW.ai_summary IS DISTINCT FROM OLD.ai_summary OR
     NEW.ai_summary_updated_at IS DISTINCT FROM OLD.ai_summary_updated_at OR
     NEW.ai_summary_source_hash IS DISTINCT FROM OLD.ai_summary_source_hash OR
     NEW.ai_summary_manual IS DISTINCT FROM OLD.ai_summary_manual OR
     NEW.ai_summary_attempted_at IS DISTINCT FROM OLD.ai_summary_attempted_at) THEN
    RAISE EXCEPTION 'Not allowed to change the job summary';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_ai_summary() FROM PUBLIC;

DROP TRIGGER IF EXISTS guard_ai_summary ON public.work_orders;
CREATE TRIGGER guard_ai_summary BEFORE UPDATE ON public.work_orders
FOR EACH ROW EXECUTE FUNCTION public.guard_ai_summary();