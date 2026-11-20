CREATE OR REPLACE FUNCTION public.login_context()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  g text;
  perms jsonb;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required' USING ERRCODE = '42501'; END IF;
  g := public.user_group(uid);
  SELECT coalesce(jsonb_object_agg(permission, allowed), '{}'::jsonb) INTO perms
  FROM (
    SELECT permission, allowed FROM public.role_permissions WHERE group_key = g
      AND permission NOT IN (SELECT permission FROM public.user_permission_overrides WHERE user_id = uid)
    UNION ALL
    SELECT permission, allowed FROM public.user_permission_overrides WHERE user_id = uid
  ) effective;
  RETURN jsonb_build_object(
    'user_id', uid,
    'group', g,
    'roles', coalesce((SELECT jsonb_agg(role) FROM public.user_roles WHERE user_id = uid), '[]'::jsonb),
    'name', (SELECT full_name FROM public.profiles WHERE id = uid),
    'employee_id', (SELECT id FROM public.employees WHERE user_id = uid LIMIT 1),
    'initials', (SELECT initials FROM public.employees WHERE user_id = uid LIMIT 1),
    'permissions', perms
  );
END;
$$;
REVOKE ALL ON FUNCTION public.login_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.login_context() TO authenticated;
COMMENT ON FUNCTION public.login_context() IS 'Caller-only login identity and effective permissions in one indexed read. MFA enforced; database policies remain authoritative.';