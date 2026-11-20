ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'Standard';
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.companies DROP CONSTRAINT companies_status_check;
ALTER TABLE public.companies ADD CONSTRAINT companies_status_check CHECK (status = ANY (ARRAY['active','suspended','archived']));
ALTER TABLE public.platform_sessions ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '60 minutes');
ALTER TABLE public.platform_sessions ADD COLUMN IF NOT EXISTS reason text;

CREATE OR REPLACE FUNCTION public.acting_company(_user_id uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select s.company_id from public.platform_sessions s
  where s.user_id=_user_id and s.ended_at is null and s.expires_at > now()
    and exists(select 1 from public.platform_admins p where p.user_id=_user_id)
  order by s.started_at desc limit 1 $$;

CREATE OR REPLACE FUNCTION public.acting_expires_at() RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select s.expires_at from public.platform_sessions s
  where s.user_id=auth.uid() and s.ended_at is null and s.expires_at > now()
  order by s.started_at desc limit 1 $$;
GRANT EXECUTE ON FUNCTION public.acting_expires_at() TO authenticated;

CREATE OR REPLACE FUNCTION public.login_context() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
declare uid uuid := auth.uid(); g text; cid uuid; perms jsonb;
begin
  if uid is null then raise exception 'Unauthorized' using errcode = '42501'; end if;
  if not public.mfa_ok() then raise exception 'Two-step verification required' using errcode = '42501'; end if;
  g := public.user_group(uid);
  cid := public.current_company_id();
  if cid is null then g := null; end if;
  select coalesce(jsonb_object_agg(permission, allowed), '{}'::jsonb) into perms
  from (
    select permission, allowed from public.role_permissions where group_key = g and company_id = cid
      and permission not in (select permission from public.user_permission_overrides where user_id = uid)
    union all
    select permission, allowed from public.user_permission_overrides where user_id = uid
  ) effective;
  return jsonb_build_object(
    'user_id', uid, 'group', g,
    'roles', coalesce((select jsonb_agg(role) from public.user_roles where user_id = uid and cid is not null), '[]'::jsonb),
    'name', (select full_name from public.profiles where id = uid),
    'email', (select email from public.profiles where id = uid),
    'employee_id', (select id from public.employees where user_id = uid and company_id = cid limit 1),
    'initials', (select initials from public.employees where user_id = uid and company_id = cid limit 1),
    'permissions', perms,
    'company_id', cid,
    'company_name', (select name from public.companies where id = cid),
    'acting', public.acting_company(uid) is not null,
    'acting_expires_at', public.acting_expires_at(),
    'platform_admin', public.is_platform_admin(uid),
    'company_suspended', exists(select 1 from public.companies c where c.id = public.user_company(uid) and c.status in ('suspended','archived'))
  );
end $$;

DROP FUNCTION IF EXISTS public.platform_enter(uuid);
CREATE FUNCTION public.platform_enter(_company uuid, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(length(trim(_reason)),0) < 3 then raise exception 'A reason is required'; end if;
  if not exists(select 1 from companies where id=_company and status <> 'archived') then raise exception 'Company not found'; end if;
  update platform_sessions set ended_at=now() where user_id=auth.uid() and ended_at is null;
  insert into platform_sessions(user_id, company_id, reason, expires_at) values (auth.uid(), _company, trim(_reason), now() + interval '60 minutes');
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), _company, 'enter_workspace', jsonb_build_object('reason', trim(_reason)));
end $$;
REVOKE ALL ON FUNCTION public.platform_enter(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_enter(uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.platform_set_status(uuid, text);
CREATE FUNCTION public.platform_set_status(_company uuid, _status text, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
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
end $$;
REVOKE ALL ON FUNCTION public.platform_set_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_update_company(_company uuid, _name text, _plan text, _slug text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare old companies%rowtype;
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(trim(_name),'') = '' then raise exception 'Company name is required'; end if;
  select * into old from companies where id=_company;
  if not found then raise exception 'Company not found'; end if;
  update companies set name=trim(_name), plan=coalesce(nullif(trim(_plan),''),'Standard'), slug=nullif(lower(trim(_slug)),''), updated_at=now() where id=_company;
  insert into platform_audit_log(actor, company_id, action, details) values (auth.uid(), _company, 'update_company',
    jsonb_build_object('name', trim(_name), 'previous_name', old.name, 'plan', _plan, 'slug', nullif(lower(trim(_slug)),'')));
end $$;
REVOKE ALL ON FUNCTION public.platform_update_company(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_company(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.company_member_ids(_company uuid) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select user_id from user_roles where company_id=_company
  union select id from profiles where company_id=_company
  union select user_id from employees where company_id=_company and user_id is not null $$;
REVOKE ALL ON FUNCTION public.company_member_ids(uuid) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.platform_companies();
CREATE FUNCTION public.platform_companies() RETURNS TABLE(id uuid, name text, slug text, plan text, status text, is_demo boolean, created_at timestamptz, user_count integer, wo_count integer, last_activity timestamptz, open_invites integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id, c.name, c.slug, c.plan, c.status, c.is_demo, c.created_at,
    (select count(*)::int from public.company_member_ids(c.id)),
    (select count(*)::int from work_orders w where w.company_id=c.id),
    greatest((select max(a.created_at) from work_order_activity a where a.company_id=c.id),
             (select max(a.created_at) from audit_log a where a.company_id=c.id),
             (select max(a.created_at) from platform_audit_log a where a.company_id=c.id)),
    (select count(*)::int from auth.users u join public.company_member_ids(c.id) m on m=u.id where u.last_sign_in_at is null and u.invited_at is not null)
  from companies c order by c.created_at;
end $$;
REVOKE ALL ON FUNCTION public.platform_companies() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_companies() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_company_users(_company uuid) RETURNS TABLE(user_id uuid, full_name text, email text, role text, preset text, invited_at timestamptz, last_sign_in_at timestamptz, pending boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select m.id, p.full_name, coalesce(p.email, u.email::text), r.role::text, r.preset, u.invited_at, u.last_sign_in_at,
    (u.invited_at is not null and u.last_sign_in_at is null)
  from (select company_member_ids as id from public.company_member_ids(_company)) m
  left join profiles p on p.id=m.id
  left join auth.users u on u.id=m.id
  left join lateral (select role, preset from user_roles where user_roles.user_id=m.id and company_id=_company limit 1) r on true
  order by 8 desc, 2;
end $$;
REVOKE ALL ON FUNCTION public.platform_company_users(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_company_users(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_activity_page(_company uuid DEFAULT NULL, _actor uuid DEFAULT NULL, _action text DEFAULT NULL, _from date DEFAULT NULL, _to date DEFAULT NULL, _page integer DEFAULT 0)
RETURNS TABLE(created_at timestamptz, company_id uuid, company_name text, actor uuid, actor_name text, source text, action text, entity text, details jsonb, n integer, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  with raw as (
    select p.created_at, p.company_id, p.actor, 'platform'::text src, p.action, null::text entity, p.details from platform_audit_log p
    union all
    select a.created_at, a.company_id, a.actor, 'company'::text, a.action, a.entity, a.details from audit_log a
  ), f as (
    select * from raw r
    where (_company is null or r.company_id=_company) and (_actor is null or r.actor=_actor)
      and (_action is null or r.action=_action)
      and (_from is null or r.created_at >= _from) and (_to is null or r.created_at < _to + 1)
  ), g as (
    select f.created_at, f.company_id, f.actor, f.src, f.action, f.entity, (array_agg(f.details))[1] details, count(*)::int n
    from f group by f.created_at, f.company_id, f.actor, f.src, f.action, f.entity
  )
  select g.created_at, g.company_id, c.name, g.actor, pr.full_name, g.src, g.action, g.entity, g.details, g.n, count(*) over ()
  from g left join companies c on c.id=g.company_id left join profiles pr on pr.id=g.actor
  order by g.created_at desc limit 50 offset greatest(_page,0)*50;
end $$;
REVOKE ALL ON FUNCTION public.platform_activity_page(uuid, uuid, text, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_activity_page(uuid, uuid, text, date, date, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_activity_filters() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'actions', (select coalesce(jsonb_agg(distinct a), '[]') from (select action a from platform_audit_log union select action from audit_log) x),
    'actors', (select coalesce(jsonb_agg(jsonb_build_object('id', x.actor, 'name', coalesce(p.full_name, p.email, 'Unknown'))), '[]')
               from (select distinct actor from platform_audit_log where actor is not null union select distinct actor from audit_log where actor is not null) x
               left join profiles p on p.id=x.actor));
end $$;
GRANT EXECUTE ON FUNCTION public.platform_activity_filters() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_overview() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
declare d0 date := current_date - 29;
begin
  if not public.is_platform_admin(auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'companies', (select count(*) from companies where status <> 'archived'),
    'active_users', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '30 days' and not exists(select 1 from platform_admins p where p.user_id=u.id)),
    'jobs_week', (select count(*) from work_orders where created_at > now() - interval '7 days'),
    'open_invites', (select count(*) from auth.users where invited_at is not null and last_sign_in_at is null),
    'series', (select jsonb_agg(jsonb_build_object(
        'day', d,
        'companies', (select count(*) from companies c where c.created_at::date <= d and (c.archived_at is null or c.archived_at::date > d)),
        'active_users', (select count(distinct x.actor) from (select actor, created_at from audit_log union all select actor, created_at from work_order_activity) x where x.created_at::date = d and x.actor is not null),
        'jobs', (select count(*) from work_orders w where w.created_at::date between d - 6 and d),
        'invites', (select count(*) from auth.users u where u.invited_at::date <= d and (u.last_sign_in_at is null or u.last_sign_in_at::date > d))
      ) order by d) from generate_series(d0, current_date, interval '1 day') g(d0x) cross join lateral (select g.d0x::date d) dd)
  );
end $$;
GRANT EXECUTE ON FUNCTION public.platform_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.flush_notification_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$ DECLARE w public.work_orders%rowtype; final_ids uuid[]; emp uuid; uid uuid; typ text; msg text; tz text; customer text; address text; label text; old_time text; new_time text; changed boolean; BEGIN
 SELECT * INTO w FROM public.work_orders WHERE id=NEW.work_order_id;
 DELETE FROM public.notification_changes WHERE transaction_id=NEW.transaction_id AND work_order_id=NEW.work_order_id;
 IF NOT FOUND OR w.id IS NULL THEN RETURN NULL; END IF;
 final_ids:=public.job_notification_recipients(w.id);
 changed:=(NEW.before_date,NEW.before_start,NEW.before_end) IS DISTINCT FROM (w.scheduled_date,w.scheduled_start,w.scheduled_end);
 SELECT time_zone INTO tz FROM public.app_settings WHERE company_id=w.company_id; tz:=coalesce(tz,'America/New_York');
 SELECT c.name INTO customer FROM public.customers c WHERE c.id=w.customer_id;
 SELECT concat_ws(', ',l.address,l.city,l.state,l.zip) INTO address FROM public.locations l WHERE l.id=w.location_id;
 label:=coalesce(w.number,'#'||w.job_number::text);
 old_time:=coalesce(to_char(NEW.before_start AT TIME ZONE tz,'Mon DD YYYY FMHH12:MI AM'),NEW.before_date::text,'unscheduled')||CASE WHEN NEW.before_end IS NOT NULL THEN '–'||to_char(NEW.before_end AT TIME ZONE tz,'FMHH12:MI AM') ELSE '' END;
 new_time:=coalesce(to_char(w.scheduled_start AT TIME ZONE tz,'Mon DD YYYY FMHH12:MI AM'),w.scheduled_date::text,'unscheduled')||CASE WHEN w.scheduled_end IS NOT NULL THEN '–'||to_char(w.scheduled_end AT TIME ZONE tz,'FMHH12:MI AM') ELSE '' END;
 FOR emp IN SELECT DISTINCT unnest(NEW.before_recipients||final_ids) LOOP
   typ:=NULL;
   IF emp=ANY(NEW.before_recipients) AND NOT(emp=ANY(final_ids)) THEN
     typ:='removed'; msg:='Job '||label||' was moved off your schedule';
     UPDATE public.time_entries SET clock_out=clock_timestamp() WHERE work_order_id=w.id AND clock_out IS NULL AND (employee_id=emp OR user_id=(SELECT user_id FROM public.employees WHERE id=emp));
   ELSIF emp=ANY(final_ids) AND NOT(emp=ANY(NEW.before_recipients)) THEN typ:='assigned'; msg:='New job: '||label||', '||coalesce(customer,'')||', '||coalesce(address,'')||', '||new_time;
   ELSIF changed THEN typ:='rescheduled'; msg:='Job '||label||' moved from '||old_time||' to '||new_time;
   END IF;
   SELECT user_id INTO uid FROM public.employees WHERE id=emp;
   IF typ IS NOT NULL AND uid IS NOT NULL AND uid IS DISTINCT FROM NEW.actor THEN
     INSERT INTO public.notifications(recipient_employee_id,recipient_user_id,work_order_id,type,message,payload,company_id) VALUES(emp,uid,w.id,typ,msg,jsonb_build_object('version',1,'job_number',label,'customer',customer,'address',address,'time_zone',tz,'before_date',NEW.before_date,'before_start',NEW.before_start,'before_end',NEW.before_end,'scheduled_date',w.scheduled_date,'scheduled_start',w.scheduled_start,'scheduled_end',w.scheduled_end),w.company_id);
   END IF;
 END LOOP;
 IF changed THEN INSERT INTO public.work_order_activity(work_order_id,kind,message,actor,company_id) VALUES(w.id,'schedule','Rescheduled from '||old_time||' to '||new_time||' ('||tz||')',NEW.actor,w.company_id); END IF;
 RETURN NULL;
END $function$;