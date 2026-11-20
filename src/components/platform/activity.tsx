import { Building2, KeyRound, Mail, PauseCircle, Pencil, Trash2 } from "lucide-react";
import { describeEvent, eventKind, groupByDay, type ActivityRow, type EventKind } from "@/lib/platformActivity";
import { cn } from "@/lib/utils";

const KIND: Record<EventKind, { icon: typeof Building2; cls: string }> = {
  company: { icon: Building2, cls: "bg-primary/15 text-primary" },
  access: { icon: KeyRound, cls: "bg-rail/15 text-foreground" },
  invite: { icon: Mail, cls: "bg-success/15 text-success" },
  pause: { icon: PauseCircle, cls: "bg-warning/25 text-foreground" },
  danger: { icon: Trash2, cls: "bg-destructive/15 text-destructive" },
  change: { icon: Pencil, cls: "bg-muted text-muted-foreground" },
};

export function ActivityTimeline({ rows }: { rows: ActivityRow[] }) {
  return (
    <div className="space-y-4">
      {groupByDay(rows).map((g) => (
        <div key={g.day}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.day}</h3>
          <ol className="space-y-1">
            {g.rows.map((r, i) => {
              const k = KIND[eventKind(r.action)];
              const Icon = k.icon;
              return (
                <li key={`${r.created_at}-${i}`} className="flex items-start gap-3 rounded-md px-1 py-1.5">
                  <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full", k.cls)}><Icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug">{describeEvent(r)}</p>
                    <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
