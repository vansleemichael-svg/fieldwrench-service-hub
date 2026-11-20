CREATE TABLE public.user_technician_colors (
  user_id uuid NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  color_token text NOT NULL CHECK (color_token IN ('tc-1','tc-2','tc-3','tc-4','tc-5','tc-6','tc-7','tc-8','tc-9','tc-10')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, employee_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_technician_colors TO authenticated;
GRANT ALL ON public.user_technician_colors TO service_role;
ALTER TABLE public.user_technician_colors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own colors select" ON public.user_technician_colors FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own colors insert" ON public.user_technician_colors FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own colors update" ON public.user_technician_colors FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own colors delete" ON public.user_technician_colors FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.user_preferences (
  user_id uuid PRIMARY KEY,
  default_board_view text NOT NULL DEFAULT 'all' CHECK (default_board_view IN ('all','single','multi')),
  board_techs uuid[] NOT NULL DEFAULT '{}',
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_preferences TO authenticated;
GRANT ALL ON public.user_preferences TO service_role;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own prefs select" ON public.user_preferences FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own prefs insert" ON public.user_preferences FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own prefs update" ON public.user_preferences FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own prefs delete" ON public.user_preferences FOR DELETE TO authenticated USING (user_id = auth.uid());