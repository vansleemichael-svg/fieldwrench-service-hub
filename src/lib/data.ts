import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { requireWritten } from "./writeSafety";
import { toDateKey, type PbCategory, type WoStatus } from "./format";
import { rangeFor, type RangeKey } from "./pricing";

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
      // parts_catalog() hides cost unless the user may see profit; technicians cannot read the raw price book.
      let q = supabase.rpc("parts_catalog").select("*").eq("active", true).order("category").order("name").limit(limit);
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
  const [job, billing] = await Promise.all([supabase
    .from("work_orders")
    .select(
      "id,company_id,number,job_number,customer_id,location_id,job_group_id,status,priority,title,description,office_notes,tech_instructions,checklist,scheduled_date,scheduled_start,scheduled_end,duration_min,sort_order,completed_at,completion_notes,signature_path,signed_by,signed_at,is_demo,created_at,updated_at,doc_type,status_code_id,summary_id,po_number,project_manager_id,price_level_id,custom,actual_start,actual_end,check_in_lat,check_in_lng,ai_summary,ai_summary_manual, customers(id,name,company,phone,notes,customer_number,first_name,billing_address,address2,billing_city,billing_state,billing_zip,county,salutation,account_manager,ref_code,home_phone,cell_phone,office_phone,fax,email,email2,tax_code_id,price_level_id,custom,misc1,misc2,misc3), locations(id,label,address,city,state,zip,access_notes,pets), job_groups(id,name,color,required_fields), work_order_assignments(id,employee_id,is_lead,slot,role_id,labor_type_id), work_order_equipment(equipment_id, equipment(*)), work_order_line_items(*), work_order_photos(*)",
    )
    .eq("id", id)
    .maybeSingle(), supabase.from("invoices").select("*").eq("work_order_id", id)]);
  if (job.error) throw job.error;
  if (billing.error) throw billing.error;
  return job.data ? { ...job.data, invoices: billing.data ?? [] } : null;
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


export const woPaymentsQuery = (id: string) => queryOptions({
  queryKey: ["wo", id, "payments"],
  staleTime: 0,
  queryFn: async () => {
    const { data, error } = await supabase.from("payments").select("*").eq("work_order_id", id);
    if (error) throw error;
    return data ?? [];
  },
});

export const boardQuery = (date: string) => queryOptions({
  queryKey: ["board", date], staleTime: 5_000,
  queryFn: async () => {
    const [day, unsched] = await Promise.all([
      supabase.from("work_orders").select(WO_LIST_SELECT).eq("scheduled_date", date).neq("status", "cancelled").order("sort_order").order("scheduled_start"),
      supabase.from("work_orders").select(WO_LIST_SELECT).eq("status", "unscheduled").order("priority", { ascending: false }).order("created_at"),
    ]);
    if (day.error) throw day.error;
    if (unsched.error) throw unsched.error;
    return { day: day.data as unknown as WoListRow[], unsched: unsched.data as unknown as WoListRow[] };
  },
});

export interface WorkOrderSearch { q?: string; status?: string; group?: string; tech?: string; from?: string; to?: string }
export const workOrdersQuery = (s: WorkOrderSearch) => queryOptions({
  queryKey: ["wo-list", s],
  queryFn: async () => {
    const resolve = (v: string) => v === "__today" ? toDateKey(new Date()) : v;
    let qb = supabase.from("work_orders").select(WO_LIST_SELECT).order("scheduled_date", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(300);
    if (s.status) qb = qb.in("status", s.status.split(",") as WoStatus[]);
    if (s.group) qb = qb.eq("job_group_id", s.group);
    if (s.from) qb = qb.gte("scheduled_date", resolve(s.from));
    if (s.to) qb = qb.lte("scheduled_date", resolve(s.to));
    if (s.q) {
      const t = s.q.replace(/[%,()]/g, " ").trim();
      const { data: cust } = await supabase.from("customers").select("id").or(`name.ilike.%${t}%,company.ilike.%${t}%,phone.ilike.%${t}%`).limit(50);
      const ids = (cust ?? []).map((c) => c.id);
      qb = qb.or([`number.ilike.%${t}%`, `title.ilike.%${t}%`, `description.ilike.%${t}%`, ids.length ? `customer_id.in.(${ids.join(",")})` : null].filter(Boolean).join(","));
    }
    const { data, error } = await qb;
    if (error) throw error;
    const rows = data as unknown as WoListRow[];
    return s.tech ? rows.filter((r) => r.work_order_assignments.some((a) => a.employee_id === s.tech)) : rows;
  },
});

export const customerDetailQuery = (id: string) => queryOptions({
  queryKey: ["customer", id],
  queryFn: async () => {
    const { data, error } = await supabase.from("customers").select("*, locations(*), work_orders(id,number,status,scheduled_date,description)").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const techScheduleQuery = (args: { range: RangeKey; inv: boolean; prop: boolean; employeeId: string | null; previewing: boolean; userId: string }) => {
  const key = `${args.range}-${args.inv}-${args.prop}`;
  const cacheKey = `fw-tech-sched-${args.userId}-${args.employeeId}-${key}`;
  return queryOptions({
    queryKey: ["tech-sched", key, args.employeeId, args.previewing, args.userId],
    staleTime: 5_000,
    queryFn: async () => {
      if (args.previewing && !args.employeeId) return [] as WoListRow[];
      try {
        const { from, to } = rangeFor(args.range, new Date());
        const types = ["work_order", ...(args.inv ? ["invoice"] : []), ...(args.prop ? ["proposal"] : [])];
        const select = args.employeeId ? `${WO_LIST_SELECT},assigned:work_order_assignments!inner(employee_id)` : WO_LIST_SELECT;
        let qb = supabase.from("work_orders").select(select).in("doc_type", types).neq("status", "cancelled").order("scheduled_date", { ascending: args.range === "today" || args.range.startsWith("next") || args.range === "tomorrow" }).order("scheduled_start").limit(2000);
        if (from) qb = qb.gte("scheduled_date", from);
        if (to) qb = qb.lte("scheduled_date", to);
        if (args.employeeId) qb = qb.eq("assigned.employee_id", args.employeeId);
        const { data, error } = await qb;
        if (error) throw error;
        if (!args.previewing) localStorage.setItem(cacheKey, JSON.stringify(data));
        return data as unknown as WoListRow[];
      } catch (error) {
        const cached = !args.previewing && !navigator.onLine ? localStorage.getItem(cacheKey) : null;
        if (cached) return JSON.parse(cached) as WoListRow[];
        throw error;
      }
    },
  });
};
