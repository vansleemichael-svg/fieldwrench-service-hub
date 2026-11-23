CREATE TABLE public.money_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT public.current_company_id() REFERENCES public.companies(id),
  work_order_id uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('discount','refund')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_by uuid NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  result_line_id uuid REFERENCES public.work_order_line_items(id) ON DELETE SET NULL,
  result_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX money_approvals_company_status_idx ON public.money_approvals(company_id, status, created_at DESC);
CREATE INDEX money_approvals_wo_idx ON public.money_approvals(work_order_id);

REVOKE ALL ON public.money_approvals FROM anon, authenticated;
GRANT SELECT ON public.money_approvals TO authenticated;
GRANT ALL ON public.money_approvals TO service_role;
ALTER TABLE public.money_approvals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read approvals" ON public.money_approvals FOR SELECT TO authenticated
  USING (requested_by = auth.uid() OR public.can_see_wo(work_order_id)
    OR public.has_permission(auth.uid(),'approve_discounts') OR public.has_permission(auth.uid(),'approve_refunds'));
CREATE POLICY "company scope" ON public.money_approvals AS RESTRICTIVE FOR ALL TO authenticated
  USING (company_id = (SELECT public.current_company_id())) WITH CHECK (company_id = (SELECT public.current_company_id()));
CREATE POLICY "require 2fa when enrolled" ON public.money_approvals AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.mfa_ok()) WITH CHECK (public.mfa_ok());

CREATE TRIGGER money_approvals_touch BEFORE UPDATE ON public.money_approvals FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER money_approvals_audit AFTER INSERT OR UPDATE OR DELETE ON public.money_approvals FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE OR REPLACE FUNCTION public.request_money_approval(_wo uuid, _kind text, _amount numeric, _reason text, _invoice uuid DEFAULT NULL)
RETURNS public.money_approvals LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid := public.current_company_id(); r public.money_approvals;
BEGIN
  IF auth.uid() IS NULL OR c IS NULL THEN RAISE EXCEPTION 'Not signed in to a company'; END IF;
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required'; END IF;
  IF NOT public.can_see_wo(_wo) THEN RAISE EXCEPTION 'Job not found'; END IF;
  IF _kind NOT IN ('discount','refund') THEN RAISE EXCEPTION 'Unknown request type'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Amount must be more than zero'; END IF;
  IF coalesce(btrim(_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  IF _invoice IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.invoices i WHERE i.id=_invoice AND i.work_order_id=_wo AND i.company_id=c) THEN
    RAISE EXCEPTION 'Invoice does not belong to this job';
  END IF;
  INSERT INTO public.money_approvals(company_id, work_order_id, invoice_id, kind, amount, reason, requested_by)
  VALUES (c, _wo, _invoice, _kind, round(_amount,2), btrim(_reason), auth.uid()) RETURNING * INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.decide_money_approval(_id uuid, _approve boolean, _note text DEFAULT NULL)
RETURNS public.money_approvals LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid := public.current_company_id(); r public.money_approvals; line_id uuid; pay_id uuid;
BEGIN
  IF auth.uid() IS NULL OR c IS NULL THEN RAISE EXCEPTION 'Not signed in to a company'; END IF;
  IF NOT public.mfa_ok() THEN RAISE EXCEPTION 'Two-step verification required'; END IF;
  SELECT * INTO r FROM public.money_approvals WHERE id=_id AND company_id=c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF r.status <> 'pending' THEN RAISE EXCEPTION 'This request was already decided'; END IF;
  IF NOT public.has_permission(auth.uid(), CASE r.kind WHEN 'discount' THEN 'approve_discounts' ELSE 'approve_refunds' END) THEN
    RAISE EXCEPTION 'You do not have permission to decide this request';
  END IF;
  IF r.requested_by = auth.uid() AND public.user_group(auth.uid()) <> 'owner' THEN
    RAISE EXCEPTION 'Someone else must approve your own request';
  END IF;
  IF NOT _approve AND coalesce(btrim(_note),'') = '' THEN RAISE EXCEPTION 'A note is required to reject'; END IF;
  IF _approve THEN
    IF r.kind = 'discount' THEN
      INSERT INTO public.work_order_line_items(company_id, work_order_id, line_type, description, qty, unit_price, unit_cost, taxable, added_by, notes)
      VALUES (c, r.work_order_id, 'other', 'Discount', 1, -r.amount, 0, false, auth.uid(), r.reason) RETURNING id INTO line_id;
    ELSE
      INSERT INTO public.payments(company_id, work_order_id, ref_number, amount, applied_by)
      VALUES (c, r.work_order_id, 'Refund', -r.amount, auth.uid()) RETURNING id INTO pay_id;
    END IF;
  END IF;
  UPDATE public.money_approvals SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(_note),''),
    result_line_id = line_id, result_payment_id = pay_id
  WHERE id = r.id RETURNING * INTO r;
  RETURN r;
END $$;

-- view_billing stays Owner-only: presets and personal overrides can never grant it.
CREATE OR REPLACE FUNCTION public.guard_owner_only_permissions()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF new.permission = 'view_billing' AND new.allowed THEN
    RAISE EXCEPTION 'Billing access is reserved for the Owner';
  END IF;
  RETURN new;
END $$;
CREATE TRIGGER role_permissions_owner_only BEFORE INSERT OR UPDATE ON public.role_permissions FOR EACH ROW EXECUTE FUNCTION public.guard_owner_only_permissions();
CREATE TRIGGER user_overrides_owner_only BEFORE INSERT OR UPDATE ON public.user_permission_overrides FOR EACH ROW EXECUTE FUNCTION public.guard_owner_only_permissions();

CREATE OR REPLACE FUNCTION public.log_own_password_change()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.audit_log(actor, action, entity, entity_id, details, company_id)
  SELECT auth.uid(), 'password_change', 'auth.users', auth.uid()::text, '{"self":true}'::jsonb, public.current_company_id()
  WHERE auth.uid() IS NOT NULL
$$;

REVOKE ALL ON FUNCTION public.request_money_approval(uuid,text,numeric,text,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_money_approval(uuid,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_own_password_change() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_owner_only_permissions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_money_approval(uuid,text,numeric,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_money_approval(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_own_password_change() TO authenticated;