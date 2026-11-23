import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { verifyOwnPassword } from "@/lib/password.functions";
import { passwordChangeError, PW_MAX, PW_MIN } from "@/lib/passwordRules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Inline own-password change (no dialogs, so it also suits the technician app). */
export function ChangePassword({ large = false }: { large?: boolean }) {
  const verify = useServerFn(verifyOwnPassword);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [conf, setConf] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const h = large ? "h-12 text-base" : "h-10";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordChangeError(cur, next, conf);
    setErr(problem);
    if (problem) return;
    setBusy(true);
    try {
      const r = await verify({ data: { current: cur } });
      if (!r.ok) { setErr(r.error); return; }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) {
        setErr(/aal2|reauth|mfa/i.test(error.message) ? "Verify your two-step code again (sign out and back in), then retry." : error.message);
        return;
      }
      await supabase.rpc("log_own_password_change");
      setCur(""); setNext(""); setConf("");
      toast.success("Password changed");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-describedby={err ? "pw-err" : undefined}>
      <label className="space-y-1 text-xs text-muted-foreground">Current password
        <Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className={h} maxLength={PW_MAX} required />
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">New password ({PW_MIN}+ characters)
        <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={h} minLength={PW_MIN} maxLength={PW_MAX} required />
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">Confirm new password
        <Input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} className={h} minLength={PW_MIN} maxLength={PW_MAX} required />
      </label>
      {err && <p id="pw-err" role="alert" className="text-sm text-destructive sm:col-span-3">{err}</p>}
      <div className="sm:col-span-3"><Button type="submit" disabled={busy} className={large ? "h-12 w-full" : "h-10"}>{busy ? "Checking…" : "Change password"}</Button></div>
    </form>
  );
}
