
create or replace function public.process_document(_wo uuid, _type text) returns void language plpgsql security definer set search_path=public as $$
declare sub numeric; tx numeric; rate numeric; c uuid;
begin
  if not public.can_see_wo(_wo) then raise exception 'forbidden'; end if;
  if _type not in ('work_order','invoice','proposal') then raise exception 'invalid type'; end if;
  update work_orders set doc_type=_type where id=_wo returning customer_id into c;
  if _type='invoice' and not exists(select 1 from invoices where work_order_id=_wo) then
    select tax_rate into rate from app_settings where id=1;
    select coalesce(sum(qty*unit_price),0), coalesce(sum(case when taxable then qty*unit_price else 0 end),0) into sub, tx from work_order_line_items where work_order_id=_wo;
    tx := round(tx*coalesce(rate,0),2);
    insert into invoices(work_order_id, customer_id, status, subtotal, tax, total, issued_at, due_at, created_by)
    values (_wo, c, 'draft', sub, tx, sub+tx, current_date, current_date+30, auth.uid());
    update work_orders set status='invoiced', status_code_id=coalesce((select id from status_codes where maps_to='invoiced' order by sort limit 1), status_code_id) where id=_wo;
  end if;
  insert into work_order_activity(work_order_id, kind, message, actor) values (_wo,'status','Processed as '||replace(_type,'_',' '), auth.uid());
end $$;
revoke execute on function public.process_document(uuid,text) from anon, public;
grant execute on function public.process_document(uuid,text) to authenticated;
