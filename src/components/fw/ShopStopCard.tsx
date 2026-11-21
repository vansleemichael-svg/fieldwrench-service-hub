import { Store, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type ShopStop, useShopStopChange } from "@/lib/shopStops";
import { stopEnd, timeInZone } from "@/lib/shopStopRules";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function ShopStopCard({ stop, timeZone, rideAlongName, previewing = false }: { stop: ShopStop; timeZone: string; rideAlongName?: string; previewing?: boolean }) {
  const change = useShopStopChange(stop.company_id);
  const { data: ride } = useQuery({
    queryKey: ["shop-stop-ride", stop.company_id, stop.ride_along_employee_id],
    enabled: !!stop.ride_along_employee_id,
    queryFn: async () => {
      if (!stop.ride_along_employee_id) return null;
      const { data, error } = await supabase.from("employees").select("full_name").eq("company_id", stop.company_id).eq("id", stop.ride_along_employee_id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  return <section aria-label="Your Shop Stop" className="mt-4 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold"><Store className="h-4 w-4 text-primary" />Shop Stop · {stop.stop_date}</h2><span className="tabular text-sm font-semibold">{timeInZone(stop.scheduled_start, timeZone)}–{timeInZone(stopEnd(stop), timeZone)}</span></div>
    <p className="mt-2 break-words text-sm font-medium">{stop.type}</p>
    {stop.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{stop.notes}</p>}
    {Array.isArray(stop.checklist) && stop.checklist.length > 0 && <ul className="mt-2 list-inside list-disc space-y-1 text-sm">{stop.checklist.filter((v): v is string => typeof v === "string").map((item, index) => <li key={index} className="break-words">{item}</li>)}</ul>}
    {stop.ride_along_employee_id && <p className="mt-2 text-xs text-muted-foreground">Ride-along · {rideAlongName ?? ride?.full_name ?? "Assigned"}</p>}
    {stop.acknowledged_at ? <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="h-4 w-4" />Acknowledged · {timeInZone(stop.acknowledged_at, timeZone)}</p> : !previewing && <Button size="sm" className="mt-3 min-h-11" disabled={change.isPending} onClick={() => change.mutate({ kind: "acknowledge", id: stop.id })}>Got it</Button>}
  </section>;
}