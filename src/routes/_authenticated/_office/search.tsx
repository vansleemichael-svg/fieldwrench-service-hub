import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarRange, ClipboardList, Plus, Search, Users, Wrench, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

import { EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment, categorySearchFilter } from "@/lib/equipmentCategories";

export const Route = createFileRoute("/_authenticated/_office/search")({
  head: () => ({
    meta: [
      { title: "Search — FieldWrench Pro" },
      { name: "description", content: "Search customers, work orders and equipment in FieldWrench Pro." },
      { property: "og:title", content: "Search — FieldWrench Pro" },
      { property: "og:description", content: "Search customers, work orders and equipment in FieldWrench Pro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SearchPage,
});

const clean = (s: string) => s.replace(/[%,()*]/g, " ").trim();

function useDebounced(v: string, ms = 200) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function SearchPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useEquipmentCategory("office:search:equipment");
  const [q, setQ] = useState("");
  const term = clean(useDebounced(q));
  useEffect(() => { inputRef.current?.focus(); }, []);

  const { data, isFetching } = useQuery({
    queryKey: ["mobile-search", term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const like = `%${term}%`;
      const [c, l, w, e] = await Promise.all([
        supabase.from("customers").select("id,name,company,phone").or(`name.ilike.${like},company.ilike.${like},phone.ilike.${like}`).limit(8),
        supabase.from("locations").select("id,address,city,customer_id,customers(id,name)").or(`address.ilike.${like},city.ilike.${like},zip.ilike.${like}`).limit(8),
        supabase.from("work_orders").select("id,number,description,customers(name)").or(`number.ilike.${like},description.ilike.${like}`).limit(8),
        supabase.from("equipment").select("id,name,category,equipment_type,manufacturer,model,serial,locations(address,customers(name))").or(`name.ilike.${like},equipment_type.ilike.${like},model.ilike.${like},serial.ilike.${like},manufacturer.ilike.${like}${categorySearchFilter(term) ? "," + categorySearchFilter(term) : ""}`).limit(8),
      ]);
      const customers = new Map<string, { id: string; name: string; sub: string }>();
      for (const x of c.data ?? []) customers.set(x.id, { id: x.id, name: x.name, sub: [x.company, x.phone].filter(Boolean).join(" · ") });
      for (const x of l.data ?? []) {
        const cu = x.customers as { id: string; name: string } | null;
        if (cu && !customers.has(cu.id)) customers.set(cu.id, { id: cu.id, name: cu.name, sub: [x.address, x.city].filter(Boolean).join(", ") });
      }
      return { customers: [...customers.values()], wos: w.data ?? [], equipment: e.data ?? [] };
    },
  });

  const back = () => (window.history.length > 1 ? router.history.back() : router.navigate({ to: "/dispatch" }));
  const row = "flex min-h-12 items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0 hover:bg-muted focus-visible:bg-muted";
  const none = term.length >= 2 && !isFetching && data && !data.customers.length && !data.wos.length && !data.equipment.length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <form
        role="search"
        onSubmit={(e) => { e.preventDefault(); inputRef.current?.blur(); }}
        className="sticky top-0 z-10 flex shrink-0 items-center gap-1 border-b border-border bg-card px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
      >
        <button type="button" onClick={back} aria-label="Back" className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-muted">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="relative min-w-0 flex-1 p-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Search customers, addresses, phones, work orders, equipment"
            placeholder="Name, address, phone, WO #, serial…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-12 w-full rounded-md border border-input bg-background pl-10 pr-11 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" aria-label="Clear search" onClick={() => { setQ(""); inputRef.current?.focus(); }} className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]" aria-live="polite">
        {term.length < 2 && <p className="px-4 py-3 text-sm text-muted-foreground">Type at least 2 characters.</p>}
        {term.length >= 2 && isFetching && !data && <p className="px-4 py-3 text-sm text-muted-foreground">Searching…</p>}
        {none && <p className="px-4 py-3 text-sm text-muted-foreground">No matches for “{term}”.</p>}

        {!!data?.customers.length && term.length >= 2 && (
          <Group title="Customers">
            {data.customers.map((c) => (
              <Link key={c.id} to="/customers/$id" params={{ id: c.id }} className={row}>
                <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span>{c.sub && <span className="block truncate text-xs text-muted-foreground">{c.sub}</span>}</span>
              </Link>
            ))}
          </Group>
        )}
        {!!data?.wos.length && term.length >= 2 && (
          <Group title="Work orders">
            {data.wos.map((w) => (
              <Link key={w.id} to="/work-orders/$id" params={{ id: w.id }} className={row}>
                <ClipboardList className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0"><span className="block truncate font-medium"><span className="font-mono text-xs">{w.number}</span> {w.customers?.name}</span>{w.description && <span className="block truncate text-xs text-muted-foreground">{w.description}</span>}</span>
              </Link>
            ))}
          </Group>
        )}
        {!!data?.equipment.length && term.length >= 2 && (
          <Group title="Equipment">
            <EquipmentCategoryTabs items={data.equipment} value={category} onChange={setCategory} />
            {filterEquipment(data.equipment, category).map((e) => {
              const loc = e.locations as { address: string; customers: { name: string } | null } | null;
              return (
                <Link key={e.id} to="/equipment/$id" params={{ id: e.id }} className={row}>
                  <Wrench className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0"><span className="block truncate font-medium">{[e.name, e.manufacturer, e.model].filter(Boolean).join(" ") || e.equipment_type}</span><span className="block truncate text-xs text-muted-foreground">{[EQUIPMENT_CATEGORY_LABEL[e.category], e.serial && `S/N ${e.serial}`, loc?.customers?.name, loc?.address].filter(Boolean).join(" · ")}</span></span>
                </Link>
              );
            })}
          </Group>
        )}
        <Group title="Quick actions">
          <Link to="/work-orders/new" className={row}><Plus className="h-4 w-4 shrink-0 text-muted-foreground" />New work order</Link>
          <Link to="/dispatch" className={row}><CalendarRange className="h-4 w-4 shrink-0 text-muted-foreground" />Dispatch board</Link>
          <Link to="/customers" className={row}><Users className="h-4 w-4 shrink-0 text-muted-foreground" />Customers</Link>
        </Group>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mt-2">
      <h2 className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      <div className="border-y border-border bg-card">{children}</div>
    </section>
  );
}
