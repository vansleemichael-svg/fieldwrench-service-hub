import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { History, MapPin, Phone, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fullAddress, mapsUrl } from "@/lib/format";
import { EmptyState, Loading } from "@/components/fw/common";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/tech/customers")({
  head: () => ({ meta: [{ title: "Customer List — FieldWrench Pro" }, { name: "description", content: "Customers and sites you service." }, { property: "og:title", content: "Customer List — FieldWrench Pro" }, { property: "og:description", content: "Customers and sites you service." }] }),
  component: CustomerList,
});

function CustomerList() {
  const [t, setT] = useState("");
  const q = useQuery({
    queryKey: ["tech-customers", t],
    placeholderData: (p) => p,
    queryFn: async () => {
      let qb = supabase.from("customers").select("id,name,customer_number,phone,cell_phone,locations(id,label,address,city,state,zip)").order("name").limit(100);
      if (t.trim()) qb = qb.or(`name.ilike.%${t.trim()}%,company.ilike.%${t.trim()}%`);
      return (await qb).data ?? [];
    },
  });
  return (
    <div className="p-4 md:p-6">
      <h1 className="font-display text-2xl font-bold">Customer List</h1>
      <div className="relative mt-3">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={t} onChange={(e) => setT(e.target.value)} placeholder="Search customers" className="h-12 pl-8 text-base" />
      </div>
      <div className="mt-4">
        {q.isLoading ? <Loading /> : !q.data?.length ? <EmptyState title="No customers" hint="You'll see customers once you're assigned to their jobs." /> : (
          <ul className="space-y-3">
            {q.data.map((c) => (
              <li key={c.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{c.name} <span className="font-mono text-xs text-muted-foreground">#{c.customer_number}</span></p>
                  {(c.cell_phone || c.phone) && <a href={`tel:${c.cell_phone || c.phone}`} className="inline-flex min-h-10 items-center gap-1 text-sm text-primary"><Phone className="h-4 w-4" /> Call</a>}
                </div>
                <ul className="mt-2 divide-y">
                  {c.locations.map((l) => (
                    <li key={l.id} className="flex items-center gap-2 py-2 text-sm">
                      <span className="flex-1"><b>{l.label ?? "Site"}</b><span className="block text-muted-foreground">{fullAddress(l)}</span></span>
                      <a href={mapsUrl(fullAddress(l))} target="_blank" rel="noreferrer" aria-label="Directions" className="rounded p-2 text-primary hover:bg-muted"><MapPin className="h-5 w-5" /></a>
                      <Link to="/tech/sites/$id" params={{ id: l.id }} aria-label="Site history" className="rounded p-2 hover:bg-muted"><History className="h-5 w-5" /></Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
