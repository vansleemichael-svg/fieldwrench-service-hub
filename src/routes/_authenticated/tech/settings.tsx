import { createFileRoute } from "@tanstack/react-router";
import { DisplayControls } from "@/components/fw/DisplayControls";
import { TwoFactorSettings } from "@/components/fw/TwoFactorSettings";

export const Route = createFileRoute("/_authenticated/tech/settings")({
  head: () => ({ meta: [{ title: "Settings — FieldWrench Pro" }, { name: "description", content: "Theme, text size and contrast for the FieldWrench Pro technician app." }] }),
  component: TechSettings,
});

function TechSettings() {
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-bold">Settings</h1>
      <section aria-labelledby="disp" className="rounded-lg border bg-card p-4">
        <h2 id="disp" className="mb-3 text-sm font-semibold">Display</h2>
        <DisplayControls basic />
        <p className="mt-3 text-xs text-muted-foreground">Saved to your account, so it follows you to any phone or computer.</p>
      </section>
      <section aria-labelledby="mfa" className="rounded-lg border bg-card p-4">
        <h2 id="mfa" className="mb-3 text-sm font-semibold">Two-step verification</h2>
        <TwoFactorSettings />
      </section>
    </div>
  );
}
