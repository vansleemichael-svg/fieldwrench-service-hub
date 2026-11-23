import { safeDocsNext } from "@/lib/docsRedirect";
import { goToDocs } from "@/lib/docsCookie";
import { z as zz } from "zod";
import { CompanyField } from "@/components/fw/CompanyField";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { employeeSignIn } from "@/lib/employee-login.functions";
import { enforceRemember, setRemember } from "@/lib/remember";
import { LoginCard } from "@/components/fw/LoginCard";
import { useQueryClient } from "@tanstack/react-query";
import { meQuery, prepareLogin } from "@/lib/auth";
import { loginDestination } from "@/lib/loginDestination";
import { needsMfa } from "@/lib/mfa";

export const Route = createFileRoute("/tech_/login")({
  ssr: false,
  validateSearch: zz.object({ next: zz.string().optional() }),
  beforeLoad: async ({ context, search }) => {
    const docs = safeDocsNext(search.next);
    await enforceRemember();
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    if (await needsMfa()) throw redirect({ to: "/mfa", search: docs ? { next: docs } : {}, replace: true });
    if (await goToDocs(docs)) return new Promise<never>(() => {});
    const me = await context.queryClient.ensureQueryData(meQuery);
    throw redirect({ to: loginDestination(me?.group ?? null, me?.platformAdmin), replace: true });
  },
  head: () => ({
    meta: [
      { title: `Technician sign-in — ${BRAND.name}` },
      { name: "description", content: `Technician sign-in for ${BRAND.name}.` },
      { property: "og:title", content: `Technician sign-in — ${BRAND.name}` },
      { property: "og:description", content: `Technician sign-in for ${BRAND.name}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "manifest", href: "/manifest.webmanifest" }],
  }),
  component: TechLogin,
});

function TechLogin() {
  const { next: nextParam } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [useEmail, setUseEmail] = useState(false);

  async function submit(fd: FormData) {
    if (busy) return;
    const id = String(fd.get("id") ?? "").trim();
    const pw = String(fd.get("password") ?? "");
    if (!id || !pw) { toast.error("Enter your login and password"); return; }
    setBusy(true);
    try {
      if (useEmail) {
        const { error } = await supabase.auth.signInWithPassword({ email: id, password: pw });
        if (error) throw error;
      } else {
        const r = await employeeSignIn({ data: { code: id, password: pw, company: String(fd.get("company") ?? "").trim() || undefined } });
        if (!r.ok) throw new Error(r.error);
        const { error } = await supabase.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
        if (error) throw error;
      }
      setRemember(fd.get("remember") === "on");
      const to = await prepareLogin(queryClient);
      const docs = safeDocsNext(nextParam);
      if (to === "/mfa") { await navigate({ to, search: docs ? { next: docs } : {}, replace: true }); return; }
      if (await goToDocs(docs)) return;
      await navigate({ to, replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <LoginCard subtitle="Technician sign in">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
        {!useEmail && <CompanyField className="h-12 text-base" />}
        <div className="space-y-1.5">
          <Label htmlFor="id">{useEmail ? "Email" : "Employee ID or username"}</Label>
          <Input id="id" name="id" key={String(useEmail)} type={useEmail ? "email" : "text"} inputMode={useEmail ? "email" : "text"} autoComplete="username" required className="h-12 text-base" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="pw">Password</Label>
            <a href="/" className="text-xs text-muted-foreground hover:text-foreground">Forgot password?</a>
          </div>
          <Input id="pw" name="password" type="password" autoComplete="current-password" required className="h-12 text-base" />
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="remember" defaultChecked className="h-5 w-5 accent-primary" /> Remember me</label>
        <Button type="submit" className="h-12 w-full text-base" disabled={busy}>{busy ? "Please wait…" : "Sign in"}</Button>
        <p className="text-center text-xs text-muted-foreground">
          <button type="button" className="hover:text-foreground" onClick={() => setUseEmail(!useEmail)}>{useEmail ? "Use Employee ID or username instead" : "Sign in with email instead"}</button>
        </p>
      </form>
    </LoginCard>
  );
}
