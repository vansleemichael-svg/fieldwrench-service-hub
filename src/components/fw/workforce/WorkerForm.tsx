import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dispatchEmployeesQuery, useSaveWorker, workersQuery, type Worker } from "@/lib/workers";
import { STATUS_LABEL, TRADES, TRADE_LABEL, TYPE_LABEL, WORKER_STATUSES, WORKER_TYPES, workerSchema, type WorkerInput } from "@/lib/workerRules";

const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";
function L({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-xs font-medium text-muted-foreground">{label}<div className="mt-1 text-foreground">{children}</div></label>; }
const blank: WorkerInput = { full_name: "", email: "", phone: "", worker_type: "w2_technician", status: "onboarding", trades: [], hire_date: "", termination_date: "", home_shop: "", supervisor_id: null, employee_id: null, emergency_contact_name: "", emergency_contact_phone: "", payroll_ref: "" };
const fromWorker = (w: Worker): WorkerInput => ({
  full_name: w.full_name, email: w.email ?? "", phone: w.phone ?? "", worker_type: w.worker_type, status: w.status,
  trades: w.trades as WorkerInput["trades"], hire_date: w.hire_date ?? "", termination_date: w.termination_date ?? "", home_shop: w.home_shop ?? "",
  supervisor_id: w.supervisor_id, employee_id: w.employee_id, emergency_contact_name: w.emergency_contact_name ?? "",
  emergency_contact_phone: w.emergency_contact_phone ?? "", payroll_ref: w.payroll_ref ?? "",
});

export function WorkerForm({ open, onOpenChange, worker, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; worker: Worker | null; onSaved?: (id: string) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>{worker ? "Edit worker" : "Add worker"}</SheetTitle></SheetHeader>
        {open && <Body key={worker?.id ?? "new"} worker={worker} onDone={(id) => { onOpenChange(false); onSaved?.(id); }} />}
      </SheetContent>
    </Sheet>
  );
}

function Body({ worker, onDone }: { worker: Worker | null; onDone: (id: string) => void }) {
  const [v, setV] = useState<WorkerInput>(worker ? fromWorker(worker) : blank);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveWorker();
  const { data: workers } = useQuery(workersQuery);
  const { data: emps } = useQuery(dispatchEmployeesQuery);
  const statusChanged = !!worker && worker.status !== v.status;
  const linked = new Set((workers ?? []).filter((w) => w.id !== worker?.id && w.employee_id).map((w) => w.employee_id));
  const set = <K extends keyof WorkerInput>(k: K, val: WorkerInput[K]) => setV((p) => ({ ...p, [k]: val }));
  const err = (k: string) => errors[k] && <p className="mt-0.5 text-xs text-destructive">{errors[k]}</p>;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = workerSchema.safeParse(v);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if (statusChanged && !reason.trim()) errs["reason"] = "Reason is required for a status change";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate({ id: worker?.id ?? null, input: v, reason: reason.trim() || undefined }, {
      onSuccess: (id) => { toast.success(worker ? "Worker saved" : "Worker added"); onDone(id); },
      onError: (e) => toast.error((e as Error).message),
    });
  };
  return (
    <form onSubmit={submit} className="mt-4 space-y-3 text-sm">
      <L label="Full name *"><Input value={v.full_name} maxLength={100} onChange={(e) => set("full_name", e.target.value)} />{err("full_name")}</L>
      <div className="grid grid-cols-2 gap-2">
        <L label="Type"><select className={sel} value={v.worker_type} onChange={(e) => set("worker_type", e.target.value as WorkerInput["worker_type"])}>{WORKER_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></L>
        <L label="Status"><select className={sel} value={v.status} onChange={(e) => set("status", e.target.value as WorkerInput["status"])}>{WORKER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></L>
      </div>
      {statusChanged && <L label="Reason for status change *"><Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />{err("reason")}</L>}
      <fieldset><legend className="text-xs font-medium text-muted-foreground">Trades</legend>
        <div className="mt-1 flex flex-wrap gap-3">{TRADES.map((t) => <label key={t} className="flex min-h-9 items-center gap-1.5"><input type="checkbox" checked={v.trades.includes(t)} onChange={(e) => set("trades", e.target.checked ? [...v.trades, t] : v.trades.filter((x) => x !== t))} />{TRADE_LABEL[t]}</label>)}</div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <L label="Phone"><Input value={v.phone} maxLength={40} onChange={(e) => set("phone", e.target.value)} />{err("phone")}</L>
        <L label="Email"><Input value={v.email} maxLength={255} onChange={(e) => set("email", e.target.value)} />{err("email")}</L>
        <L label="Hire date"><Input type="date" value={v.hire_date} onChange={(e) => set("hire_date", e.target.value)} /></L>
        <L label="End date"><Input type="date" value={v.termination_date} onChange={(e) => set("termination_date", e.target.value)} />{err("termination_date")}</L>
      </div>
      <L label="Home shop"><Input value={v.home_shop} maxLength={100} onChange={(e) => set("home_shop", e.target.value)} /></L>
      <L label="Supervisor"><select className={sel} value={v.supervisor_id ?? ""} onChange={(e) => set("supervisor_id", e.target.value || null)}><option value="">None</option>{(workers ?? []).filter((w) => w.id !== worker?.id && !w.archived_at).map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</select></L>
      <L label="Dispatch employee (for scheduling)"><select className={sel} value={v.employee_id ?? ""} onChange={(e) => set("employee_id", e.target.value || null)}><option value="">Not linked</option>{(emps ?? []).filter((e) => !linked.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.full_name}{e.active ? "" : " (inactive)"}</option>)}</select></L>
      <div className="grid grid-cols-2 gap-2">
        <L label="Emergency contact"><Input value={v.emergency_contact_name} maxLength={100} onChange={(e) => set("emergency_contact_name", e.target.value)} /></L>
        <L label="Emergency phone"><Input value={v.emergency_contact_phone} maxLength={40} onChange={(e) => set("emergency_contact_phone", e.target.value)} /></L>
      </div>
      <L label="Payroll reference"><Input value={v.payroll_ref} maxLength={100} onChange={(e) => set("payroll_ref", e.target.value)} /></L>
      <p className="text-xs text-muted-foreground">Name, phone and email copy to the linked dispatch employee.</p>
      <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
    </form>
  );
}
