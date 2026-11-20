import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";

/** Inline (no pop-ups) setup and removal of an authenticator-app second factor for the signed-in user. */
export function TwoFactorSettings() {
  const qc = useQueryClient();
  const factors = useQuery({
    queryKey: ["mfa-factors"],
    queryFn: async () => (await supabase.auth.mfa.listFactors()).data?.all ?? [],
  });
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const verified = factors.data?.find((f) => f.factor_type === "totp" && f.status === "verified");
  const refresh = () => qc.invalidateQueries({ queryKey: ["mfa-factors"] });

  async function start() {
    setBusy(true);
    // Clear any half-finished setup first so a fresh QR code can be issued.
    for (const f of factors.data ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `${BRAND.name} ${Date.now()}`, issuer: BRAND.name });
    setBusy(false);
    if (error || !data) { toast.error(error?.message ?? "Could not start setup"); return; }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirm(code: string) {
    if (!enroll) return;
    if (!/^\d{6}$/.test(code)) { toast.error("Enter the 6-digit code"); return; }
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    setBusy(false);
    if (error) { toast.error("That code didn't work. Try the newest code."); return; }
    setEnroll(null);
    toast.success("Two-step verification is on");
    refresh();
  }

  async function remove() {
    if (!verified) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: verified.id });
    setBusy(false);
    setConfirmRemove(false);
    if (error) { toast.error(error.message); return; }
    await supabase.auth.refreshSession();
    toast.success("Two-step verification turned off");
    refresh();
  }

  if (factors.isLoading) return <p className="text-sm text-muted-foreground" role="status">Loading…</p>;

  if (verified) {
    return (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" /> <span><span className="font-medium">On.</span> You'll enter a code from your authenticator app each time you sign in.</span></p>
        {confirmRemove ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm turning off two-step verification">
            <span className="text-sm">Turn off two-step verification?</span>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={remove}>Yes, turn off</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>Cancel</Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirmRemove(true)}>Turn off</Button>
        )}
      </div>
    );
  }

  if (enroll) {
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); confirm(String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "")); }}>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</li>
          <li>Scan this QR code, or type the setup key.</li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        {/* QR codes must stay dark-on-white to scan, in any theme. */}
        <div className="w-fit rounded-lg p-2 ring-1 ring-border" style={{ background: "white" }}>
          <img src={enroll.qr} alt="QR code to add this account to your authenticator app" className="h-40 w-40" />
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Can't scan? Type this setup key into the app instead:</p>
          <div className="flex max-w-sm items-center gap-2">
            <code className="flex-1 select-all break-all rounded-md border border-border bg-muted px-2 py-1.5 font-mono text-xs text-foreground">{enroll.secret}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(enroll.secret);
                  toast.success("Setup key copied");
                } catch {
                  toast.error("Couldn't copy — select the key and copy it by hand");
                }
              }}
            >
              Copy
            </Button>
          </div>
        </div>
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="mfa-enroll-code">Code from the app</Label>
          <Input id="mfa-enroll-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="h-11 font-mono tracking-widest" />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Checking…" : "Turn on"}</Button>
          <Button type="button" variant="ghost" onClick={async () => { await supabase.auth.mfa.unenroll({ factorId: enroll.id }); setEnroll(null); refresh(); }}>Cancel</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Off. Add a code from an authenticator app on your phone as a second step when signing in.</p>
      <Button type="button" size="sm" onClick={start} disabled={busy}>{busy ? "Starting…" : "Set up authenticator app"}</Button>
    </div>
  );
}
