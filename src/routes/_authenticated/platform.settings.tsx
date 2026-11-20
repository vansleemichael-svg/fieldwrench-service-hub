import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { signOut, useMe } from "@/lib/auth";
import { Card, PageTitle } from "@/components/platform/ui";
import { ThemeToggle } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { TwoFactorSettings } from "@/components/fw/TwoFactorSettings";

export const Route = createFileRoute("/_authenticated/platform/settings")({
  head: () => ({ meta: [{ title: "Settings — FieldWrench Pro console" }, { name: "description", content: "Your webmaster account settings." }, { property: "og:title", content: "Settings — FieldWrench Pro console" }, { property: "og:description", content: "Your webmaster account settings." }] }),
  component: PlatformSettings,
});

function PlatformSettings() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Your account">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Signed in as</dt><dd className="font-medium">{me?.email}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Role</dt><dd>Platform administrator</dd></div>
          </dl>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => signOut().then(() => navigate({ to: "/", replace: true }))}>Sign out</Button>
        </Card>
        <Card title="Two-step verification">
          <TwoFactorSettings />
        </Card>
        <Card title="Appearance">
          <div className="flex items-center justify-between gap-2 text-sm"><span>Dark mode</span><ThemeToggle className="grid h-11 w-11 place-items-center border hover:bg-muted" /></div>
        </Card>
      </div>
    </>
  );
}
