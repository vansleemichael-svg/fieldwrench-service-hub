import { cn } from "@/lib/utils";

/** Fixed app palette (matches the technician color tokens). Free color pickers are not used anywhere. */
export const SWATCHES = ["#2563EB", "#0891B2", "#16A34A", "#65A30D", "#CA8A04", "#A16207", "#DC2626", "#DB2777", "#7C3AED", "#64748B"] as const;

/** Inline row of color swatches — no native picker, no popup. */
export function Swatches({ value, onChange, label, className }: { value: string | null | undefined; onChange: (c: string) => void; label: string; className?: string }) {
  const cur = (value ?? "").toLowerCase();
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {SWATCHES.map((c, i) => {
        const on = cur === c.toLowerCase();
        return (
          <button key={c} type="button" role="radio" aria-checked={on} aria-label={`Color ${i + 1}`} onClick={() => onChange(c)}
            className={cn("h-8 w-8 rounded-md border-2 md:h-6 md:w-6", on ? "border-foreground ring-2 ring-background" : "border-transparent")}
            style={{ background: c }} />
        );
      })}
    </div>
  );
}
