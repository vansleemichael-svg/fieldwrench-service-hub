import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { signOut, useMe } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/pending")({
  head: () => ({ meta: [{ title: "Access pending — FieldWrench Pro" }, { name: "description", content: "Waiting for an administrator to assign a role." }, { property: "og:title", content: "Access pending" }, { property: "og:description", content: "Waiting for role assignment." }] }),
  component: Pending,
});

function Pending() {
  const { data: me } = useMe();
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm rounded-lg border bg-card p-6 text-center">
        <h1 className="font-display text-xl font-bold">{me?.suspended ? "Account paused" : "Access pending"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {me?.suspended
            ? "Your company's workspace is paused. Contact your company Owner or FieldWrench Pro support."
            : `${me?.email ?? ""} is signed in but doesn't have a role yet. Ask an administrator to assign you Office or Technician access in Settings → Users.`}
        </p>
        <Button className="mt-4" variant="outline" onClick={() => signOut().then(() => (window.location.href = "/"))}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
