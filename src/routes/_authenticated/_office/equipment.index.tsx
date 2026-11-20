import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ErrorState, Loading, PageHeader } from "@/components/fw/common";
import { Input } from "@/components/ui/input";
import { EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment } from "@/lib/equipmentCategories";

export const Route = createFileRoute("/_authenticated/_office/equipment/")({
  head: () => ({ meta: [{ title: "Equipment inventory — FieldWrench Pro" }, { name: "description", content: "Equipment across service addresses, organized by HVAC, Exhaust, Refrigeration and Hot Side." }, { property: "og:title", content: "Equipment inventory — FieldWrench Pro" }, { property: "og:description", content: "View and review equipment across all service addresses." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: EquipmentInventory,
});

function EquipmentInventory() {
  const [category, setCategory] = useEquipmentCategory("office:equipment-inventory");
  const [search, setSearch] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const query = useQuery({ queryKey: ["equipment", "inventory"], queryFn: async () => {
    const { data, error } = await supabase.from("equipment").select("*,locations(address,customers(name))").order("name");
    if (error) throw error;
    return data ?? [];
  } });
  const matching = (query.data ?? []).filter((unit) => (!reviewOnly || unit.category_review) && [unit.name, unit.equipment_type, unit.manufacturer, unit.model, unit.serial, EQUIPMENT_CATEGORY_LABEL[unit.category], unit.locations?.address, unit.locations?.customers?.name].filter(Boolean).join(" ").toLowerCase().includes(search.toLowerCase().trim()));
  const visible = filterEquipment(matching, category);
  return <div className="min-w-0">
    <PageHeader title="Equipment" />
    <div className="min-w-0 space-y-2 p-3 md:p-6">
      <Input aria-label="Search equipment" placeholder="Name, category, model, serial, address…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} />Needs category review</label>
      <EquipmentCategoryTabs items={matching} value={category} onChange={setCategory} />
      {query.isLoading ? <Loading /> : query.error ? <ErrorState error={query.error} retry={query.refetch} /> : <div className="min-w-0 rounded-md border">
        <table className="equipment-inventory-table w-full table-fixed text-sm">
          <thead className="sticky top-0 z-10 bg-card text-left"><tr><th className="p-2 font-medium">Unit</th><th className="w-28 p-2 font-medium">Category</th><th className="hidden p-2 font-medium md:table-cell">Address</th></tr></thead>
          <tbody>{visible.map((unit) => <tr key={unit.id} className="border-t hover:bg-muted/50">
            <td className="p-2"><Link to="/equipment/$id" params={{ id: unit.id }} className="block min-h-10 text-primary"><span className="block truncate font-medium">{unit.name ?? unit.equipment_type}</span><span className="block truncate text-sm text-muted-foreground">{[unit.model, unit.serial, unit.locations?.customers?.name].filter(Boolean).join(" · ")}</span></Link></td>
            <td className="p-2">{EQUIPMENT_CATEGORY_LABEL[unit.category]}{unit.category_review && <span className="block text-sm text-destructive">Review</span>}</td>
            <td className="hidden truncate p-2 md:table-cell">{unit.locations?.address}</td>
          </tr>)}</tbody>
        </table>
        {!visible.length && <p className="p-3 text-sm text-muted-foreground">No equipment matches.</p>}
      </div>}
    </div>
  </div>;
}