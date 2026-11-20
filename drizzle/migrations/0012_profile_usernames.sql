ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key ON public.profiles (lower(username)) WHERE username IS NOT NULL;
CREATE OR REPLACE FUNCTION public.employee_login_email(_code text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce(
    (select p.email from profiles p where p.username is not null and lower(p.username) = lower(trim(_code)) limit 1),
    (select p.email from employees e join profiles p on p.id=e.user_id where lower(e.employee_code)=lower(trim(_code)) and e.active limit 1)
  )
$$;
REVOKE EXECUTE ON FUNCTION public.employee_login_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employee_login_email(text) TO service_role;