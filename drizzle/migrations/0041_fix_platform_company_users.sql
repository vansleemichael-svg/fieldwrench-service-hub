CREATE OR REPLACE FUNCTION public.platform_company_users(_company uuid) RETURNS TABLE(user_id uuid, full_name text, email text, role text, preset text, invited_at timestamptz, last_sign_in_at timestamptz, pending boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select m.id, p.full_name, coalesce(p.email, u.email::text), r.r_role, r.r_preset, u.invited_at, u.last_sign_in_at,
    (u.invited_at is not null and u.last_sign_in_at is null)
  from (select x as id from public.company_member_ids(_company) x) m
  left join public.profiles p on p.id=m.id
  left join auth.users u on u.id=m.id
  left join lateral (select ur.role::text r_role, ur.preset r_preset from public.user_roles ur where ur.user_id=m.id and ur.company_id=_company limit 1) r on true
  order by 8 desc, 2;
end $$;