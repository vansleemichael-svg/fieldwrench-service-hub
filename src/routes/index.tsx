import { safeDocsNext } from "@/lib/docsRedirect";
import { goToDocs } from "@/lib/docsCookie";
import { CompanyField } from "@/components/fw/CompanyField";
import { employeeSignIn } from "@/lib/employee-login.functions";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { enforceRemember, setRemember } from "@/lib/remember";
import { LoginCard } from "@/components/fw/LoginCard";
import { useQueryClient } from "@tanstack/react-query";
import { meQuery, prepareLogin } from "@/lib/auth";
import { loginDestination } from "@/lib/loginDestination";
import { needsMfa } from "@/lib/mfa";

export const Route = createFileRoute("/")({
  ssr: false,
  validateSearch: z.object({ next: z.string().optional() }),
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
      { title: `Sign in — ${BRAND.name}` },
      { name: "description", content: `Office sign-in for ${BRAND.name}.` },
      { property: "og:title", content: `Sign in — ${BRAND.name}` },
      { property: "og:description", content: `Office sign-in for ${BRAND.name}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OfficeLogin,
});

const email = z.string().trim().email("Enter a valid email");
const password = z.string().min(8, "Password must be at least 8 characters");

function OfficeLogin() {
  const { next: nextParam } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"in" | "up" | "forgot">("in");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(fd: FormData) {
    if (busy) return;
    const raw = String(fd.get("email") ?? "").trim();
    const isUsername = mode === "in" && raw.length > 0 && !raw.includes("@");
    const e = isUsername ? { success: true as const, data: raw } : email.safeParse(raw);
    if (!e.success) { toast.error(e.error.issues[0]?.message ?? "Enter a valid email"); return; }
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(e.data, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) throw error;
        setNotice("If that email has an account, a reset link is on its way.");
        return;
      }
      const p = password.safeParse(fd.get("password"));
      if (!p.success) throw new Error(p.error.issues[0]?.message ?? "Enter a valid password");
      if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({ email: e.data, password: p.data, options: { emailRedirectTo: window.location.origin, data: { full_name: String(fd.get("name") ?? "").trim() || undefined } } });
        if (error) throw error;
        if (!data.session) { setNotice("Check your email to confirm your account, then sign in."); return; }
      } else {
        if (isUsername) {
          const r = await employeeSignIn({ data: { code: e.data, password: p.data, company: String(fd.get("company") ?? "").trim() || undefined } });
          if (!r.ok) throw new Error(r.error);
          const { error } = await supabase.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
          if (error) throw error;
        } else {
          const { error } = await supabase.auth.signInWithPassword({ email: e.data, password: p.data });
          if (error) throw error;
        }
      }
      setRemember(fd.get("remember") === "on");
      const to = await prepareLogin(queryClient);
      const docs = safeDocsNext(nextParam);
      if (to === "/mfa") { await navigate({ to, search: docs ? { next: docs } : {}, replace: true }); return; }
      if (await goToDocs(docs)) return;
      await navigate({ to, replace: true });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "forgot" ? "Reset password" : mode === "up" ? "Create account" : "Sign in";
  return (
    <LoginCard subtitle={title}>
      {notice ? (
        <div className="space-y-4 text-center text-sm">
          <p>{notice}</p>
          <Button variant="outline" className="w-full" onClick={() => { setNotice(null); setMode("in"); }}>Back to sign in</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); submit(new FormData(ev.currentTarget)); }}>
          {mode === "in" && <CompanyField />}
          {mode === "up" && (
            <div className="space-y-1.5"><Label htmlFor="name">Full name</Label><Input id="name" name="name" autoComplete="name" className="h-11" maxLength={100} /></div>
          )}
          <div className="space-y-1.5"><Label htmlFor="email">{mode === "in" ? "Email or username" : "Email"}</Label><Input id="email" name="email" type={mode === "in" ? "text" : "email"} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required className="h-11" /></div>
          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === "in" && <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setMode("forgot")}>Forgot password?</button>}
              </div>
              <Input id="password" name="password" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} required className="h-11" />
            </div>
          )}
          {mode === "in" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-primary" /> Remember me</label>}
          <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Please wait…" : mode === "forgot" ? "Send reset link" : title}</Button>
          <p className="text-center text-xs text-muted-foreground">
            {mode === "in"
              ? <span>Need an account? Ask your administrator for an activation email. Signing in with a username? Fill in your company too.</span>
              : <button type="button" className="hover:text-foreground" onClick={() => setMode("in")}>Back to sign in</button>}
          </p>
        </form>
      )}
    </LoginCard>
  );
}
