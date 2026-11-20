import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { LoginCard } from "@/components/fw/LoginCard";

export const Route = createFileRoute("/activate")({
  ssr: false,
  head: () => ({
    meta: [
      { title: `Activate your account — ${BRAND.name}` },
      { name: "description", content: `Choose your password to activate your ${BRAND.name} account.` },
      { property: "og:title", content: `Activate your account — ${BRAND.name}` },
      { property: "og:description", content: `Choose your password to activate your ${BRAND.name} account.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Activate,
});

function Activate() {
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let done = false;
    const take = (s: { user: { email?: string; user_metadata?: Record<string, unknown> } } | null) => {
      if (!s || done) return;
      done = true;
      setEmail(s.user.email ?? "");
      setName(String(s.user.user_metadata?.["full_name"] ?? ""));
      setState("ready");
    };
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => take(s));
    supabase.auth.getSession().then(({ data }) => take(data.session));
    const t = setTimeout(() => { if (!done) setState("invalid"); }, 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  async function submit(fd: FormData) {
    const fullName = String(fd.get("name") ?? "").trim();
    const pw = String(fd.get("password") ?? "");
    if (!fullName) { toast.error("Enter your name"); return; }
    if (pw.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    if (pw !== fd.get("confirm")) { toast.error("Passwords don't match"); return; }
    setBusy(true);
    const { data, error } = await supabase.auth.updateUser({ password: pw, data: { full_name: fullName } });
    if (!error && data.user) await supabase.from("profiles").update({ full_name: fullName }).eq("id", data.user.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Account activated");
    navigate({ to: "/", replace: true });
  }

  return (
    <LoginCard subtitle="Activate your account">
      {state === "loading" && <p className="text-center text-sm text-muted-foreground" role="status">Checking your activation link…</p>}
      {state === "invalid" && (
        <div className="space-y-3 text-center text-sm" role="alert">
          <p>This activation link is invalid or has expired.</p>
          <p className="text-muted-foreground">Ask your administrator to send a new activation email.</p>
        </div>
      )}
      {state === "ready" && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
          <div className="space-y-1.5"><Label htmlFor="act-email">Username (email)</Label><Input id="act-email" value={email} readOnly className="h-11 bg-muted" /></div>
          <div className="space-y-1.5"><Label htmlFor="act-name">Your name</Label><Input id="act-name" name="name" defaultValue={name} autoComplete="name" required className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="act-pw">Choose a password</Label><Input id="act-pw" name="password" type="password" autoComplete="new-password" minLength={8} required className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="act-pw2">Confirm password</Label><Input id="act-pw2" name="confirm" type="password" autoComplete="new-password" required className="h-11" /></div>
          <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Activating…" : "Activate account"}</Button>
        </form>
      )}
    </LoginCard>
  );
}
