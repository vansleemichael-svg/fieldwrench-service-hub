CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare cid uuid := nullif(new.raw_app_meta_data->>'company_id','')::uuid;
begin
  insert into public.profiles(id, full_name, email, company_id)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email, cid)
  on conflict (id) do nothing;
  return new;
end $$;

CREATE OR REPLACE FUNCTION public.signup_open() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ select false $$;

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS slug text;
UPDATE public.companies SET slug = 'demo' WHERE id = '00000000-0000-0000-0000-0000000dec00' AND slug IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS companies_slug_key ON public.companies (slug);
ALTER TABLE public.companies ADD CONSTRAINT companies_slug_format CHECK (slug IS NULL OR (slug ~ '^[a-z0-9][a-z0-9-]{1,30}$' AND slug NOT IN ('www','app','admin','api','platform','mail','demo-admin','id-preview')));

DROP FUNCTION IF EXISTS public.employee_login_email(text);
CREATE FUNCTION public.employee_login_email(_company uuid, _code text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select coalesce(
    (select p.email from profiles p where p.company_id = _company and p.username is not null and lower(p.username) = lower(trim(_code)) limit 1),
    (select p.email from employees e join profiles p on p.id=e.user_id where e.company_id = _company and lower(e.employee_code)=lower(trim(_code)) and e.active limit 1)
  ) $$;
REVOKE ALL ON FUNCTION public.employee_login_email(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employee_login_email(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.company_by_slug(_slug text) RETURNS TABLE(id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select c.id, c.name from companies c where c.slug = lower(trim(_slug)) and c.status = 'active' $$;
REVOKE ALL ON FUNCTION public.company_by_slug(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_by_slug(text) TO service_role;

CREATE TABLE public.login_attempts (
  key text PRIMARY KEY,
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.login_attempts TO service_role;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

INSERT INTO public.role_permissions(group_key, permission, allowed, company_id)
SELECT g, 'delete_financials', g <> 'technician', c FROM unnest(array['admin','supervisor','office','technician']) g
CROSS JOIN (select null::uuid c union all select id from public.companies) cs
ON CONFLICT DO NOTHING;

DO $$ declare t text; pol text; begin
  foreach t in array array['payments','time_entries','work_order_line_items'] loop
    select policyname into pol from pg_policies where schemaname='public' and tablename=t and permissive='PERMISSIVE' and cmd='ALL';
    if pol is not null then execute format('DROP POLICY %I ON public.%I', pol, t); end if;
    execute format('CREATE POLICY "%s read" ON public.%I FOR SELECT TO authenticated USING (public.can_see_wo(work_order_id))', t, t);
    execute format('CREATE POLICY "%s insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_see_wo(work_order_id))', t, t);
    execute format('CREATE POLICY "%s update" ON public.%I FOR UPDATE TO authenticated USING (public.can_see_wo(work_order_id)) WITH CHECK (public.can_see_wo(work_order_id))', t, t);
    execute format('CREATE POLICY "%s delete" ON public.%I FOR DELETE TO authenticated USING (public.can_see_wo(work_order_id) AND public.has_permission(auth.uid(), ''delete_financials''))', t, t);
  end loop;
end $$;