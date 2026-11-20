import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fullAddress } from "@/lib/format";
import { PageHeader } from "@/components/fw/common";
import { SiteHistory } from "@/components/fw/job/SiteHistory";

export const Route = createFileRoute("/_authenticated/_office/sites/$id")({
  head: () => ({ meta: [{ title: "Work History — FieldWrench Pro" }, { name: "description", content: "Full service history for a site." }, { property: "og:title", content: "Work History — FieldWrench Pro" }, { property: "og:description", content: "Full service history for a site." }] }),
  component: OfficeSite,
});

function OfficeSite() {
  const { id } = Route.useParams();
  const loc = useQuery({ queryKey: ["loc", id], queryFn: async () => (await supabase.from("locations").select("*, customers(id,name)").eq("id", id).maybeSingle()).data });
  return (
    <div>
      <PageHeader title="Work History" subtitle={loc.data ? <><Link to="/customers/$id" params={{ id: loc.data.customer_id }} className="text-primary hover:underline">{loc.data.customers?.name}</Link> · {loc.data.label} · {fullAddress(loc.data)}</> : undefined} />
      <div className="p-3 md:p-6"><SiteHistory locationId={id} customerId={loc.data?.customer_id} linkTo="office" /></div>
    </div>
  );
}
