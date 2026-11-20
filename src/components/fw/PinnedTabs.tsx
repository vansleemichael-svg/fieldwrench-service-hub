import { useEffect, useRef, type ReactNode } from "react";
import { TabsList } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * Phone tab bar pinned flush under the app header (top = --app-sticky-top, 0 when unset).
 * Edge-to-edge (cancels the parent's p-3), opaque, bottom border, swipe-scrollable,
 * keeps the active tab scrolled into view. From md up it renders inline.
 */
export const pinnedTrigger =
  "min-h-11 shrink-0 snap-start rounded-none border-b-2 border-transparent px-4 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none focus-visible:ring-inset focus-visible:ring-offset-0";

export function PinnedTabsList({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reveal = () => {
      const a = el.querySelector<HTMLElement>('[data-state="active"]');
      if (!a) return;
      const l = a.offsetLeft - 16, r = a.offsetLeft + a.offsetWidth + 16;
      if (l < el.scrollLeft) el.scrollTo({ left: l, behavior: "smooth" });
      else if (r > el.scrollLeft + el.clientWidth) el.scrollTo({ left: r - el.clientWidth, behavior: "smooth" });
    };
    reveal();
    const mo = new MutationObserver(reveal);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
    return () => mo.disconnect();
  }, []);
  return (
    <div className={cn("sticky top-[var(--app-sticky-top,0px)] z-30 -mx-3 border-b border-border bg-background md:static md:z-auto md:mx-0", className)}>
      <TabsList
        ref={ref}
        aria-label={label}
        className="flex h-auto w-full snap-x justify-start gap-0 overflow-x-auto overscroll-x-contain rounded-none bg-transparent p-0 px-[max(0px,env(safe-area-inset-left))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </TabsList>
    </div>
  );
}
