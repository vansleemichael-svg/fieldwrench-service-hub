import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { requirePermission, useMe } from "@/lib/auth";
import { previewCan, useRolePreview } from "@/lib/rolePreview";
import { useSeedWorkers, workersQuery } from "@/lib/workers";
import { filterWorkers, STATUS_LABEL, TRADE_LABEL, TYPE_LABEL, WORKER_STATUSES, WORKER_TYPES, needsDispatchLink, type WorkerStatus, type WorkerType } from "@/lib/workerRules";
import { EmptyState, PageHeader } from "@/components/fw/common";
import { WorkerForm } from "@/components/fw/workforce/WorkerForm";
import { UnlinkedBadge, WorkerStatusBadge } from "@/components/fw/workforce/WorkerBadges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/_office/workforce/")({
  beforeLoad: requirePermission("view_workers", "manage_workers"),
  loader: ({ context }) => context.queryClient.ensureQueryData(workersQuery),
  head: () => ({ meta: [
    { title: "Workforce — FieldWrench Pro" },
    { name: "description", content: "Directory of technicians, apprentices, subcontractors and office staff." },
    { property: "og:title", content: "Workforce — FieldWrench Pro" },
    { property: "og:description", content: "Workforce directory." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  errorComponent: ({ error }) => <div role="alert" className="p-4 text-sm text-destructive">{(error as Error).message}</div>,
  notFoundComponent: () => <div className="p-4 text-sm">Not found.</div>,
  component: Directory,
});

const sel = "h-11 rounded-md border bg-background px-2 text-sm md:h-9";

function Directory() {
  const { data: rows } = useSuspenseQuery(workersQuery);
  const { data: me } = useMe();
  const preview = useRolePreview();
  const canManage = !!me && previewCan(me.can, preview, "manage_workers");
  const navigate = useNavigate();
  const seed = useSeedWorkers();
  const [q, setQ] = useState("");
  const [type, setType] = useState<WorkerType | "">("");
  const [status, setStatus] = useState<WorkerStatus | "">("");
  const [shop, setShop] = useState("");
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const shops = useMemo(() => [...new Set(rows.map((r) => r.home_shop).filter(Boolean) as string[])].sort(), [rows]);
  const list = filterWorkers(rows, { q, type, status, shop, archived });

  return (
    <div>
      <PageHeader title="Workforce" subtitle={(() => { const n = rows.filter((r) => !r.archived_at).length; return `${n} ${n === 1 ? "person" : "people"}`; })()} actions={canManage && <Button onClick={() => setAdding(true)}>Add worker</Button>} />
      {rows.length === 0 ? (
        <EmptyState title="No workers yet" hint="Add your first worker, or load fictional sample workers to try it out." action={canManage && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAdding(true)}>Add worker</Button>
            <Button variant="outline" disabled={seed.isPending} onClick={() => seed.mutate(undefined, { onSuccess: (n) => toast.success(`Loaded ${n} sample workers`), onError: (e) => toast.error((e as Error).message) })}>Load sample workers</Button>
          </div>
        )} />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
            <Input placeholder="Search name, shop, phone…" value={q} onChange={(e) => setQ(e.target.value)} className="col-span-2 h-11 md:h-9 md:w-64" />
            <select aria-label="Type" className={sel} value={type} onChange={(e) => setType(e.target.value as WorkerType | "")}><option value="">All types</option>{WORKER_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
            <select aria-label="Status" className={sel} value={status} onChange={(e) => setStatus(e.target.value as WorkerStatus | "")}><option value="">All statuses</option>{WORKER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
            {shops.length > 0 && <select aria-label="Home shop" className={sel} value={shop} onChange={(e) => setShop(e.target.value)}><option value="">All shops</option>{shops.map((s) => <option key={s}>{s}</option>)}</select>}
            <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Show archived</label>
          </div>
          {list.length === 0 ? <EmptyState title="No matches" hint="Try clearing a filter." /> : (
            <>
              <table className="hidden w-full text-sm md:table">
                <thead className="border-b text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3 font-medium">Name</th><th className="pr-3 font-medium">Type</th><th className="pr-3 font-medium">Status</th><th className="pr-3 font-medium">Trades</th><th className="pr-3 font-medium">Home shop</th><th className="font-medium">Phone</th></tr></thead>
                <tbody>{list.map((w) => (
                  <tr key={w.id} className="cursor-pointer border-b hover:bg-muted/50" onClick={() => navigate({ to: "/workforce/$id", params: { id: w.id } })}>
                    <td className="py-2 pr-3"><Link to="/workforce/$id" params={{ id: w.id }} className="font-medium hover:underline">{w.full_name}</Link>{w.archived_at && <span className="ml-2 text-xs text-muted-foreground">archived</span>}{needsDispatchLink(w) && <span className="ml-2"><UnlinkedBadge /></span>}</td>
                    <td className="pr-3">{TYPE_LABEL[w.worker_type]}</td>
                    <td className="pr-3"><WorkerStatusBadge status={w.status} /></td>
                    <td className="pr-3 text-muted-foreground">{w.trades.map((t) => TRADE_LABEL[t as keyof typeof TRADE_LABEL] ?? t).join(", ") || "—"}</td>
                    <td className="pr-3">{w.home_shop ?? "—"}</td>
                    <td>{w.phone ?? "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
              <ul className="space-y-2 md:hidden">{list.map((w) => (
                <li key={w.id}><Link to="/workforce/$id" params={{ id: w.id }} className="block min-h-11 rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate font-medium">{w.full_name}</span><WorkerStatusBadge status={w.status} /></div>
                  <div className="mt-1 text-xs text-muted-foreground">{TYPE_LABEL[w.worker_type]}{w.home_shop ? ` · ${w.home_shop}` : ""}{w.archived_at ? " · archived" : ""}</div>
                  {needsDispatchLink(w) && <div className="mt-1.5"><UnlinkedBadge /></div>}
                </Link></li>
              ))}</ul>
            </>
          )}
        </>
      )}
      <WorkerForm open={adding} onOpenChange={setAdding} worker={null} onSaved={(id) => navigate({ to: "/workforce/$id", params: { id } })} />
    </div>
  );
}
