CREATE OR REPLACE FUNCTION public.signup_open()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin')
$$;
GRANT EXECUTE ON FUNCTION public.signup_open() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
  -- After the first admin exists, only admin-invited / admin-created accounts may be created.
  if exists (select 1 from public.user_roles where role='admin')
     and new.invited_at is null
     and coalesce(new.raw_app_meta_data->>'admin_created','') <> 'true' then
    raise exception 'Sign-up is by invitation only';
  end if;
  insert into public.profiles(id, full_name, email) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  if not exists (select 1 from public.user_roles where role='admin') then
    insert into public.user_roles(user_id, role) values (new.id,'admin');
  end if;
  return new;
end $function$;