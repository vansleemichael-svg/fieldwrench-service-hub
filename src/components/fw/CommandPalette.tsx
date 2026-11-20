import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

import { EquipmentCategoryTabs, useEquipmentCategory } from "./EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment, categorySearchFilter } from "@/lib/equipmentCategories";

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const term = q.replace(/[%,()*]/g, " ").trim();
  const [category, setCategory] = useEquipmentCategory("office:palette:equipment");
  const { data } = useQuery({
    queryKey: ["palette", term],
    enabled: open && term.length >= 2,
    queryFn: async () => {
      const like = `%${term}%`;
      const [c, w, e] = await Promise.all([
        supabase.from("customers").select("id,name,company").or(`name.ilike.${like},company.ilike.${like},phone.ilike.${like}`).limit(6),
        supabase.from("work_orders").select("id,number,description,customers(name)").or(`number.ilike.${like},description.ilike.${like}`).limit(6),
        supabase.from("equipment").select("id,name,category,equipment_type,model,serial").or(`name.ilike.${like},equipment_type.ilike.${like},model.ilike.${like},serial.ilike.${like}${categorySearchFilter(term) ? "," + categorySearchFilter(term) : ""}`).limit(12),
      ]);
      return { equipment: e.data ?? [], customers: c.data ?? [], wos: w.data ?? [] };
    },
  });
  const go = (fn: () => void) => {
    onOpenChange(false);
    setQ("");
    fn();
  };
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search customers, work orders…" value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>{term.length < 2 ? "Type at least 2 characters." : "No results."}</CommandEmpty>
        {!!data?.customers.length && (
          <CommandGroup heading="Customers">
            {data.customers.map((c) => (
              <CommandItem key={c.id} value={`c-${c.id}-${c.name}`} onSelect={() => go(() => navigate({ to: "/customers/$id", params: { id: c.id } }))}>
                {c.name}
                {c.company && <span className="ml-2 text-muted-foreground">{c.company}</span>}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!!data?.wos.length && (
          <CommandGroup heading="Work orders">
            {data.wos.map((w) => (
              <CommandItem key={w.id} value={`w-${w.id}-${w.number}`} onSelect={() => go(() => navigate({ to: "/work-orders/$id", params: { id: w.id } }))}>
                <span className="font-mono text-xs">{w.number}</span>
                <span className="ml-2 truncate">{w.customers?.name}</span>
                <span className="ml-2 truncate text-muted-foreground">{w.description}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!!data?.equipment.length && <CommandGroup heading="Equipment">
          <EquipmentCategoryTabs items={data.equipment} value={category} onChange={setCategory} />
          {filterEquipment(data.equipment, category).map((unit) => <CommandItem key={unit.id} value={`${term} ${unit.id}`} onSelect={() => go(() => navigate({ to: "/equipment/$id", params: { id: unit.id } }))}>{unit.name ?? unit.equipment_type} · {unit.model} · {EQUIPMENT_CATEGORY_LABEL[unit.category]}</CommandItem>)}
        </CommandGroup>}
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => go(() => navigate({ to: "/work-orders/new" }))}>New work order</CommandItem>
          <CommandItem onSelect={() => go(() => navigate({ to: "/dispatch" }))}>Open dispatch board</CommandItem>
          <CommandItem onSelect={() => go(() => navigate({ to: "/customers" }))}>Customers</CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
