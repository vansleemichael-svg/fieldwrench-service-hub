CREATE TABLE public.job_drive_times (
  work_order_id uuid PRIMARY KEY REFERENCES public.work_orders(id) ON DELETE CASCADE,
  source_key text NOT NULL,
  duration_s integer,
  leave_by timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.job_drive_times TO service_role;
ALTER TABLE public.job_drive_times ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.job_drive_times IS 'Server-only cache of first-job drive times; read/written only by getLeaveBy after an RLS work-order check.';