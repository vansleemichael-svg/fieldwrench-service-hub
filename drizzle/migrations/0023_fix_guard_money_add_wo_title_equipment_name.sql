-- Fix guard_money: SQL does not guarantee AND short-circuit, so `new.amount` was
-- evaluated even for work_order_line_items rows, which have no amount column.
-- Nest the field access inside the table-name branch so it only runs for payments.
CREATE OR REPLACE FUNCTION public.guard_money()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name='payments' then
    if new.amount < 0 and not public.has_permission(auth.uid(),'approve_refunds') then
      raise exception 'Refunds need a supervisor or admin';
    end if;
  end if;
  if tg_table_name='work_order_line_items' then
    if new.unit_price < 0 and not public.has_permission(auth.uid(),'approve_discounts') then
      raise exception 'Discounts need a supervisor or admin';
    end if;
  end if;
  if tg_table_name='invoices' and tg_op='UPDATE' then
    if (new.total < old.total or new.subtotal < old.subtotal) and not public.has_permission(auth.uid(),'approve_discounts') then
      raise exception 'Lowering an invoice needs a supervisor or admin';
    end if;
  end if;
  return new;
end $function$;

-- Optional short title shown in lists, dispatch tiles and the tech schedule.
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS title text;

-- Optional friendly label for a unit, e.g. "Walk-in Cooler #2".
ALTER TABLE public.equipment ADD COLUMN IF NOT EXISTS name text;