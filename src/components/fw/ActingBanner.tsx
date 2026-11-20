import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";

/** Shown whenever the webmaster is working inside a company's workspace. */
export function ActingBanner() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!me?.acting) return null;
  const exit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("platform_exit");
    if (error) { toast.error(error.message); setBusy(false); return; }
    qc.clear();
    await navigate({ to: "/platform", replace: true });
  };
  return (
    <div role="status" className="flex shrink-0 items-center justify-center gap-3 bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
      <span className="truncate">Acting in {me.companyName ?? "a workspace"} — every action is logged</span>
      <button type="button" onClick={exit} disabled={busy} className="min-h-9 rounded border border-primary-foreground/60 px-2 text-xs hover:bg-primary-foreground/10 md:min-h-0 md:py-0.5">Exit</button>
    </div>
  );
}
