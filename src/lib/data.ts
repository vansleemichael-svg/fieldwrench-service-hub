import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { requireWritten } from "./writeSafety";
import type { PbCategory } from "./format";

export const WO_LIST_SELECT =
  "id,number,job_number,doc_type,status_code_id,status,priority,title,description,ai_summary,scheduled_date,scheduled_start,scheduled_end,duration_min,sort_order,is_demo,created_at,updated_at," +
  "customers(id,name,company,phone,customer_number),locations(id,label,address,city,state,zip),job_groups(id,name,color)," +
  "work_order_assignments(employee_id,is_lead),actual_start,actual_end";

export interface WoListRow {
  ai_summary?: string | null;
  id: string;
  number: string | null;
  status: import("./format").WoStatus;
  priority: import("./format").WoPriority;
  title: string | null;
  description: string | null;
  scheduled_date: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  duration_min: number;
  sort_order: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  job_number: number;
  doc_type: string;
  status_code_id: string | null;
  customers: { id: string; name: string; company: string | null; phone: string | null; customer_number: number } | null;
  locations: { id: string; label: string | null; address: string; city: string | null; state: string | null; zip: string | null } | null;
  job_groups: { id: string; name: string; color: string } | null;
  work_order_assignments: { employee_id: string; is_lead: boolean }[];
  actual_start?: string | null;
  actual_end?: string | null;
}

export const employeesQuery = queryOptions({
  queryKey: ["employees"],
  queryFn: async () => {
    const { data, error } = await supabase.from("employees").select("*").order("full_name");
    if (error) throw error;
    return data;
  },
});
export const useEmployees = (enabled = true) => useQuery({ ...employeesQuery, enabled });

export const jobGroupsQuery = queryOptions({
  queryKey: ["job_groups"],
  queryFn: async () => {
    const { data, error } = await supabase.from("job_groups").select("*, job_group_line_items(*)").order("name");
    if (error) throw error;
    return data;
  },
});
export const useJobGroups = () => useQuery(jobGroupsQuery);

export function usePriceBookSearch(term: string, category: PbCategory | "all", limit = 50) {
  return useQuery({
    queryKey: ["pb-search", term, category, limit],
    placeholderData: (p) => p,
    queryFn: async () => {
      let q = supabase.from("price_book_items").select("*").eq("active", true).order("category").order("name").limit(limit);
      if (category !== "all") q = q.eq("category", category);
      const t = term.trim();
      if (t) q = q.or(`name.ilike.%${t}%,part_number.ilike.%${t}%,description.ilike.%${t}%`);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export async function fetchWo(id: string) {
  const { data, error } = await supabase
    .from("work_orders")
    .select(
      "*, customers(*), locations(*), job_groups(*), work_order_assignments(id,employee_id,is_lead,slot,role_id,labor_type_id), work_order_equipment(equipment_id, equipment(*)), work_order_line_items(*), work_order_photos(*), invoices(*), payments(*)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
export const woDetailQuery = (id: string) => queryOptions({ queryKey: ["wo", id], queryFn: () => fetchWo(id) });
export type WoDetail = NonNullable<Awaited<ReturnType<typeof fetchWo>>>;

export const locationEquipmentQuery = (locationId: string) =>
  queryOptions({
    queryKey: ["equipment", "loc", locationId],
    queryFn: async () => {
      const { data, error } = await supabase.from("equipment").select("*").eq("location_id", locationId).order("equipment_type");
      if (error) throw error;
      return data;
    },
  });

export const historyQuery = (args: { location?: string | undefined; equipment?: string | undefined }) =>
  queryOptions({
    queryKey: ["history", args],
    queryFn: async () => {
      const params: { _location?: string; _equipment?: string } = {};
      if (args.location) params._location = args.location;
      if (args.equipment) params._equipment = args.equipment;
      const { data, error } = await supabase.rpc("service_history", params);
      if (error) throw error;
      return data;
    },
  });

export async function logActivity(workOrderId: string, message: string, kind = "note") {
  requireWritten(await supabase.from("work_order_activity").insert({ work_order_id: workOrderId, message, kind }).select("id").single());
}
