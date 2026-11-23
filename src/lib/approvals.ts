import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type MoneyApproval = {
  id: string; work_order_id: string; invoice_id: string | null; kind: "discount" | "refund"; amount: number; reason: string;
  status: "pending" | "approved" | "rejected"; requested_by: string; decided_by: string | null; decided_at: string | null;
  decision_note: string | null; created_at: string;
};
const COLS = "id,work_order_id,invoice_id,kind,amount,reason,status,requested_by,decided_by,decided_at,decision_note,created_at";

export const woApprovalsQuery = (wo: string) => queryOptions({
  queryKey: ["approvals", "wo", wo],
  queryFn: async () => {
    const { data, error } = await supabase.from("money_approvals").select(COLS).eq("work_order_id", wo).order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as MoneyApproval[];
  },
});

export const approvalsQuery = (status: "pending" | "decided") => queryOptions({
  queryKey: ["approvals", "list", status],
  staleTime: 10_000,
  queryFn: async () => {
    let q = supabase.from("money_approvals").select(`${COLS}, work_orders(job_number,title,customers(name))`).order("created_at", { ascending: false }).limit(100);
    q = status === "pending" ? q.eq("status", "pending") : q.neq("status", "pending");
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as (MoneyApproval & { work_orders: { job_number: number; title: string | null; customers: { name: string } | null } | null })[];
  },
});

export function useRequestApproval(wo: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { kind: "discount" | "refund"; amount: number; reason: string; invoice?: string | null }) => {
      const { error } = await supabase.rpc("request_money_approval", { _wo: wo, _kind: v.kind, _amount: v.amount, _reason: v.reason, ...(v.invoice ? { _invoice: v.invoice } : {}) });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["approvals"] }),
  });
}

export function useDecideApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; note?: string; wo: string }) => {
      const { error } = await supabase.rpc("decide_money_approval", { _id: v.id, _approve: v.approve, ...(v.note ? { _note: v.note } : {}) });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["approvals"] });
      qc.invalidateQueries({ queryKey: ["wo", v.wo] });
      qc.invalidateQueries({ queryKey: ["wo-payments", v.wo] });
    },
  });
}
