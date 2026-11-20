create or replace function public.delete_work_order(_wo uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare n text;
begin
  if not public.has_permission(auth.uid(),'delete_records') or not public.mfa_ok() then
    raise exception 'forbidden';
  end if;
  select number into n from public.work_orders where id=_wo;
  if n is null then raise exception 'Work order not found'; end if;
  -- remove stored photo/signature files for this work order
  delete from storage.objects where bucket_id='field-media' and name like 'wo/' || _wo::text || '/%';
  -- child rows (line items, assignments, activity, time entries, equipment links, photo records, invoices, payments) cascade;
  -- the audit_delete trigger logs the deleted row
  delete from public.work_orders where id=_wo;
  perform public.write_audit('delete_work_order','work_orders',_wo::text, jsonb_build_object('number', n));
end $$;

grant execute on function public.delete_work_order(uuid) to authenticated;