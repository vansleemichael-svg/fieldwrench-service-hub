import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { slugFromHost } from "@/lib/loginGuard";
import { loginCompany } from "@/lib/employee-login.functions";

/**
 * On a company web address (acme.fieldwrenchpro.com) shows which company you're signing in to.
 * Elsewhere (preview, bare domain) asks for the company's web-address name instead.
 */
export function CompanyField({ className }: { className?: string }) {
  const [state, setState] = useState<{ slug: string | null; name: string | null } | null>(null);
  useEffect(() => {
    const slug = slugFromHost(window.location.host);
    setState({ slug, name: null });
    if (slug) loginCompany().then((c) => setState({ slug, name: c?.name ?? null })).catch(() => {});
  }, []);
  if (!state) return null;
  if (state.slug) return <p className="text-center text-sm text-muted-foreground">Signing in to <span className="font-medium text-foreground">{state.name ?? state.slug}</span></p>;
  return (
    <div className="space-y-1.5">
      <Label htmlFor="company">Company</Label>
      <Input id="company" name="company" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. acme" className={className ?? "h-11"} maxLength={40} />
    </div>
  );
}
