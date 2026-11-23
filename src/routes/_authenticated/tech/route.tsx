import { createPortal } from "react-dom";
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Truck, Coffee, Home, X, LayoutDashboard, LogIn, LogOut, Menu, Timer, Users, WifiOff, Settings, Bell, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery, signOut, useMe, useSettings } from "@/lib/auth";
import { registerServiceWorker } from "@/lib/pwa";
import { BrandMark } from "@/components/fw/BrandMark";
import { BRAND } from "@/lib/brand";
import { setTechPreview, useTechIdentity } from "@/lib/techPreview";
import { useEmployees } from "@/lib/data";
import { useNotifications, useTechLive } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { ActingBanner } from "@/components/fw/ActingBanner";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/tech")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/tech/login" });
    if (me.suspended) throw redirect({ to: "/pending" });
    if (!me.isTech && !me.isStaff) throw redirect({ to: "/pending" });
  },
  head: () => ({
    meta: [{ title: "Technician — FieldWrench Pro" }, { name: "description", content: "Your job schedule." }, { property: "og:title", content: "Technician — FieldWrench Pro" }, { property: "og:description", content: "Technician app." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "apple-mobile-web-app-capable", content: "yes" }, { name: "mobile-web-app-capable", content: "yes" }],
    links: [{ rel: "manifest", href: "/manifest.webmanifest" }, { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" }],
  }),
  component: TechLayout,
});

/** Open time clock entries for the signed-in user (work shift and/or break). */
function useClock(reason: string) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["clock", me?.companyId, me?.userId],
    enabled: !!me?.companyId,
    refetchInterval: 60_000,
    queryFn: async () => {
      if (!me?.companyId) return [];
      const { data, error } = await supabase.from("time_clock_entries").select("*").eq("company_id", me.companyId).eq("user_id", me.userId).is("ended_at", null).order("started_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const work = q.data?.find((e) => e.kind === "work");
  const brk = q.data?.find((e) => e.kind === "break");
  const act = useMutation({
    mutationFn: async (a: "in" | "out" | "break" | "endBreak") => {
      if (!me?.companyId) throw new Error("Choose a workspace before recording a punch");
      const companyId = me.companyId;
      if (q.isPending || q.isError) throw new Error("Your punches could not be loaded; please try again");
      if (me.isStaff && !reason.trim()) throw new Error("A reason is required for staff punch changes");
      const now = new Date().toISOString();
      const start = async (kind: "work" | "break") => {
        if (me.isStaff) {
          const { data, error } = await supabase.rpc("staff_save_punch", {
            _user: me.userId, _kind: kind, _reason: reason.trim(),
            ...(me.employeeId ? { _employee: me.employeeId } : {}),
          });
          if (error) throw error;
          if (!data) throw new Error("The punch was not saved");
        } else {
          const { data, error } = await supabase.from("time_clock_entries").insert({ company_id: companyId, user_id: me.userId, kind, employee_id: me.employeeId ?? null }).select("id").single();
          if (error) throw error;
          if (!data) throw new Error("The punch was not saved");
        }
      };
      if (a === "in") return start("work");
      if (a === "break") {
        if (!work) await start("work");
        await start("break");
        return;
      }
      const entries = (q.data ?? []).filter((entry) => a !== "endBreak" || entry.kind === "break");
      if (entries.length === 0) throw new Error("No open punch was found");
      for (const entry of entries) {
        if (me.isStaff) {
          const { data, error } = await supabase.rpc("staff_save_punch", {
            _entry: entry.id, _user: me.userId, _kind: entry.kind,
            _start: entry.started_at, _end: now, _reason: reason.trim(),
            ...(entry.employee_id ? { _employee: entry.employee_id } : {}),
          });
          if (error) throw error;
          if (!data) throw new Error("The punch was not saved");
        } else {
          const { data, error } = await supabase.from("time_clock_entries").update({ ended_at: now }).eq("company_id", companyId).eq("user_id", me.userId).eq("id", entry.id).is("ended_at", null).select("id").single();
          if (error) throw error;
          if (!data) throw new Error("The punch was not saved");
        }
      }
    },
    onSuccess: (_d, a) => { toast.success(a === "in" ? "Clocked in" : a === "out" ? "Clocked out" : a === "break" ? "Break started" : "Break ended"); qc.invalidateQueries({ queryKey: ["clock"] }); },
    onError: (e) => { toast.error((e as Error).message); qc.invalidateQueries({ queryKey: ["clock"] }); },
  });
  return { work, brk, act };
}

const since = (iso: string) => { const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };

function TechLayout() {
  useTechLive();
  const { data: notifications } = useNotifications();
  const unread = notifications?.filter((n) => !n.read_at).length ?? 0;
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [online, setOnline] = useState(true);
  const [clockReason, setClockReason] = useState("");
  const { work, brk, act } = useClock(clockReason);
  const ident = useTechIdentity();
  const { data: emps } = useEmployees(ident.previewing);
  const backToOffice = () => { setTechPreview(null); navigate({ to: "/dispatch" }); };
  useEffect(() => { registerServiceWorker(); }, []);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  const logout = async () => { await qc.cancelQueries(); qc.clear(); await signOut(); navigate({ to: "/tech/login", replace: true }); };
  const [menu, setMenu] = useState(false);
  const clockAction = (action: "in" | "out" | "break" | "endBreak") => act.mutate(action, {
    onSuccess: () => { setMenu(false); setClockReason(""); },
  });
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const h = headerRef.current;
    if (!h) return;
    const set = () => document.documentElement.style.setProperty("--app-sticky-top", `${h.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(h);
    return () => { ro.disconnect(); document.documentElement.style.removeProperty("--app-sticky-top"); };
  }, []);
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!menu) return;
    const html = document.documentElement, body = document.body;
    const y = window.scrollY;
    const prev = [html.style.overflow, body.style.overflow, body.style.overscrollBehavior, body.style.position, body.style.top, body.style.width];
    html.style.overflow = "hidden"; body.style.overflow = "hidden"; body.style.overscrollBehavior = "none";
    body.style.position = "fixed"; body.style.top = `-${y}px`; body.style.width = "100%";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", onKey);
    return () => { html.style.overflow = prev[0] ?? ""; body.style.overflow = prev[1] ?? ""; body.style.overscrollBehavior = prev[2] ?? ""; body.style.position = prev[3] ?? ""; body.style.top = prev[4] ?? ""; body.style.width = prev[5] ?? ""; window.scrollTo(0, y); window.removeEventListener("keydown", onKey); };
  }, [menu]);
  const item = "flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left text-base hover:bg-rail-active [&_svg]:h-5 [&_svg]:w-5";
  const headerInner = (
    <>
        <button type="button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)} className="rounded-md p-2 hover:bg-rail-active">{menu ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}</button>
        <Link to="/tech" className="flex items-center gap-2 font-display text-lg font-bold">
          <BrandMark />
          <span className="font-sans font-extrabold">{settings?.brand_name ?? BRAND.name}</span>
        </Link>
        {ident.previewing ? <span className="ml-auto" /> : <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-medium ${brk ? "bg-warning text-foreground" : work ? "bg-success text-primary-foreground" : "bg-rail-active text-rail-muted"}`}>
          {brk ? `On break ${since(brk.started_at)}` : work ? `On the clock ${since(work.started_at)}` : "Clocked out"}
        </span>}
        <Button asChild variant="ghost" size="icon" className="relative h-11 w-11 shrink-0 text-rail-foreground hover:bg-rail-active"><Link to="/tech/notifications" aria-label={`Notifications, ${unread} unread`}><Bell className="h-5 w-5" />{unread > 0 && <span className="absolute right-0 top-0 rounded bg-primary px-1 text-xs font-bold text-primary-foreground">{unread > 99 ? "99+" : unread}</span>}</Link></Button>
    </>
  );
  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background pb-[env(safe-area-inset-bottom)] md:max-w-7xl">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      <ActingBanner />
      <header ref={headerRef} className="sticky top-0 z-40 flex items-center gap-2 bg-rail px-3 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-rail-foreground">
        {headerInner}
      </header>
      {menu && typeof document !== "undefined" && createPortal(
        <nav aria-label="Main menu" className="fixed inset-x-0 top-0 z-[100] mx-auto flex h-dvh max-h-dvh max-w-xl flex-col bg-rail text-rail-foreground md:max-w-7xl">
          <div className="flex shrink-0 items-center gap-2 border-b border-rail-active px-3 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">{headerInner}</div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-1">
            <p className="px-3 pb-1 text-xs text-rail-muted">{me?.name}</p>
            <Link to="/tech" className={item}><Home /> Home</Link>
            <Link to="/tech/customers" className={item}><Users /> Customers</Link>
            <Link to="/tech/truck" className={item}><Truck /> My truck</Link>
            <Link to="/tech/profile" className={item}><UserRound /> My profile</Link>
            <Link to="/tech/settings" className={item} onClick={() => setMenu(false)}><Settings /> Settings</Link>
            <div className="my-1 border-t border-rail-active" />
            {!ident.previewing && me?.isStaff && <div className="px-3 py-2">
              <label htmlFor="clock-reason" className="mb-1 block text-sm font-medium">Punch reason</label>
              <Input id="clock-reason" value={clockReason} onChange={(e) => setClockReason(e.target.value)} disabled={act.isPending} className="min-h-11 border-rail-muted bg-rail text-rail-foreground placeholder:text-rail-muted" />
            </div>}
            {!ident.previewing && <Button type="button" variant="ghost" disabled={act.isPending} className={`${item} justify-start font-normal`} onClick={() => clockAction(work ? "out" : "in")}>{work ? <><LogOut /> Clock out</> : <><LogIn /> Clock in</>}</Button>}
            {!ident.previewing && <Button type="button" variant="ghost" disabled={act.isPending} className={`${item} justify-start font-normal`} onClick={() => clockAction(brk ? "endBreak" : "break")}>{brk ? <><Timer /> End break</> : <><Coffee /> Start break</>}</Button>}
            {me?.isStaff && <><div className="my-1 border-t border-rail-active" /><button type="button" className={item} onClick={backToOffice}><LayoutDashboard /> Back to office</button></>}
          </div>
          {!ident.previewing && <div className="shrink-0 border-t border-rail-active px-3 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"><button type="button" className={item} onClick={logout}><LogOut /> Log out</button></div>}
        </nav>,
        document.body,
      )}
      {!online && <div className="flex items-center gap-2 bg-warning px-4 py-2 text-sm font-medium text-foreground"><WifiOff className="h-4 w-4" /> Offline — showing your last synced jobs</div>}
      {ident.previewing && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-accent px-3 py-2 text-sm text-accent-foreground">
          <span className="font-medium">Viewing as</span>
          <select aria-label="Technician to preview" value={ident.employeeId ?? ""} onChange={(e) => setTechPreview({ employeeId: e.target.value || null, allowEdit: false })} className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm text-foreground sm:flex-none">
            <option value="">Choose technician…</option>
            {emps?.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="h-4 w-4" checked={!ident.readOnly} disabled={!ident.employeeId} onChange={(e) => setTechPreview({ employeeId: ident.employeeId, allowEdit: e.target.checked })} />Allow changes</label>
          <button type="button" onClick={backToOffice} className="ml-auto rounded-md bg-background px-2.5 py-1 text-xs font-medium text-foreground">Back to office</button>
        </div>
      )}
      <main id="main" tabIndex={-1} className="focus:outline-none">
      {ident.previewing && !ident.employeeId ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Choose a technician above to see their app.</p>
      ) : (
        <fieldset disabled={ident.readOnly} className="contents">
          <Outlet />
        </fieldset>
      )}
      </main>
    </div>
  );
}
