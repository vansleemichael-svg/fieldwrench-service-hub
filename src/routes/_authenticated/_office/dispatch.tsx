import { meQuery, useMe } from "@/lib/auth";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  closestCorners,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { addDays, format } from "date-fns";
import { ChevronLeft, ChevronRight, GripVertical, MapPin, Users } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { boardQuery, employeesQuery, type WoListRow } from "@/lib/data";
import { settingsQuery } from "@/lib/auth";
import { fmtTime, STATUS_BORDER, STATUS_LABEL, toDateKey } from "@/lib/format";
import { dropSafety } from "@/lib/notificationRules";
import { moveItem, packColumn, reassignTechnician } from "@/lib/schedule";
import { ErrorState, Loading, PriorityBadge, StatusCodeBadge } from "@/components/fw/common";
import { statusCodesQuery } from "@/lib/lookups";
import { jobNo } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { pickStrings } from "@/lib/search";
import { colorsQuery, prefsQuery, resolveTechColors, tc, useSavePrefs, type BoardView, type ColorToken } from "@/lib/techColors";

import { useUnassignJob } from "@/lib/dispatch";
import { NewWorkOrderButton } from "@/components/fw/NewWorkOrderButton";
import { ShopStopEditor } from "@/components/fw/ShopStopEditor";
import { shopStopsQuery } from "@/lib/shopStops";
import type { ReactNode } from "react";

const PANEL = "__panel";

export const Route = createFileRoute("/_authenticated/_office/dispatch")({
  validateSearch: (s: Record<string, unknown>) => pickStrings(s, ["date"] as const),
  loaderDeps: ({ search }) => ({ date: search.date ?? toDateKey(new Date()) }),
  loader: async ({ context, deps }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    await Promise.all([
      context.queryClient.ensureQueryData(boardQuery(deps.date)),
      context.queryClient.ensureQueryData(employeesQuery),
      context.queryClient.ensureQueryData(settingsQuery),
      context.queryClient.ensureQueryData(statusCodesQuery),
      context.queryClient.ensureQueryData(shopStopsQuery(me?.companyId ?? null, deps.date, null, me?.userId ?? "")),
      ...(me ? [context.queryClient.ensureQueryData(colorsQuery(me.userId)), context.queryClient.ensureQueryData(prefsQuery(me.userId))] : []),
    ]);
  },
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <ErrorState error={new Error("Dispatch not found")} />,
  head: () => ({ meta: [{ title: "Dispatch board — FieldWrench Pro" }, { name: "description", content: "Drag-and-drop daily technician schedule." }, { property: "og:title", content: "Dispatch board — FieldWrench Pro" }, { property: "og:description", content: "Drag-and-drop daily technician schedule." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Dispatch,
});

type Lists = Record<string, WoListRow[]>;
const leadOf = (w: WoListRow) => w.work_order_assignments.find((a) => a.is_lead)?.employee_id ?? null;

function Dispatch() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/dispatch" });
  const date = search.date ?? toDateKey(new Date());
  const qc = useQueryClient();
  const unassign = useUnassignJob();
  const { data: me } = useMe();
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const { data: emps } = useSuspenseQuery(employeesQuery);
  const techs = useMemo(() => (emps ?? []).filter((e) => e.active), [emps]);
  const { data: stops } = useSuspenseQuery(shopStopsQuery(me?.companyId ?? null, date, null, me?.userId ?? ""));
  const shopControl = (employeeId: string) => me?.companyId && me.can("manage_shop_stops") && me.group !== "technician" ? <ShopStopEditor companyId={me.companyId} employeeId={employeeId} date={date} timeZone={settings?.time_zone ?? "America/New_York"} stop={stops.find((s) => s.employee_id === employeeId) ?? null} employees={techs} /> : null;
  const dayStart = (settings?.day_start ?? "08:00").slice(0, 5);
  const { data: choices } = useSuspenseQuery(colorsQuery(me?.userId));
  const colors = useMemo(() => resolveTechColors(techs.map((t) => t.id), choices ?? {}), [techs, choices]);
  const { data: prefs } = useSuspenseQuery(prefsQuery(me?.userId));
  const savePrefs = useSavePrefs();
  const [view, setView] = useState<BoardView>("all");
  const [picked, setPicked] = useState<string[]>([]);
  const inited = useRef(false);
  useEffect(() => {
    if (!prefs || inited.current || !techs.length) return;
    inited.current = true;
    setView(prefs.default_board_view);
    setPicked(prefs.board_techs.filter((id) => techs.some((t) => t.id === id)));
  }, [prefs, techs]);
  const full = me ? me.can("view_full_dispatch") : true;
  useEffect(() => { if (!full && view !== "single") { setView("single"); setPicked((p) => [p[0] ?? techs[0]?.id ?? ""].filter(Boolean)); } }, [full, view, techs]);
  const visible = view === "all" ? techs : techs.filter((t) => (view === "single" ? picked[0] === t.id : picked.includes(t.id)));
  const isMobile = useIsMobile();
  const [mobileSel, setMobileSel] = useState<string>("");
  const mSel = mobileSel || picked[0] || (full ? "all" : techs[0]?.id ?? "");
  const choose = (v: BoardView, ids: string[]) => { setView(v); setPicked(ids); savePrefs.mutate({ board_techs: ids }); };

  const board = useSuspenseQuery(boardQuery(date));

  const [lists, setLists] = useState<Lists>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const fromRef = useRef<string | null>(null);
  const snapshot = useRef<Lists>({});
  const [pendingDrop, setPendingDrop] = useState<{ message: string; run: () => Promise<void> } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const buildLists = (): Lists => {
    const l: Lists = { [PANEL]: [] };
    techs.forEach((t) => { l[t.id] = []; });
    board.data?.day.forEach((w) => {
      const lead = leadOf(w);
      if (lead && l[lead]) l[lead]?.push(w);
      else (l[PANEL] ?? []).push(w);
    });
    board.data?.unsched.forEach((w) => { if (!Object.values(l).some((items) => items.some((item) => item.id === w.id))) (l[PANEL] ?? []).push(w); });
    return l;
  };
  useEffect(() => {
    if (!activeId) setLists(buildLists());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.data, techs]);

  // live updates from other dispatchers / techs
  useEffect(() => {
    const ch = supabase
      .channel(`board-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "work_orders" }, () => qc.invalidateQueries({ queryKey: ["board"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "work_order_assignments" }, () => qc.invalidateQueries({ queryKey: ["board"] }))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);

  // Mouse: small move starts a drag. Touch: long-press (~250ms) so normal swipes still scroll.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const findContainer = (id: string) => (id in lists ? id : Object.keys(lists).find((k) => (lists[k] ?? []).some((w) => w.id === id)) ?? null);
  const all = useMemo(() => Object.values(lists).flat(), [lists]);
  const active = activeId ? all.find((w) => w.id === activeId) : null;

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.data.current?.['jobId'] ?? e.active.id));
    fromRef.current = String(e.active.data.current?.['source'] ?? findContainer(String(e.active.id)));
    snapshot.current = lists;
    setPendingDrop(null);
  }
  function onDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over || active.data.current?.['assistant']) return;
    const from = findContainer(String(active.id));
    const to = findContainer(String(over.id));
    if (!from || !to || from === to) return;
    const overIdx = to === String(over.id) ? (lists[to] ?? []).length : (lists[to] ?? []).findIndex((w) => w.id === over.id);
    setLists((l) => moveItem(l, from, to, String(active.id), overIdx < 0 ? (l[to] ?? []).length : overIdx));
  }
  async function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.data.current?.['jobId'] ?? e.active.id);
    const origin = fromRef.current;
    setActiveId(null);
    const over = e.over;
    const to = over ? findContainer(String(over.id)) : null;
    if (!over || !to || !origin) return setLists(snapshot.current);
    const dragged = [...Object.values(snapshot.current).flat(), ...(board.data?.day ?? [])].find((w) => w.id === id);
    if (!dragged) return setLists(snapshot.current);
    if (dropSafety(dragged) === "blocked") { toast.error("Completed jobs cannot be moved"); setLists(snapshot.current); return; }
    const execute = async (run: () => Promise<void>, affected: WoListRow[]) => {
      if (affected.some((w) => dropSafety(w) === "blocked")) { toast.error("This move would change a completed job. Choose another position."); setLists(snapshot.current); return; }
      if (affected.some((w) => dropSafety(w) === "confirm")) {
        setLists(snapshot.current);
        setPendingDrop({ message: `Move ${jobNo(dragged.customers?.customer_number, dragged.job_number)}? Affected technicians are already checked in.`, run });
      } else await run();
    };
    if (to === PANEL && origin !== PANEL) {
      setLists(snapshot.current);
      await execute(async () => { await unassign.mutateAsync({ id, expectedUpdatedAt: dragged.updated_at }); }, [dragged]);
      return;
    }
    if (e.active.data.current?.['assistant']) {
      if (origin === to) return;
      const job = all.find((w) => w.id === id);
      if (!job) return;
      await execute(async () => {
      const { error } = await supabase.rpc("dispatch_apply", { _items: [{ id, expected_updated_at: job.updated_at, scheduled_date: job.scheduled_date, scheduled_start: job.scheduled_start, scheduled_end: job.scheduled_end, sort_order: job.sort_order, lead_employee_id: to, from_employee_id: origin }] });
      if (error) toast.error("Couldn't reassign: " + error.message);
      else toast.success("Technician reassigned");
      void qc.invalidateQueries({ queryKey: ["board"] });
      }, [dragged]);
      return;
    }
    const current = findContainer(id);
    let next = current && current !== to ? moveItem(lists, current, to, id, (lists[to] ?? []).length) : lists;
    const overIdx = (lists[to] ?? []).findIndex((w) => w.id === over.id);
    const curIdx = (lists[to] ?? []).findIndex((w) => w.id === id);
    if (overIdx >= 0 && overIdx !== curIdx) next = moveItem(lists, to, to, id, overIdx);
    if (origin === to && JSON.stringify((next[to] ?? []).map((w) => w.id)) === JSON.stringify((snapshot.current[to] ?? []).map((w) => w.id))) return;

    // recalc affected tech columns, build payload
    const payload: Record<string, unknown>[] = [];
    const updated: Lists = { ...next };
    for (const key of new Set([origin, to])) {
      if (key === PANEL) continue;
      const slots = packColumn(next[key] ?? [], date, dayStart);
      updated[key] = (next[key] ?? []).map((w, i) => {
        const slot = slots[i];
        if (!slot) return w;
        return { ...w, scheduled_date: date, scheduled_start: slot.start.toISOString(), scheduled_end: slot.end.toISOString(), sort_order: i, status: w.status === "unscheduled" ? "scheduled" : w.status, work_order_assignments: w.id === id && origin !== to ? reassignTechnician(w.work_order_assignments, origin === PANEL ? null : origin, to) : w.work_order_assignments };
      });
      (updated[key] ?? []).forEach((w) => {
        const before = Object.values(snapshot.current).flat().find((old) => old.id === w.id);
        if (before && w.id !== id && w.scheduled_start === before.scheduled_start && w.scheduled_end === before.scheduled_end && w.sort_order === before.sort_order) return;
        const item: Record<string, unknown> = { id: w.id, expected_updated_at: before?.updated_at ?? w.updated_at, scheduled_date: date, scheduled_start: w.scheduled_start, scheduled_end: w.scheduled_end, sort_order: w.sort_order };
        if (w.id === id && origin !== to) { item["lead_employee_id"] = key; item["from_employee_id"] = origin === PANEL ? null : origin; }
        payload.push(item);
      });
    }
    const affected = Object.values(snapshot.current).flat().filter((w) => payload.some((p) => p["id"] === w.id));
    await execute(async () => {
    setLists(updated); // optimistic
    const { error } = await supabase.rpc("dispatch_apply", { _items: payload as never });
    if (error) {
      toast.error("Couldn't save schedule: " + error.message);
      setLists(snapshot.current);
    } else {
      const moved = all.find((w) => w.id === id);
      toast.success(to === PANEL ? `${moved ? jobNo(moved.customers?.customer_number, moved.job_number) : ""} moved to unscheduled` : origin === to ? "Schedule updated" : `${moved ? jobNo(moved.customers?.customer_number, moved.job_number) : ""} assigned to ${techs.find((t) => t.id === to)?.full_name}`);
    }
    qc.invalidateQueries({ queryKey: ["board"] });
    }, affected);
  }

  const assisting = (techId: string) => (board.data?.day ?? []).filter((w) => w.work_order_assignments.some((a) => a.employee_id === techId && !a.is_lead));
  const nameOf = (id: string | null) => techs.find((t) => t.id === id)?.full_name ?? "—";
  const setDate = (d: string) => navigate({ search: { date: d } });
  const dObj = new Date(date + "T12:00:00");

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2 md:gap-3 md:px-6 md:py-3">
        <h1 className="sr-only font-display text-2xl font-bold tracking-tight md:not-sr-only">Dispatch</h1>
        <div className="flex w-full min-w-0 items-center gap-1 md:ml-4 md:w-auto">
          <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-9 md:w-9" aria-label="Previous day" onClick={() => setDate(toDateKey(addDays(dObj, -1)))}><ChevronLeft /></Button>
          <Button variant="outline" size="sm" className="h-11 shrink-0 md:h-9" onClick={() => setDate(toDateKey(new Date()))}>Today</Button>
          <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-9 md:w-9" aria-label="Next day" onClick={() => setDate(toDateKey(addDays(dObj, 1)))}><ChevronRight /></Button>
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-11 min-w-0 flex-1 md:ml-2 md:h-9 md:w-40 md:flex-none" aria-label="Pick date" />
        </div>
        <p className="hidden font-medium md:block">{format(dObj, "EEEE, MMMM d")}</p>
        <NewWorkOrderButton className="md:ml-auto" />
        <p className="ml-auto hidden text-xs lg:block text-muted-foreground">Drag tiles to reorder or reassign · times repack from {dayStart} by duration</p>
      </div>
      {pendingDrop && <div role="alert" className="flex flex-wrap items-center gap-2 border-b bg-accent px-3 py-2 text-sm"><span className="min-w-0 flex-1">{pendingDrop.message}</span><Button size="sm" className="min-h-10" disabled={confirming} onClick={async () => { setConfirming(true); try { await pendingDrop.run(); } catch (e) { toast.error((e as Error).message); } finally { setConfirming(false); setPendingDrop(null); } }}>Confirm move</Button><Button size="sm" variant="outline" className="min-h-10" disabled={confirming} onClick={() => { setPendingDrop(null); setLists(buildLists()); }}>Cancel</Button></div>}
      {isMobile && (
        <div className="border-b bg-card px-3 py-2">
          <label className="sr-only" htmlFor="m-tech">Show board for</label>
          <select id="m-tech" value={mSel} onChange={(e) => setMobileSel(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm">
            {full && <option value="all">All technicians</option>}
            {techs.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({(lists[t.id] ?? []).length})</option>)}
            <option value={PANEL}>Unscheduled / unassigned ({(lists[PANEL] ?? []).length})</option>
          </select>
          <p className="mt-1 text-[11px] text-muted-foreground">{format(dObj, "EEE, MMM d")} · press and hold a job to drag it</p>
        </div>
      )}
      <div className="hidden flex-wrap items-center gap-2 border-b bg-card px-6 py-2 md:flex">
        <select aria-label="Board view" value={view} onChange={(e) => { const v = e.target.value as BoardView; choose(v, v === "single" ? [picked[0] ?? techs[0]?.id ?? ""].filter(Boolean) : picked); }} className="h-8 rounded-md border bg-background px-2 text-sm">
          {full && <option value="all">All technicians</option>}
          <option value="single">One technician</option>
          {full && <option value="multi">Side by side</option>}
        </select>
        {view !== "all" && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Technicians">
            {techs.map((t) => {
              const on = picked.includes(t.id);
              const c = tc(colors[t.id] ?? "tc-1");
              return (
                <button key={t.id} type="button" aria-pressed={on}
                  onClick={() => choose(view, view === "single" ? [t.id] : on ? picked.filter((x) => x !== t.id) : [...picked, t.id])}
                  className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors", !on && "bg-background text-muted-foreground hover:text-foreground")}
                  style={on ? { background: c.solid, color: c.fg, borderColor: c.solid } : undefined}>
                  {!on && <span className="h-2 w-2 rounded-full" style={{ background: c.solid }} />}{t.full_name}
                </button>
              );
            })}
          </div>
        )}
        {view !== "all" && visible.length === 0 && <span className="text-xs text-muted-foreground">Pick a technician</span>}
      </div>
      {board.isLoading ? <Loading /> : board.error ? <ErrorState error={board.error} retry={board.refetch} /> : (
        <DndContext sensors={sensors} collisionDetection={(args) => {
          const hits = pointerWithin(args);
          const panel = hits.find((hit) => hit.id === PANEL);
          if (panel) return [panel];
          return hits.length ? hits : args.pointerCoordinates ? rectIntersection(args) : closestCorners(args);
        }} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveId(null); setLists(snapshot.current); }}>
          {isMobile ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {mSel !== PANEL && <UnassignDropZone dragging={!!activeId} />}
              {techs.length === 0 && <p className="p-4 text-sm text-muted-foreground">Add technicians in Settings to start dispatching.</p>}
              {(mSel === "all" ? techs : techs.filter((t) => t.id === mSel)).map((t) => (
                <Column key={t.id} id={t.id} title={t.full_name} token={colors[t.id]} items={lists[t.id] ?? []} extra={assisting(t.id)} leadName={(w) => nameOf(leadOf(w))} shopStopControl={shopControl(t.id)} className="w-full border-b" onUnassign={(id) => unassign.mutate(id)} dragging={!!activeId} onOpen={(id) => navigate({ to: "/work-orders/$id", params: { id } })} />
              ))}
              {mSel === PANEL && <Column id={PANEL} title="Unscheduled / unassigned" items={lists[PANEL] ?? []} className="w-full" onUnassign={(id) => unassign.mutate(id)} dragging={!!activeId} onOpen={(id) => navigate({ to: "/work-orders/$id", params: { id } })} />}
            </div>
          ) : (
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            <Column id={PANEL} title="Unscheduled / unassigned" items={lists[PANEL] ?? []} className="w-72 shrink-0 border-r bg-surface" onUnassign={(id) => unassign.mutate(id)} dragging={!!activeId} onOpen={(id) => navigate({ to: "/work-orders/$id", params: { id } })} />
            <div className="flex min-w-0 flex-1 gap-0 overflow-x-auto">
              {techs.length === 0 && <p className="p-6 text-sm text-muted-foreground">Add technicians in Settings to start dispatching.</p>}
              {visible.map((t) => (
                <Column
                  key={t.id}
                  id={t.id}
                  title={t.full_name}
                  token={colors[t.id]}
                  items={lists[t.id] ?? []}
                  extra={assisting(t.id)}
                  leadName={(w) => nameOf(leadOf(w))}
                  shopStopControl={shopControl(t.id)}
                  className={cn("shrink-0 border-r", view === "single" ? "w-full max-w-xl" : "w-72")}
                  onUnassign={(id) => unassign.mutate(id)}
                  dragging={!!activeId}
                  onOpen={(id) => navigate({ to: "/work-orders/$id", params: { id } })}
                />
              ))}
            </div>
          </div>
          )}
          <DragOverlay zIndex={15}>{active ? <Tile w={active} overlay token={colors[leadOf(active) ?? ""]} /> : null}</DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

function Column({ id, title, token, items, extra = [], leadName, shopStopControl, className, onOpen, onUnassign, dragging }: { id: string; title: string; token?: ColorToken | undefined; items: WoListRow[]; extra?: WoListRow[]; leadName?: (w: WoListRow) => string; shopStopControl?: ReactNode; className?: string; onOpen: (id: string) => void; onUnassign: (id: string) => void; dragging: boolean }) {
  const c = token ? tc(token) : null;
  const { setNodeRef, isOver } = useDroppable({ id });
  const hours = items.reduce((s, w) => s + w.duration_min, 0) / 60;
  return (
    <div ref={setNodeRef} className={cn("flex flex-col", id === PANEL && dragging && "ring-2 ring-inset ring-primary", isOver && "bg-accent", className)}>
      <div className="flex items-center gap-2 border-b px-3 py-2.5" style={c ? { background: c.solid, color: c.fg } : undefined}>
        <span className="truncate text-sm font-semibold">{title}</span>
        <span className="tabular ml-auto text-xs opacity-80">{items.length} · {hours.toFixed(1)}h</span>
      </div>
      {shopStopControl}
      <SortableContext id={id} items={items.map((w) => w.id)} strategy={verticalListSortingStrategy}>
        <div className={cn("flex-1 space-y-2 overflow-y-auto p-2 transition-colors", isOver && "bg-accent/40")}>
          {id === PANEL && (dragging || items.length === 0) && <div className="min-h-11 border border-dashed border-primary bg-card p-3 text-center text-xs font-medium">Drop here to unassign</div>}
          {items.map((w) => <SortableTile key={w.id} w={w} onOpen={onOpen} onUnassign={onUnassign} token={token} />)}
          {extra.map((w) => <AssistantTile key={`a-${w.id}`} w={w} source={id} token={token} leadName={leadName?.(w)} onOpen={onOpen} onUnassign={onUnassign} />)}
          {id !== PANEL && items.length === 0 && extra.length === 0 && <div className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">Drop jobs here</div>}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableTile({ w, onOpen, token, onUnassign }: { w: WoListRow; onOpen: (id: string) => void; token?: ColorToken | undefined; onUnassign: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: w.id, disabled: dropSafety(w) === "blocked" });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} {...attributes} {...listeners} className={cn("select-none [-webkit-touch-callout:none]", isDragging && "opacity-30")} onClick={() => onOpen(w.id)}>
      <Tile w={w} token={token} />
      {(w.work_order_assignments.length > 0 || w.scheduled_date) && <Button variant="ghost" size="sm" className="min-h-11 w-full justify-end md:min-h-8" aria-label={`Unassign ${jobNo(w.customers?.customer_number, w.job_number)}`} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onUnassign(w.id); }}>Unassign</Button>}
    </div>
  );
}

function Tile({ w, overlay, token, ghost }: { w: WoListRow; overlay?: boolean; token?: ColorToken | undefined; ghost?: boolean }) {
  const c = token ? tc(token) : null;
  const techCount = w.work_order_assignments.length;
  const { data: statusCodes } = useQuery(statusCodesQuery);
  const sc = statusCodes?.find((c) => c.id === w.status_code_id);
  return (
    <div className={cn("rounded-md border border-l-4 p-2.5 text-left shadow-tile", !c && "bg-card", !c && STATUS_BORDER[w.status], ghost ? "cursor-pointer border-dashed" : "cursor-grab active:cursor-grabbing", overlay && "rotate-1 shadow-lift")}
      style={c ? { background: c.soft, borderLeftColor: c.solid } : undefined}>
      <div className="flex items-center gap-1.5 text-xs">
        <span className="tabular font-semibold">{w.scheduled_start ? `${fmtTime(w.scheduled_start)}–${fmtTime(w.scheduled_end)}` : `${w.duration_min} min`}</span>
        <PriorityBadge priority={w.priority} />
        {techCount > 1 && <span className="ml-auto inline-flex items-center gap-0.5 rounded bg-muted px-1 text-[10px] font-medium" title={`${techCount} technicians`}><Users className="h-3 w-3" />{techCount}</span>}
        {!ghost && <GripVertical className={cn("h-4 w-4 shrink-0 text-muted-foreground md:hidden", techCount > 1 ? "ml-1" : "ml-auto")} aria-hidden="true" />}
      </div>
      <p className="mt-1 truncate text-sm font-semibold">{w.locations?.label ?? w.customers?.name}</p>
      {w.title && <p className="truncate text-xs font-medium">{w.title}</p>}
      {w.actual_start && <p className="tabular text-[11px] font-medium text-success">In {fmtTime(w.actual_start)}{w.actual_end ? ` · Out ${fmtTime(w.actual_end)}` : " · on site"}</p>}
      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{w.locations?.address}{w.locations?.city ? `, ${w.locations.city}` : ""}</p>
      <div className="mt-1.5 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1 font-medium"><span className="h-1.5 w-1.5 rounded-full" style={{ background: w.job_groups?.color ?? "currentColor" }} />{w.job_groups?.name ?? "—"}</span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">{sc ? <StatusCodeBadge code={sc} className="scale-90" /> : STATUS_LABEL[w.status]} <span className="font-mono">{jobNo(w.customers?.customer_number, w.job_number)}</span></span>
      </div>
    </div>
  );
}

function UnassignDropZone({ dragging }: { dragging: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: PANEL });
  return <div ref={setNodeRef} className={cn("sticky top-0 z-20 min-h-11 border-b bg-card px-3 py-3 text-center text-sm font-medium", dragging && "ring-2 ring-inset ring-primary", isOver && "bg-accent text-accent-foreground")} aria-label="Unassigned drop target">Drop here to unassign</div>;
}

function AssistantTile({ w, source, token, leadName, onOpen, onUnassign }: { w: WoListRow; source: string; token?: ColorToken | undefined; leadName?: string | undefined; onOpen: (id: string) => void; onUnassign: (id: string) => void }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: `${w.id}@${source}`, disabled: dropSafety(w) === "blocked", data: { jobId: w.id, source, assistant: true } });
  return <div ref={setNodeRef} {...attributes} {...listeners} className={cn("select-none [-webkit-touch-callout:none]", isDragging && "opacity-30")} onClick={() => onOpen(w.id)}>
    <p className="mb-0.5 text-[10px] font-medium uppercase text-muted-foreground">Assisting {leadName}</p>
    <Tile w={w} token={token} ghost />
    <Button variant="ghost" size="sm" className="min-h-11 w-full justify-end md:min-h-8" aria-label={`Unassign ${jobNo(w.customers?.customer_number, w.job_number)}`} onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onUnassign(w.id); }}>Unassign</Button>
  </div>;
}
