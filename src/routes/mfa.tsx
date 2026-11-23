import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { LoginCard } from "@/components/fw/LoginCard";
import { safeNext } from "@/lib/mfa";
import { safeDocsNext } from "@/lib/docsRedirect";
import { goToDocs } from "@/lib/docsCookie";
import { useQueryClient } from "@tanstack/react-query";
import { prepareLogin } from "@/lib/auth";

export const Route = createFileRoute("/mfa")({
  ssr: false,
  validateSearch: z.object({ next: z.string().optional() }),
  head: () => ({
    meta: [
      { title: `Two-step verification — ${BRAND.name}` },
      { name: "description", content: `Enter the code from your authenticator app to finish signing in to ${BRAND.name}.` },
      { property: "og:title", content: `Two-step verification — ${BRAND.name}` },
      { property: "og:description", content: `Enter your authenticator code to sign in to ${BRAND.name}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MfaPage,
});

function MfaPage() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const toLogin = (next ?? "").startsWith("/tech") ? "/tech/login" : "/";

  async function verify(code: string) {
    if (!/^\d{6}$/.test(code)) { toast.error("Enter the 6-digit code"); return; }
    setBusy(true);
    const { data: f } = await supabase.auth.mfa.listFactors();
    const factor = f?.totp.find((x) => x.status === "verified");
    if (!factor) { setBusy(false); navigate({ to: safeNext(next), replace: true }); return; }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setBusy(false);
    if (error) { toast.error("That code didn't work. Try the newest code."); return; }
    const destination = await prepareLogin(queryClient);
    if (await goToDocs(safeDocsNext(next))) return;
    await navigate({ to: next ? safeNext(next) : destination, replace: true });
  }

  return (
    <LoginCard subtitle="Two-step verification">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verify(String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "")); }}>
        <p className="text-sm text-muted-foreground">Open your authenticator app and enter the 6-digit code for {BRAND.name}.</p>
        <div className="space-y-1.5">
          <Label htmlFor="mfa-code">Code</Label>
          <Input id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus className="h-12 text-center font-mono text-xl tracking-[0.4em]" />
        </div>
        <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Checking…" : "Verify"}</Button>
        <button type="button" className="w-full text-center text-xs text-muted-foreground hover:text-foreground" onClick={async () => { await supabase.auth.signOut(); navigate({ to: toLogin, replace: true }); }}>
          Use a different account
        </button>
      </form>
    </LoginCard>
  );
}
