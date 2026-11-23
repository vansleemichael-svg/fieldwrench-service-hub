import { cn } from "@/lib/utils";
import { STATUS_LABEL, statusTone, type WorkerStatus } from "@/lib/workerRules";

const TONE = { ok: "bg-success/15 text-success", info: "bg-primary/15 text-primary", warn: "bg-warning/20 text-foreground", muted: "bg-muted text-muted-foreground" };
export function WorkerStatusBadge({ status, className }: { status: WorkerStatus; className?: string }) {
  return <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium", TONE[statusTone(status)], className)}>{STATUS_LABEL[status]}</span>;
}
export function UnlinkedBadge() {
  return <span title="Can't be scheduled until linked to a dispatch employee" className="inline-flex items-center rounded border border-warning px-1.5 py-0.5 text-[11px] font-medium">Not linked to dispatch</span>;
}
