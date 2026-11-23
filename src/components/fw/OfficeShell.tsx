import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { Boxes, BadgeCheck, HardHat, CreditCard,
  BookOpen,
  CalendarRange,
  BarChart3,
  ClipboardList,
  FileUp,
  LayoutDashboard, UserCog,
  LogOut,
  Plus,
  Search,
  Settings,
  Smartphone,
  Users, Accessibility, Menu, X, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut, useMe, useSettings } from "@/lib/auth";
import { DisplayControls } from "./DisplayControls";
import { BrandMark } from "./BrandMark";
import { ActingBanner } from "./ActingBanner";
import { RolePreviewBar } from "./RolePreviewBar";
import { BRAND } from "@/lib/brand";
import { setTechPreview } from "@/lib/techPreview";
import { useEmployees } from "@/lib/data";
import { Button } from "@/components/ui/button";

import type { Permission } from "@/lib/permissions";
import { GROUP_LABEL } from "@/lib/permissions";
/** Nav items that need a permission (any of). */
const NEEDS: Record<string, Permission[]> = { "/analytics": ["view_analytics"], "/import": ["import_data"], "/inventory": ["manage_inventory"], "/workforce": ["view_workers", "manage_workers"], "/approvals": ["approve_discounts", "approve_refunds"], "/billing": ["view_billing"], "/settings": ["manage_settings", "manage_users", "manage_roles"] };
const CommandPalette = lazy(() => import("./CommandPalette").then((m) => ({ default: m.CommandPalette })));
const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, key: "d" },
  { to: "/dispatch", label: "Dispatch", icon: CalendarRange, key: "b" },
  { to: "/work-orders", label: "Work orders", icon: ClipboardList, key: "w" },
  { to: "/customers", label: "Customers", icon: Users, key: "c" },
  { to: "/equipment", label: "Equipment", icon: Wrench, key: "e" },
  { to: "/analytics", label: "Analytics", icon: BarChart3, key: "a" },
  { to: "/price-book", label: "Price book", icon: BookOpen, key: "p" },
  { to: "/inventory", label: "Inventory", icon: Boxes, key: "n" },
  { to: "/workforce", label: "Workforce", icon: HardHat, key: "f" },
  { to: "/approvals", label: "Approvals", icon: BadgeCheck, key: "v" },
  { to: "/billing", label: "Billing", icon: CreditCard, key: "l" },
  { to: "/import", label: "Data import", icon: FileUp, key: "i" },
  { to: "/settings", label: "Settings", icon: Settings, key: "s" },
  { to: "/account", label: "My preferences", icon: UserCog, key: "m" },
] as const;

export function OfficeShell() {
  const { data: me } = useMe();
  const { data: emps } = useEmployees();
  const { data: settings } = useSettings();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [path]);
  useEffect(() => {
    if (!navOpen) return;
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [navOpen]);
  const brand = settings?.brand_name ?? BRAND.name;
  const a11yPanel = (
    <section id="a11y-panel" aria-label="Accessibility and display" className="border-t border-sidebar-border bg-card px-3 py-3 text-card-foreground">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Display</h2>
        <button type="button" className="min-h-11 rounded px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-0 md:p-1" onClick={() => setA11yOpen(false)}>Close</button>
      </div>
      <DisplayControls className="md:[&_.grid]:grid-cols-1" compact />
    </section>
  );

  useEffect(() => {
    let gPressed = false;
    let timer: ReturnType<typeof setTimeout>;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (window.matchMedia("(max-width: 767px)").matches) return;
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (t.closest("input,textarea,select,[contenteditable=true]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (gPressed) {
        const item = NAV.find((n) => n.key === e.key && (!NEEDS[n.to] || (!!me && NEEDS[n.to]!.some((p) => me.can(p)))));
        if (item) navigate({ to: item.to });
        gPressed = false;
        return;
      }
      if (e.key === "g") {
        gPressed = true;
        clearTimeout(timer);
        timer = setTimeout(() => (gPressed = false), 900);
      } else if (e.key === "n") {
        navigate({ to: "/work-orders/new" });
      } else if (e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
    <ActingBanner />
    <RolePreviewBar />
    <div className="office-shell flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      {/* Phone top bar */}
      <header className={cn("z-30 shrink-0 bg-rail text-rail-foreground md:hidden", path === "/search" && "hidden")}>
        <div className="grid h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-1">
          <button type="button" aria-label="Open menu" aria-expanded={navOpen} aria-controls="office-nav" onClick={() => setNavOpen(true)} className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active">
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/dispatch" className="flex min-w-0 items-center gap-2 font-extrabold">
            <BrandMark className="shrink-0" />
            <span className="truncate">{brand}</span>
          </Link>
          <div className="flex items-center">
            <Link to="/search" aria-label="Search" className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active"><Search className="h-5 w-5" /></Link>
            <button type="button" aria-label="Accessibility and display" aria-expanded={a11yOpen} aria-controls="a11y-panel" onClick={() => setA11yOpen((v) => !v)} className={cn("grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active", a11yOpen && "bg-rail-active text-primary")}>
              <Accessibility className="h-5 w-5" />
            </button>
            <Link to="/account" aria-label="My preferences" className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active"><UserCog className="h-5 w-5" /></Link>
          </div>
        </div>
        {a11yOpen && a11yPanel}
      </header>
      {navOpen && <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setNavOpen(false)} className="fixed inset-0 z-40 bg-rail/60 md:hidden" />}
      <aside id="office-nav" className={cn(
        "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-rail text-rail-foreground shadow-lift transition-transform duration-200 md:static md:z-auto md:w-56 md:translate-x-0 md:shadow-none",
        navOpen ? "translate-x-0" : "invisible -translate-x-full shadow-none md:visible",
      )} aria-label="Navigation">
        <div className="flex items-center gap-2 px-4 py-4 font-display text-lg font-bold tracking-tight">
          <BrandMark />
          <span className="min-w-0 flex-1 truncate font-sans font-extrabold">{brand}{me?.companyName && <span className="block truncate text-xs font-medium text-rail-foreground/70">{me.companyName}</span>}</span>
          <button type="button" aria-label="Close menu" onClick={() => setNavOpen(false)} className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active md:hidden"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-3 pb-3">
          <button
            onClick={() => { setNavOpen(false); if (window.matchMedia("(max-width: 767px)").matches) navigate({ to: "/search" }); else setPaletteOpen(true); }}
            className="flex min-h-11 w-full items-center gap-2 rounded-md bg-rail-active px-2.5 py-1.5 text-sm md:min-h-0 text-rail-muted hover:text-rail-foreground"
          >
            <Search className="h-3.5 w-3.5" /> Search
            <kbd className="ml-auto font-mono text-[10px]">⌘K</kbd>
          </button>
        </div>
        <nav className="flex-1 space-y-0.5 px-2" aria-label="Main">
          {NAV.filter((n) => !NEEDS[n.to] || (!!me && NEEDS[n.to]!.some((p) => me.can(p)))).map((n) => {
            const active = path === n.to || path.startsWith(n.to + "/");
            return (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setNavOpen(false)}
                className={cn(
                  "group flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors md:min-h-0",
                  active ? "bg-rail-active text-rail-foreground" : "text-rail-muted hover:bg-rail-active hover:text-rail-foreground",
                )}
              >
                <n.icon className={cn("h-4 w-4", active && "text-primary")} />
                {n.label}
                <kbd className="ml-auto hidden font-mono text-[10px] text-rail-muted group-hover:inline">g {n.key}</kbd>
              </Link>
            );
          })}
          {me?.can("view_as_technician") && <div className="mt-4 space-y-1.5 rounded-md px-2.5 py-1.5">
            <p className="flex items-center gap-2 text-xs font-medium text-rail-muted"><Smartphone className="h-3.5 w-3.5" /> View as technician</p>
            <select aria-label="View as technician" value="" onChange={(e) => { if (!e.target.value) return; setTechPreview({ employeeId: e.target.value, allowEdit: false }); setNavOpen(false); navigate({ to: "/tech" }); }}
              className="h-11 w-full rounded-md border border-sidebar-border bg-rail-active px-2 text-sm md:h-8 md:text-xs text-rail-foreground">
              <option value="">Choose technician…</option>
              {emps?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </select>
          </div>}
        </nav>
        <div className="px-3 pb-2">
          <Button asChild size="sm" className="h-11 w-full md:h-8">
            <Link to="/work-orders/new" onClick={() => setNavOpen(false)}>
              <Plus /> New work order <kbd className="ml-auto font-mono text-[10px] opacity-70">N</kbd>
            </Link>
          </Button>
        </div>
        {a11yOpen && <div className="hidden md:block">{a11yPanel}</div>}
        <div className="flex items-center gap-2 border-t border-sidebar-border px-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{me?.name}</p>
            <p className="truncate text-xs text-rail-muted">{me?.group ? GROUP_LABEL[me.group] : ""}</p>
          </div>
          <button
            type="button"
            aria-label="Accessibility and display"
            aria-expanded={a11yOpen}
            aria-controls="a11y-panel"
            onClick={() => setA11yOpen((v) => !v)}
            className={cn("hidden rounded-md p-2 hover:bg-rail-active md:block", a11yOpen && "bg-rail-active text-primary")}
          >
            <Accessibility className="h-4 w-4" />
          </button>
          <button
            aria-label="Sign out"
            className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active md:h-auto md:w-auto md:p-2"
            onClick={async () => {
              await qc.cancelQueries();
              qc.clear();
              await signOut();
              navigate({ to: "/", replace: true });
            }}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>
      <main id="main" tabIndex={-1} className={cn("min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto focus:outline-none", ["/dashboard", "/dispatch", "/work-orders", "/work-orders/", "/customers", "/customers/"].includes(path) && "pb-24 md:pb-0")}>
        <Outlet />
      </main>
      {me?.isStaff && ["/dashboard", "/dispatch", "/work-orders", "/work-orders/", "/customers", "/customers/"].includes(path) && <Button asChild size="icon" className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] right-4 z-30 h-14 w-14 rounded-full shadow-lift md:hidden"><Link to="/work-orders/new" aria-label="New work order" title="New work order"><Plus className="h-6 w-6" /></Link></Button>}
      {paletteOpen && <Suspense fallback={null}><CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} /></Suspense>}
    </div>
    </div>
  );
}
