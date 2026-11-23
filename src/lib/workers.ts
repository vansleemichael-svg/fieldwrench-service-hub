import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { WorkerInput } from "./workerRules";
import { paySchema, workerSchema } from "./workerRules";
import type { z } from "zod";

export type Worker = Tables<"workers">;
export type Pay = Tables<"worker_compensation">;
export type HrAudit = Tables<"hr_audit_log">;

export const workersQuery = queryOptions({
  queryKey: ["workers"],
  queryFn: async () => {
    const { data, error } = await supabase.from("workers").select("*").order("full_name");
    if (error) throw error;
    return data;
  },
});
export const workerQuery = (id: string) => queryOptions({
  queryKey: ["workers", id],
  queryFn: async () => {
    const { data, error } = await supabase.from("workers").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },
});
export const myWorkerQuery = (userId: string) => queryOptions({
  queryKey: ["workers", "me", userId],
  queryFn: async () => {
    const { data, error } = await supabase.from("workers").select("id,full_name,phone,email,worker_type,status,trades,hire_date,home_shop,emergency_contact_name,emergency_contact_phone").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return data;
  },
});
/** Pay goes only through the audited RPC; never cached long. */
export const payQuery = (id: string) => queryOptions({
  queryKey: ["worker-pay", id],
  staleTime: 0,
  gcTime: 0,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("get_worker_compensation", { _worker: id });
    if (error) throw error;
    return (data ?? []) as Pay[];
  },
});
export const workerAuditQuery = (id: string) => queryOptions({
  queryKey: ["worker-audit", id],
  queryFn: async () => {
    const { data, error } = await supabase.from("hr_audit_log").select("*").eq("worker_id", id).order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    return data;
  },
});
export const dispatchEmployeesQuery = queryOptions({
  queryKey: ["workers", "employees"],
  queryFn: async () => {
    const { data, error } = await supabase.from("employees").select("id,full_name,active").order("full_name");
    if (error) throw error;
    return data;
  },
});

export function useSaveWorker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input, reason }: { id: string | null; input: WorkerInput; reason?: string | undefined }) => {
      const v = workerSchema.parse(input);
      if (!id) {
        const { data, error } = await supabase.from("workers").insert(v).select("id").single();
        if (error) throw error;
        return data.id;
      }
      const { data, error } = await supabase.rpc("save_worker", { _worker: id, _changes: v, ...(reason ? { _reason: reason } : {}) });
      if (error) throw error;
      return (data as { id: string }).id;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["workers"] }); qc.invalidateQueries({ queryKey: ["worker-audit", id] }); qc.invalidateQueries({ queryKey: ["employees"] }); },
  });
}

export function useArchiveWorker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, archived, reason }: { id: string; archived: boolean; reason: string }) => {
      const { error } = await supabase.rpc("save_worker", { _worker: id, _changes: { archived }, _reason: reason });
      if (error) throw error;
      return id;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["workers"] }); qc.invalidateQueries({ queryKey: ["worker-audit", id] }); },
  });
}

export function useSetPay(worker: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: z.input<typeof paySchema>) => {
      const v = paySchema.parse(input);
      const { error } = await supabase.rpc("set_worker_compensation", { _worker: worker, _pay_type: v.pay_type, _base_rate: v.base_rate, _effective_date: v.effective_date, _reason: v.reason, ...(v.pay_notes ? { _pay_notes: v.pay_notes } : {}) });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["worker-pay", worker] }); qc.invalidateQueries({ queryKey: ["worker-audit", worker] }); },
  });
}

export function useSeedWorkers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("seed_sample_workers");
      if (error) throw error;
      return data as number;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workers"] }),
  });
}
