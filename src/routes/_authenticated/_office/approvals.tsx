import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { requirePermission, useMe } from "@/lib/auth";
import { approvalsQuery, useDecideApproval } from "@/lib/approvals";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { EmptyState, Loading, PageHeader } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/approvals")({
  beforeLoad: requirePermission("approve_discounts", "approve_refunds"),
  head: () => ({ meta: [
    { title: "Approvals — FieldWrench Pro" },
    { name: "description", content: "Approve or reject discount and refund requests." },
    { property: "og:title", content: "Approvals — FieldWrench Pro" },
    { property: "og:description", content: "Discount and refund approvals." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Approvals,
});

function Approvals() {
  const [tab, setTab] = useState<"pending" | "decided">("pending");
  const q = useQuery(approvalsQuery(tab));
  const { data: me } = useMe();
  const decide = useDecideApproval();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const act = (r: { id: string; work_order_id: string }, approve: boolean) => decide.mutate(
    { id: r.id, approve, wo: r.work_order_id, note: notes[r.id] ?? "" },
    { onSuccess: () => toast.success(approve ? "Approved" : "Rejected"), onError: (e) => toast.error((e as Error).message) },
  );
  return (
    <div>
      <PageHeader title="Approvals" subtitle="Discount and refund requests. Every decision is logged." actions={
        <div role="tablist" className="flex rounded-md border p-0.5 text-sm">
          {(["pending", "decided"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("min-h-11 rounded px-3 capitalize md:min-h-8", tab === k ? "bg-foreground text-background" : "hover:bg-muted")}>{k}</button>)}
        </div>} />
      <div className="p-3 md:p-6">
        {q.isLoading ? <Loading /> : !q.data?.length ? <EmptyState title={tab === "pending" ? "Nothing waiting for approval" : "No decisions yet"} /> : (
          <ul className="space-y-2">
            {q.data.map((r) => {
              const can = me?.can(r.kind === "discount" ? "approve_discounts" : "approve_refunds");
              return (
                <li key={r.id} className="rounded-lg border bg-card p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium"><span className="capitalize">{r.kind}</span> {fmtMoney(Number(r.amount))} · <Link to="/work-orders/$id" params={{ id: r.work_order_id }} className="underline">Job #{r.work_orders?.job_number}</Link> {r.work_orders?.customers?.name}</p>
                      <p className="text-muted-foreground">{r.reason}</p>
                      <p className="text-xs text-muted-foreground">Requested {fmtDateTime(r.created_at)}{r.decided_at ? ` · ${r.status} ${fmtDateTime(r.decided_at)}` : ""}{r.decision_note ? ` — ${r.decision_note}` : ""}</p>
                    </div>
                    {r.status !== "pending" && <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium capitalize", r.status === "approved" ? "bg-success/20" : "bg-destructive/15")}>{r.status}</span>}
                  </div>
                  {r.status === "pending" && can && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Input aria-label="Decision note" placeholder="Note (required to reject)" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} maxLength={500} className="h-11 min-w-0 flex-1 md:h-8" />
                      <Button size="sm" className="min-h-11 md:min-h-8" disabled={decide.isPending} onClick={() => act(r, true)}>Approve</Button>
                      <Button size="sm" variant="outline" className="min-h-11 md:min-h-8" disabled={decide.isPending} onClick={() => act(r, false)}>Reject</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
