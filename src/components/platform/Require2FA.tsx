import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TwoFactorSettings } from "@/components/fw/TwoFactorSettings";

/** "ok" = session verified with 2FA; "missing" = no authenticator set up yet; null = checking. */
export function useConsoleAal() {
  const [state, setState] = useState<null | "ok" | "missing">(null);
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!alive) return;
      if (data?.currentLevel === "aal2") setState("ok");
      else if (data?.nextLevel === "aal2") navigate({ to: "/mfa", search: { next: "/platform" }, replace: true });
      else setState("missing");
    };
    void check();
    const { data: sub } = supabase.auth.onAuthStateChange((e) => { if (e === "MFA_CHALLENGE_VERIFIED" || e === "TOKEN_REFRESHED" || e === "USER_UPDATED") void check(); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [navigate]);
  return state;
}

export function Require2FA() {
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" />Set up 2FA to use the console</div>
        <p className="mt-1 text-sm text-muted-foreground">The master console can enter, pause and create company workspaces, so it needs two-step verification. Set it up below; the console opens as soon as it's on.</p>
      </div>
      <TwoFactorSettings />
    </div>
  );
}
