import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EQUIPMENT_CATEGORIES, EQUIPMENT_CATEGORY_LABEL, filterEquipment, isEquipmentCategory, type EquipmentCategory, type EquipmentFilter } from "@/lib/equipmentCategories";
import { cn } from "@/lib/utils";

export function useEquipmentCategory(screen: string) {
  const [state, setState] = useState<{ screen: string; category: EquipmentFilter }>({ screen, category: "all" });
  useEffect(() => {
    let category: EquipmentFilter = "all";
    try { const saved = sessionStorage.getItem(`equipment-category:${screen}`); if (isEquipmentCategory(saved)) category = saved; } catch { /* storage optional */ }
    setState({ screen, category });
  }, [screen]);
  const category = state.screen === screen ? state.category : "all";
  const setCategory = (next: EquipmentFilter) => {
    setState({ screen, category: next });
    try { sessionStorage.setItem(`equipment-category:${screen}`, next); } catch { /* storage optional */ }
  };
  return [category, setCategory] as const;
}

export function EquipmentCategoryTabs({ items, value, onChange }: { items: readonly { category: EquipmentCategory }[]; value: EquipmentFilter; onChange: (v: EquipmentFilter) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const reveal = () => {
      const active = container.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!active) return;
      const left = active.getBoundingClientRect().left - container.getBoundingClientRect().left;
      if (left < 0) container.scrollLeft += left;
      else if (left + active.offsetWidth > container.clientWidth) container.scrollLeft += left + active.offsetWidth - container.clientWidth;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    return () => observer.disconnect();
  }, [value]);
  const categories: EquipmentFilter[] = ["all", ...EQUIPMENT_CATEGORIES];
  return <div ref={ref} role="tablist" aria-label="Equipment categories" className="flex w-full min-w-0 gap-0.5 overflow-x-auto overscroll-x-contain border-b bg-card py-1">
    {categories.map((category, index) => <Button key={category} type="button" role="tab" variant="ghost" aria-selected={value === category} tabIndex={value === category ? 0 : -1}
      onKeyDown={(event) => {
        const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        const next = event.key === "Home" ? "all" : event.key === "End" ? "hot_side" : direction ? categories[(index + direction + categories.length) % categories.length] : undefined;
        if (next) { event.preventDefault(); onChange(next); (ref.current?.children[categories.indexOf(next)] as HTMLElement | undefined)?.focus(); }
      }}
      onClick={() => onChange(category)} className={cn("h-11 shrink-0 rounded-none border-b-2 border-transparent px-2 text-sm", value === category && "border-primary bg-accent text-accent-foreground")}>
      {category === "all" ? "All" : EQUIPMENT_CATEGORY_LABEL[category]} <span className="text-xs tabular-nums text-muted-foreground">{filterEquipment(items, category).length}</span>
    </Button>)}
  </div>;
}

export function EquipmentCategorySelect({ value, onChange, name = "category" }: { value: EquipmentCategory; onChange: (v: EquipmentCategory) => void; name?: string }) {
  return <select aria-label="Equipment category" name={name} required value={value} onChange={(e) => { if (isEquipmentCategory(e.target.value)) onChange(e.target.value); }} className="h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm">{EQUIPMENT_CATEGORIES.map((c) => <option key={c} value={c}>{EQUIPMENT_CATEGORY_LABEL[c]}</option>)}</select>;
}

export function EquipmentPicker({ items, screen, value, onChange, emptyLabel = "None", disabled, id }: { items: readonly { id: string; category: EquipmentCategory; name?: string | null; equipment_type: string; model?: string | null; serial?: string | null }[]; screen: string; value: string; onChange: (id: string) => void; emptyLabel?: string; disabled?: boolean; id?: string }) {
  const [category, setCategory] = useEquipmentCategory(screen);
  const visible = filterEquipment(items, category);
  const selected = items.find((item) => item.id === value);
  return <div className="min-w-0 space-y-1">
    <EquipmentCategoryTabs items={items} value={category} onChange={setCategory} />
    <select id={id} aria-label="Equipment" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm">
      <option value="">{emptyLabel}</option>
      {selected && !visible.some((item) => item.id === selected.id) && <option value={selected.id}>{selected.name ?? selected.equipment_type} · {EQUIPMENT_CATEGORY_LABEL[selected.category]}</option>}
      {visible.map((item) => <option key={item.id} value={item.id}>{[item.name ?? item.equipment_type, item.model, item.serial].filter(Boolean).join(" · ")}</option>)}
    </select>
  </div>;
}