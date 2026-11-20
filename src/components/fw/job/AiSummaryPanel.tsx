import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Pencil, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/lib/auth";
import type { WoDetail } from "@/lib/data";
import { refreshWoSummary } from "@/lib/woSummary.functions";
import { requireWritten } from "@/lib/writeSafety";

const MSG: Record<string, string> = {
  ok: "Summary updated",
  unchanged: "Summary updated",
  too_little: "Not enough detail on this job to summarize",
  throttled: "Just regenerated — try again in a few seconds",
  failed: "Couldn't generate a summary right now",
  forbidden: "You can't regenerate summaries",
  not_found: "Work order not found",
};

/** Office-only view/edit of the AI job summary shown on technician schedule tiles. */
export function AiSummaryPanel({ wo }: { wo: WoDetail }) {
  const me = useMe().data;
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(wo.ai_summary ?? "");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["wo", wo.id] }); qc.invalidateQueries({ queryKey: ["tech-sched"] }); };
  const regen = useMutation({
    mutationFn: () => refreshWoSummary({ data: { id: wo.id, force: true } }),
    onSuccess: (r) => { refresh(); (r.status === "ok" || r.status === "unchanged" ? toast.success : toast.message)(MSG[r.status]); },
    onError: () => toast.error(MSG['failed']),
  });
  const save = useMutation({
    mutationFn: async () => {
      const v = text.replace(/\s+/g, " ").trim().slice(0, 300);
      requireWritten(await supabase.from("work_orders").update({ ai_summary: v || null, ai_summary_manual: !!v, ai_summary_updated_at: new Date().toISOString() }).eq("id", wo.id).select("id").single());
    },
    onSuccess: () => { setEditing(false); refresh(); toast.success("Summary saved"); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!me?.isStaff) return null;
  return (
    <div className="mb-2 rounded-md border bg-muted/40 px-2.5 py-2">
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
        <span className="text-xs font-semibold text-muted-foreground">Tile summary{wo.ai_summary_manual ? " (edited)" : ""}</span>
        <span className="ml-auto flex gap-1">
          <Button type="button" size="sm" variant="ghost" className="h-8 px-2" onClick={() => { setText(wo.ai_summary ?? ""); setEditing(!editing); }} aria-label="Edit summary"><Pencil className="h-3.5 w-3.5" /></Button>
          <Button type="button" size="sm" variant="ghost" className="h-8 px-2" disabled={regen.isPending} onClick={() => regen.mutate()} aria-label="Regenerate summary"><RefreshCw className={regen.isPending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /></Button>
        </span>
      </div>
      {editing ? (
        <div className="mt-1 space-y-1">
          <Textarea rows={2} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} className="text-sm" aria-label="Summary text" />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>
          </div>
        </div>
      ) : (
        <p className="mt-0.5 text-sm">{wo.ai_summary ?? <span className="text-muted-foreground">No summary yet.</span>}</p>
      )}
    </div>
  );
}
