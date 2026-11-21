
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
declare r jsonb := coalesce(to_jsonb(new), to_jsonb(old));
begin
  insert into public.audit_log(actor, action, entity, entity_id, details, company_id)
  values (auth.uid(), lower(tg_op), tg_table_name,
          r->>(case when tg_table_name in ('user_permission_overrides') then 'user_id' when tg_table_name='role_permissions' then 'group_key' else 'id' end),
          jsonb_strip_nulls(jsonb_build_object('old', case when tg_op<>'INSERT' then to_jsonb(old) end, 'new', case when tg_op<>'DELETE' then to_jsonb(new) end)),
          nullif(r->>'company_id','')::uuid);
  return coalesce(new, old);
end $f$;

CREATE OR REPLACE FUNCTION public.guard_financial_edit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
declare uid uuid := auth.uid(); priv boolean; st public.wo_status; owner_old uuid; owner_new uuid;
begin
  if uid is null then return new; end if;
  priv := public.has_permission(uid, 'delete_financials');
  select status into st from public.work_orders where id = old.work_order_id;
  if st = 'invoiced' and not priv then raise exception 'This job is invoiced; only the office can change it' using errcode='42501'; end if;
  if priv then return new; end if;
  if new.work_order_id is distinct from old.work_order_id then raise exception 'You can''t move this entry to another job' using errcode='42501'; end if;
  if tg_table_name = 'payments' then
    owner_old := old.applied_by; owner_new := new.applied_by;
    if new.amount < old.amount then raise exception 'You can''t lower a payment amount' using errcode='42501'; end if;
  elsif tg_table_name = 'time_entries' then
    owner_old := old.user_id; owner_new := new.user_id;
    if new.clock_in is distinct from old.clock_in and new.clock_in > old.clock_in then raise exception 'You can''t shorten recorded time' using errcode='42501'; end if;
    if old.clock_out is not null and (new.clock_out is null or new.clock_out < old.clock_out) then raise exception 'You can''t shorten recorded time' using errcode='42501'; end if;
  else
    owner_old := old.added_by; owner_new := new.added_by;
    if new.qty < old.qty then raise exception 'You can''t lower a quantity' using errcode='42501'; end if;
  end if;
  if owner_old is distinct from uid or owner_new is distinct from uid then raise exception 'You can only change entries you added' using errcode='42501'; end if;
  return new;
end $f$;

CREATE TRIGGER guard_financial_edit BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.guard_financial_edit();
CREATE TRIGGER guard_financial_edit BEFORE UPDATE ON public.time_entries FOR EACH ROW EXECUTE FUNCTION public.guard_financial_edit();
CREATE TRIGGER guard_financial_edit BEFORE UPDATE ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.guard_financial_edit();

CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.time_entries FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.work_order_line_items FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE OR REPLACE FUNCTION public.guard_profile_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'role','') = 'service_role' then return new; end if;
  if new.company_id is distinct from old.company_id or new.username is distinct from old.username then
    raise exception 'Company and username can only be changed by an administrator' using errcode='42501';
  end if;
  return new;
end $f$;
CREATE TRIGGER guard_profile_identity BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_identity();
CREATE UNIQUE INDEX IF NOT EXISTS profiles_company_username_key ON public.profiles (company_id, lower(username)) WHERE username IS NOT NULL;

DROP POLICY IF EXISTS "own clock" ON public.time_clock_entries;
CREATE POLICY "clock read" ON public.time_clock_entries FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_staff(auth.uid()));
CREATE POLICY "clock insert own" ON public.time_clock_entries FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "clock update" ON public.time_clock_entries FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.is_staff(auth.uid())) WITH CHECK (user_id = auth.uid() OR public.is_staff(auth.uid()));
CREATE POLICY "clock delete staff" ON public.time_clock_entries FOR DELETE TO authenticated USING (public.is_staff(auth.uid()));

CREATE OR REPLACE FUNCTION public.guard_clock_out() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
begin
  if auth.uid() is null or public.is_staff(auth.uid()) then return new; end if;
  if old.ended_at is not null or new.ended_at is null
     or new.started_at is distinct from old.started_at or new.kind is distinct from old.kind
     or new.user_id is distinct from old.user_id or new.employee_id is distinct from old.employee_id
     or new.company_id is distinct from old.company_id then
    raise exception 'Punches can''t be edited; ask the office' using errcode='42501';
  end if;
  return new;
end $f$;
CREATE TRIGGER guard_clock_out BEFORE UPDATE ON public.time_clock_entries FOR EACH ROW EXECUTE FUNCTION public.guard_clock_out();
CREATE TRIGGER audit_changes AFTER UPDATE OR DELETE ON public.time_clock_entries FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE OR REPLACE FUNCTION public.login_attempt_fail(_key text, _limit integer, _lock_minutes integer)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  insert into public.login_attempts as a(key, failures, locked_until, updated_at)
  values (_key, case when _limit <= 1 then 0 else 1 end, case when _limit <= 1 then now() + make_interval(mins => _lock_minutes) end, now())
  on conflict (key) do update set
    failures = case when a.locked_until > now() then a.failures
                    when (case when a.locked_until is not null then 0 else a.failures end) + 1 >= _limit then 0
                    else (case when a.locked_until is not null then 0 else a.failures end) + 1 end,
    locked_until = case when a.locked_until > now() then a.locked_until
                    when (case when a.locked_until is not null then 0 else a.failures end) + 1 >= _limit then now() + make_interval(mins => _lock_minutes)
                    else null end,
    updated_at = now()
  returning locked_until is not null and locked_until > now();
$f$;
REVOKE ALL ON FUNCTION public.login_attempt_fail(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_attempt_fail(text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_discard_company(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
begin
  if not exists (select 1 from companies where id = _id and not is_demo and created_at > now() - interval '10 minutes') then raise exception 'Company can''t be discarded'; end if;
  if exists (select 1 from work_orders where company_id = _id) or exists (select 1 from customers where company_id = _id)
     or exists (select 1 from user_roles where company_id = _id) then raise exception 'Company is not empty'; end if;
  delete from app_settings where company_id = _id;
  delete from finance_settings where company_id = _id;
  delete from role_permissions where company_id = _id;
  delete from status_codes where company_id = _id;
  delete from labor_types where company_id = _id;
  delete from assistant_roles where company_id = _id;
  delete from summaries where company_id = _id;
  delete from payment_references where company_id = _id;
  delete from price_levels where company_id = _id;
  update audit_log set company_id = null where company_id = _id;
  update platform_audit_log set company_id = null where company_id = _id;
  update profiles set company_id = null where company_id = _id;
  delete from companies where id = _id;
end $f$;
REVOKE ALL ON FUNCTION public.platform_discard_company(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_discard_company(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.require_aal2() RETURNS void LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $f$
begin
  if coalesce(auth.jwt()->>'aal','aal1') <> 'aal2' then raise exception 'Two-step verification is required for the console' using errcode='42501'; end if;
end $f$;

CREATE OR REPLACE FUNCTION public.platform_create_company(_name text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare nid uuid; tpl uuid := '00000000-0000-0000-0000-0000000dec00';
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  perform public.require_aal2();
  if coalesce(trim(_name),'') = '' then raise exception 'Company name is required'; end if;
  insert into companies(name, created_by) values (trim(_name), auth.uid()) returning id into nid;
  insert into app_settings(company_id, company_name, company_phone, company_email, company_address) values (nid, trim(_name), null, null, null);
  insert into finance_settings(company_id) values (nid);
  insert into role_permissions(company_id, group_key, permission, allowed) select nid, group_key, permission, allowed from role_permissions where company_id is null;
  insert into status_codes(company_id, code, label, color, maps_to, sort) select nid, code, label, color, maps_to, sort from status_codes where company_id=tpl;
  insert into labor_types(company_id, name, sort) select nid, name, sort from labor_types where company_id=tpl;
  insert into assistant_roles(company_id, name, sort) select nid, name, sort from assistant_roles where company_id=tpl;
  insert into summaries(company_id, name, sort) select nid, name, sort from summaries where company_id=tpl;
  insert into payment_references(company_id, name, sort) select nid, name, sort from payment_references where company_id=tpl;
  insert into price_levels(company_id, name, sort, is_default) select nid, name, sort, is_default from price_levels where company_id=tpl and not is_demo;
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), nid, 'create_company', jsonb_build_object('name', trim(_name)));
  return nid;
end $function$;

CREATE OR REPLACE FUNCTION public.platform_enter(_company uuid, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  perform public.require_aal2();
  if coalesce(length(trim(_reason)),0) < 3 then raise exception 'A reason is required'; end if;
  if not exists(select 1 from companies where id=_company and status <> 'archived') then raise exception 'Company not found'; end if;
  update platform_sessions set ended_at=now() where user_id=auth.uid() and ended_at is null;
  insert into platform_sessions(user_id, company_id, reason, expires_at) values (auth.uid(), _company, trim(_reason), now() + interval '60 minutes');
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), _company, 'enter_workspace', jsonb_build_object('reason', trim(_reason)));
end $function$;

CREATE OR REPLACE FUNCTION public.platform_set_status(_company uuid, _status text, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  perform public.require_aal2();
  if _status not in ('active','suspended','archived') then raise exception 'invalid status'; end if;
  if coalesce(length(trim(_reason)),0) < 3 then raise exception 'A reason is required'; end if;
  update companies set status=_status, updated_at=now(),
    archived_at = case when _status='archived' then now() when _status='active' then null else archived_at end
  where id=_company;
  if not found then raise exception 'Company not found'; end if;
  update platform_sessions set ended_at=now() where company_id=_company and ended_at is null and _status <> 'active';
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), _company,
    case _status when 'active' then 'reactivate_company' when 'archived' then 'archive_company' else 'suspend_company' end,
    jsonb_build_object('reason', trim(_reason)));
end $function$;

CREATE OR REPLACE FUNCTION public.platform_update_company(_company uuid, _name text, _plan text, _slug text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare old companies%rowtype;
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  perform public.require_aal2();
  if coalesce(trim(_name),'') = '' then raise exception 'Company name is required'; end if;
  select * into old from companies where id=_company;
  if not found then raise exception 'Company not found'; end if;
  update companies set name=trim(_name), plan=coalesce(nullif(trim(_plan),''),'Standard'), slug=nullif(lower(trim(_slug)),''), updated_at=now() where id=_company;
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), _company, 'update_company',
    jsonb_build_object('name', trim(_name), 'previous_name', old.name, 'plan', _plan, 'slug', nullif(lower(trim(_slug)),'')));
end $function$;
