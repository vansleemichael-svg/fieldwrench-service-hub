REVOKE EXECUTE ON FUNCTION public.audit_row() FROM anon;
REVOKE EXECUTE ON FUNCTION public.can_manage_user(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.delete_work_order(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_owner_exists() FROM anon;
REVOKE EXECUTE ON FUNCTION public.guard_check_times() FROM anon;
REVOKE EXECUTE ON FUNCTION public.guard_money() FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_permission(uuid, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.user_group(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.write_audit(text, text, text, jsonb) FROM authenticated;