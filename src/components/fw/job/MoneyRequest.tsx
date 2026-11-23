import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRequestApproval, woApprovalsQuery } from "@/lib/approvals";
import { fmtMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Inline request form (no dialogs; shared by office and technician job screens). Decisions happen on the Approvals page. */
export function MoneyRequest({ wo, invoices }: { wo: string; invoices: { id: string; number: string | null }[] }) {
  const { data: list } = useQuery(woApprovalsQuery(wo));
  const req = useRequestApproval(wo);
  const [kind, setKind] = useState<"" | "discount" | "refund">("");
  const [amt, setAmt] = useState("");
  const [reason, setReason] = useState("");
  const [inv, setInv] = useState("");
  const pending = (list ?? []).filter((r) => r.status === "pending");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind) return;
    req.mutate({ kind, amount: Number(amt), reason, invoice: inv || null }, {
      onSuccess: () => { toast.success("Sent for approval"); setKind(""); setAmt(""); setReason(""); setInv(""); },
      onError: (x) => toast.error((x as Error).message),
    });
  };
  return (
    <div className="mt-4 space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {pending.map((r) => <span key={r.id} className="rounded-full bg-warning/30 px-2 py-0.5 text-xs font-medium">Pending approval: {r.kind} {fmtMoney(Number(r.amount))}</span>)}
        {(list ?? []).filter((r) => r.status !== "pending").slice(0, 3).map((r) => <span key={r.id} className="rounded-full bg-muted px-2 py-0.5 text-xs">{r.kind} {fmtMoney(Number(r.amount))} {r.status}{r.decision_note ? ` — ${r.decision_note}` : ""}</span>)}
        {!kind && <><Button type="button" size="sm" variant="outline" className="min-h-11 md:min-h-8" onClick={() => setKind("discount")}>Request discount</Button><Button type="button" size="sm" variant="outline" className="min-h-11 md:min-h-8" onClick={() => setKind("refund")}>Request refund</Button></>}
      </div>
      {kind && (
        <form onSubmit={submit} className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-4 sm:items-end">
          <p className="text-sm font-semibold capitalize sm:col-span-4">Request {kind}</p>
          <label className="space-y-1 text-xs text-muted-foreground">Amount<Input type="number" inputMode="decimal" step="0.01" min="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} className="tabular h-11 md:h-9" required /></label>
          <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">Reason<Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="h-11 md:h-9" required /></label>
          {invoices.length > 0 ? (
            <label className="space-y-1 text-xs text-muted-foreground">Invoice<select value={inv} onChange={(e) => setInv(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm md:h-9"><option value="">None</option>{invoices.map((i) => <option key={i.id} value={i.id}>{i.number ?? "Invoice"}</option>)}</select></label>
          ) : <span />}
          <div className="flex gap-2 sm:col-span-4"><Button type="submit" disabled={req.isPending} className="min-h-11 md:min-h-9">Send for approval</Button><Button type="button" variant="ghost" className="min-h-11 md:min-h-9" onClick={() => setKind("")}>Cancel</Button></div>
        </form>
      )}
    </div>
  );
}
