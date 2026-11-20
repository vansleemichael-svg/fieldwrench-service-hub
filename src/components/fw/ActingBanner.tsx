import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { timeLeft } from "@/lib/platformActivity";
import { cn } from "@/lib/utils";

/** Fixed bar shown whenever the webmaster is working inside a company's workspace; ends the visit at 60 minutes. */
export function ActingBanner() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const acting = !!me?.acting;
  useEffect(() => {
    if (!acting) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [acting]);
  const left = timeLeft(me?.actingExpiresAt ?? null, now);
  const warned = left !== null && left.ms < 5 * 60_000;
  useEffect(() => {
    if (acting && me?.actingExpiresAt && !left) {
      toast.info("Your 60-minute visit ended");
      qc.clear();
      navigate({ to: "/platform", replace: true });
    }
  }, [acting, left, me?.actingExpiresAt, navigate, qc]);
  if (!acting) return null;
  const exit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("platform_exit");
    if (error) { toast.error(error.message); setBusy(false); return; }
    qc.clear();
    await navigate({ to: "/platform", replace: true });
  };
  return (
    <div role="status" className={cn("sticky top-0 z-50 flex shrink-0 items-center justify-center gap-3 px-3 py-1.5 text-sm font-semibold", warned ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground")}>
      <span className="truncate">Viewing as {me?.companyName ?? "a workspace"}</span>
      {left && <span className="tabular-nums opacity-90">{left.label} left</span>}
      <button type="button" onClick={exit} disabled={busy} className="min-h-11 rounded border border-current/60 px-3 text-xs hover:bg-background/10 md:min-h-8">Exit</button>
    </div>
  );
}
