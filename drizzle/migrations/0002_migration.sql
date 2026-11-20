
revoke execute on all functions in schema public from anon, public;
revoke execute on function public.handle_new_user(), public.log_wo_changes(), public.log_assignment(), public.set_wo_number(), public.set_inv_number(), public.touch_updated_at() from authenticated;
grant execute on function public.has_role(uuid, app_role), public.is_staff(uuid), public.current_employee_id(), public.tech_can_see_wo(uuid), public.can_see_wo(uuid), public.can_see_location(uuid), public.can_see_customer(uuid), public.can_access_media(text), public.service_history(uuid,uuid), public.dispatch_apply(jsonb), public.clear_demo_data() to authenticated;
