import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { toast } from "sonner";
import { useEmployees } from "@/lib/data";
import { useMe } from "@/lib/auth";
import { DisplayControls } from "@/components/fw/DisplayControls";
import { TwoFactorSettings } from "@/components/fw/TwoFactorSettings";
import { ChangePassword } from "@/components/fw/ChangePassword";
import { resolveTechColors, tc, TECH_PALETTE, usePrefs, useSavePrefs, useSetTechColor, useTechColorChoices, type BoardView } from "@/lib/techColors";
import { Loading } from "@/components/fw/common";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/account")({
  head: () => ({
    meta: [
      { title: "My preferences — FieldWrench Pro" },
      { name: "description", content: "Personal technician colors, default board view and theme." },
      { property: "og:title", content: "My preferences — FieldWrench Pro" },
      { property: "og:description", content: "Personal technician colors, default board view and theme." },
    ],
  }),
  component: Account,
});

const sel = "h-9 rounded-md border bg-background px-2 text-sm";

function Account() {
  const { data: me } = useMe();
  const { data: emps, isLoading } = useEmployees();
  const techs = useMemo(() => (emps ?? []).filter((e) => e.active), [emps]);
  const { data: choices } = useTechColorChoices();
  const colors = resolveTechColors(techs.map((t) => t.id), choices ?? {});
  const setColor = useSetTechColor();
  const { data: prefs } = usePrefs();
  const save = useSavePrefs();
  const ok = { onSuccess: () => toast.success("Saved"), onError: (e: Error) => toast.error(e.message) };

  if (isLoading || !prefs) return <Loading />;
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-3 md:p-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">My preferences</h1>
        <p className="text-sm text-muted-foreground">{me?.name} · these settings only affect your own view.</p>
      </div>

      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-4 text-sm font-semibold">Display</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="block text-xs text-muted-foreground">Default board view</span>
            <select className={cn(sel, "w-full")} value={prefs.default_board_view} onChange={(e) => save.mutate({ default_board_view: e.target.value as BoardView }, ok)}>
              <option value="all">All technicians</option>
              <option value="single">One technician</option>
              <option value="multi">Side by side (last selection)</option>
            </select>
          </label>
        </div>
      </section>

      <section aria-labelledby="pw-h" className="rounded-lg border bg-card p-5">
        <h2 id="pw-h" className="mb-3 text-sm font-semibold">Change password</h2>
        <ChangePassword />
      </section>

      <section aria-labelledby="mfa-h" className="rounded-lg border bg-card p-5">
        <h2 id="mfa-h" className="mb-3 text-sm font-semibold">Two-step verification</h2>
        <TwoFactorSettings />
      </section>

      <section aria-labelledby="a11y-h" className="rounded-lg border bg-card p-5">
        <h2 id="a11y-h" className="text-sm font-semibold">Accessibility &amp; theme</h2>
        <p className="mb-4 text-xs text-muted-foreground">Applies instantly and follows you to any device. Also available from the accessibility button at the bottom of the left menu.</p>
        <DisplayControls />
      </section>

      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-sm font-semibold">Technician colors</h2>
        <p className="mb-4 text-xs text-muted-foreground">Used on your dispatch board tiles, column headers and dashboard. Other office users keep their own colors.</p>
        {techs.length === 0 ? <p className="text-sm text-muted-foreground">No active technicians.</p> : (
          <ul className="divide-y">
            {techs.map((t) => {
              const cur = colors[t.id]!;
              const custom = !!choices?.[t.id];
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="inline-flex h-7 min-w-36 items-center rounded-md px-2.5 text-sm font-medium" style={{ background: tc(cur).solid, color: tc(cur).fg }}>{t.full_name}</span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Color for ${t.full_name}`}>
                    {TECH_PALETTE.map((p) => (
                      <button key={p.token} type="button" role="radio" aria-checked={cur === p.token} aria-label={p.name} title={p.name}
                        onClick={() => setColor.mutate({ employeeId: t.id, token: p.token }, { onError: (e) => toast.error(e.message) })}
                        className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-card transition", cur === p.token ? "ring-2 ring-foreground" : "hover:scale-110")}
                        style={{ background: `var(--${p.token})` }} />
                    ))}
                  </div>
                  {custom && <button type="button" className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setColor.mutate({ employeeId: t.id, token: null })}>Reset</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
