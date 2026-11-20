import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { LoginCard } from "@/components/fw/LoginCard";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: `Set a new password — ${BRAND.name}` },
      { name: "description", content: `Choose a new password for ${BRAND.name}.` },
      { property: "og:title", content: `Set a new password — ${BRAND.name}` },
      { property: "og:description", content: `Choose a new password for ${BRAND.name}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function submit(fd: FormData) {
    const pw = String(fd.get("password") ?? "");
    if (pw.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    if (pw !== fd.get("confirm")) { toast.error("Passwords don't match"); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Password updated");
    navigate({ to: "/", replace: true });
  }
  return (
    <LoginCard subtitle="Set a new password">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
        <div className="space-y-1.5"><Label htmlFor="pw">New password</Label><Input id="pw" name="password" type="password" autoComplete="new-password" required className="h-11" /></div>
        <div className="space-y-1.5"><Label htmlFor="pw2">Confirm password</Label><Input id="pw2" name="confirm" type="password" autoComplete="new-password" required className="h-11" /></div>
        <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Saving…" : "Update password"}</Button>
      </form>
    </LoginCard>
  );
}
