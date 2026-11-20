import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fullAddress } from "@/lib/format";
import { SiteHistory } from "@/components/fw/job/SiteHistory";

export const Route = createFileRoute("/_authenticated/tech/sites/$id")({
  head: () => ({ meta: [{ title: "Work History — FieldWrench Pro" }, { name: "description", content: "Service history for this site." }, { property: "og:title", content: "Work History — FieldWrench Pro" }, { property: "og:description", content: "Service history for this site." }] }),
  component: TechSite,
});

function TechSite() {
  const { id } = Route.useParams();
  const loc = useQuery({ queryKey: ["loc", id], queryFn: async () => (await supabase.from("locations").select("*, customers(name)").eq("id", id).maybeSingle()).data });
  return (
    <div className="p-4 md:p-6">
      <Link to="/tech" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Schedule</Link>
      <h1 className="font-display text-2xl font-bold">Work History</h1>
      {loc.data && <p className="text-sm text-muted-foreground">{loc.data.customers?.name} · {loc.data.label} · {fullAddress(loc.data)}</p>}
      <div className="mt-4"><SiteHistory locationId={id} linkTo="tech" /></div>
    </div>
  );
}
