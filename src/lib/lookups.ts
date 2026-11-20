import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** The schedule needs only status codes, not ten unrelated administration lists. */
export const statusCodesQuery = queryOptions({
  queryKey: ["status-codes"],
  staleTime: 5 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.from("status_codes").select("*").order("sort");
    if (error) throw error;
    return data ?? [];
  },
});
export const useStatusCodes = () => useQuery(statusCodesQuery);

/** All small editable lists (status codes, summaries, price levels…) in one cached query. */
export const lookupsQuery = queryOptions({
  queryKey: ["lookups"],
  staleTime: 5 * 60_000,
  queryFn: async () => {
    const [sc, su, pm, pr, tc, ar, lt, udf, pl, il] = await Promise.all([
      supabase.from("status_codes").select("*").order("sort"),
      supabase.from("summaries").select("*").order("sort"),
      supabase.from("project_managers").select("*").order("sort"),
      supabase.from("payment_references").select("*").order("sort"),
      supabase.from("tax_codes").select("*").order("code"),
      supabase.from("assistant_roles").select("*").order("sort"),
      supabase.from("labor_types").select("*").order("sort"),
      supabase.from("udf_definitions").select("*").eq("active", true).order("sort"),
      supabase.from("price_levels").select("*").order("sort"),
      supabase.from("inventory_locations").select("*, employees(full_name)").order("kind").order("name"),
    ]);
    const err = [sc, su, pm, pr, tc, ar, lt, udf, pl, il].find((r) => r.error)?.error;
    if (err) throw err;
    return {
      statusCodes: sc.data!, summaries: su.data!, projectManagers: pm.data!, paymentRefs: pr.data!, taxCodes: tc.data!,
      assistantRoles: ar.data!, laborTypes: lt.data!, udfs: udf.data!, priceLevels: pl.data!, inventoryLocations: il.data!,
      defaultLevelId: pl.data!.find((l) => l.is_default)?.id ?? pl.data![0]?.id ?? null,
    };
  },
});
export const useLookups = () => useQuery(lookupsQuery);
export type Lookups = NonNullable<ReturnType<typeof useLookups>["data"]>;

export async function levelPricesFor(itemIds: string[]) {
  if (!itemIds.length) return [];
  const { data } = await supabase.from("price_level_prices").select("*").in("item_id", itemIds);
  return data ?? [];
}
