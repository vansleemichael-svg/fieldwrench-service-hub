create or replace function public.log_assignment()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare n text;
begin
  if tg_op='DELETE' then
    -- when the work order itself is being deleted, its assignments cascade and there is nothing to log against
    if not exists (select 1 from public.work_orders where id=old.work_order_id) then return old; end if;
    select full_name into n from public.employees where id=old.employee_id;
    insert into public.work_order_activity(work_order_id,kind,message) values (old.work_order_id,'assignment','Unassigned '||coalesce(n,'technician'));
    return old;
  end if;
  select full_name into n from public.employees where id=new.employee_id;
  if tg_op='INSERT' then
    insert into public.work_order_activity(work_order_id,kind,message) values (new.work_order_id,'assignment','Assigned '||coalesce(n,'technician')||case when new.is_lead then ' (lead)' else '' end);
  end if;
  return new;
end $$;