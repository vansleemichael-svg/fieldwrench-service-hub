import { useEffect, useId } from "react";
import { DEFAULT_PREFS, applyDisplay, usePrefs, useSavePrefs, type Density, type TextSize, type ThemePref } from "@/lib/techColors";
import { cn } from "@/lib/utils";

const sel = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

/** Applies the signed-in user's saved display prefs on every device. Render once inside the signed-in layout. */
export function DisplaySync() {
  const { data } = usePrefs();
  useEffect(() => { if (data) applyDisplay(data); }, [data]);
  return null;
}

/** Inline display & accessibility settings. `basic` = theme, text size, high contrast only (technician app). */
export function DisplayControls({ basic = false, compact = false, className }: { basic?: boolean; compact?: boolean; className?: string }) {
  const { data } = usePrefs();
  const p = data ?? DEFAULT_PREFS;
  const save = useSavePrefs();
  const id = useId();
  const Toggle = ({ k, label, hint }: { k: "high_contrast" | "reduce_motion" | "readable_font"; label: string; hint: string }) => (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 text-sm", compact && "items-center")}>
      <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--primary)]" checked={p[k]} onChange={(e) => save.mutate({ [k]: e.target.checked })} aria-describedby={`${id}-${k}`} />
      <span><span className="font-medium">{label}</span><span id={`${id}-${k}`} className={cn("block text-xs text-muted-foreground", compact && "sr-only md:not-sr-only")}>{hint}</span></span>
    </label>
  );
  return (
    <div className={cn(compact ? "space-y-1 md:space-y-3" : "space-y-3", className)} aria-busy={save.isPending}>
      <div className={cn("grid gap-3", compact ? "grid-cols-2" : "sm:grid-cols-2")}>
        <label className="space-y-1 text-sm">
          <span className="block text-xs font-medium text-muted-foreground">Theme</span>
          <select className={sel} value={p.theme} onChange={(e) => save.mutate({ theme: e.target.value as ThemePref })}>
            <option value="system">Match device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs font-medium text-muted-foreground">Text size</span>
          <select className={sel} value={p.text_size} onChange={(e) => save.mutate({ text_size: e.target.value as TextSize })}>
            <option value="normal">Normal</option>
            <option value="large">Large</option>
            <option value="xl">Extra large</option>
          </select>
        </label>
        {!basic && (
          <label className="space-y-1 text-sm">
            <span className="block text-xs font-medium text-muted-foreground">Density</span>
            <select className={sel} value={p.density} onChange={(e) => save.mutate({ density: e.target.value as Density })}>
              <option value="auto">Automatic</option>
              <option value="compact">Compact</option>
              <option value="comfortable">Comfortable</option>
            </select>
            <span className="block text-[11px] text-muted-foreground">Automatic uses Compact on phones.</span>
          </label>
        )}
      </div>
      <Toggle k="high_contrast" label="High contrast" hint="Stronger text, borders and focus outlines." />
      {!basic && <Toggle k="reduce_motion" label="Reduce motion" hint="Turns off animations and transitions." />}
      {!basic && <Toggle k="readable_font" label="Easier reading spacing" hint="Wider letter, word and line spacing (dyslexia-friendly)." />}
      <p className="sr-only" aria-live="polite">{save.isSuccess ? "Display settings saved" : ""}</p>
    </div>
  );
}
