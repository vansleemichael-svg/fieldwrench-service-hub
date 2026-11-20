import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/** All unassignment entry points share the same atomic RPC and restore the full crew on Undo. */
export function useUnassignJob() {
  const qc = useQueryClient();
  const refresh = () => {
    for (const key of ["board", "wo", "activity", "tech-sched", "work-orders"]) void qc.invalidateQueries({ queryKey: [key] });
  };
  return useMutation({
    mutationFn: async (input: string | { id: string; expectedUpdatedAt: string }) => {
      const id = typeof input === "string" ? input : input.id;
      const { data: before, error: readError } = await supabase.from("work_orders")
        .select("id,status,status_code_id,scheduled_date,scheduled_start,scheduled_end,sort_order,updated_at,work_order_assignments(employee_id,is_lead,slot,role_id,labor_type_id)").eq("id", id).single();
      if (readError) throw readError;
      const { error } = await supabase.rpc("dispatch_apply", { _items: [{ id, action: "unassign", expected_updated_at: typeof input === "string" ? before.updated_at : input.expectedUpdatedAt }] });
      if (error) throw error;
      return before;
    },
    onSuccess: (before) => {
      refresh();
      toast.success("Job unassigned", { duration: 6000, action: { label: "Undo", onClick: async () => {
        const { error } = await supabase.rpc("dispatch_apply", { _items: [{ id: before.id, action: "restore", status: before.status, status_code_id: before.status_code_id, scheduled_date: before.scheduled_date, scheduled_start: before.scheduled_start, scheduled_end: before.scheduled_end, sort_order: before.sort_order, restore_assignments: before.work_order_assignments }] });
        if (error) toast.error("Couldn't undo: " + error.message);
        else toast.success("Assignment restored");
        refresh();
      } } });
    },
    onError: (error: Error) => { toast.error("Couldn't unassign: " + error.message); refresh(); },
  });
}