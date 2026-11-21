import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";

export type ShopStop = Database["public"]["Tables"]["shop_stops"]["Row"];
export const shopStopsQuery = (companyId: string | null, date: string, employeeId: string | null = null, userId = "") => queryOptions({
  queryKey: ["shop-stops", companyId, date, employeeId, userId],
  staleTime: 5_000,
  refetchInterval: 30_000,
  refetchOnWindowFocus: "always",
  queryFn: async (): Promise<ShopStop[]> => {
    if (!companyId) return [];
    let query = supabase.from("shop_stops").select("*").eq("company_id", companyId).eq("stop_date", date);
    if (employeeId) query = query.eq("employee_id", employeeId);
    const { data, error } = await query.order("scheduled_start");
    if (error) throw error;
    return data ?? [];
  },
});
type SaveStop = Database["public"]["Functions"]["upsert_shop_stop"]["Args"];
type Change = { kind: "save"; values: SaveStop } | { kind: "clear"; employeeId: string; date: string } | { kind: "acknowledge"; id: string };
export function useShopStopChange(companyId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (change: Change) => {
      if (!companyId) throw new Error("Choose a workspace first");
      if (change.kind === "save") {
        const { data, error } = await supabase.rpc("upsert_shop_stop", change.values).single<ShopStop>();
        if (error) throw error;
        if (!data?.id) throw new Error("Shop Stop was not saved");
        return data;
      }
      if (change.kind === "clear") {
        const { data, error } = await supabase.rpc("delete_shop_stop", { _employee: change.employeeId, _date: change.date });
        if (error) throw error;
        if (!data) throw new Error("Shop Stop no longer exists");
        return null;
      }
      const { data, error } = await supabase.rpc("acknowledge_shop_stop", { _stop: change.id }).single<ShopStop>();
      if (error) throw error;
      if (!data?.acknowledged_at) throw new Error("Acknowledgement was not saved");
      return data;
    },
    onSuccess: (_row, change) => {
      void qc.invalidateQueries({ queryKey: ["shop-stops", companyId] });
      if (change.kind !== "acknowledge") void qc.invalidateQueries({ queryKey: ["leave-by", companyId] });
      toast.success(change.kind === "save" ? "Shop Stop saved" : change.kind === "clear" ? "Shop Stop cleared" : "Got it");
    },
    onError: (error) => toast.error(error.message),
  });
}