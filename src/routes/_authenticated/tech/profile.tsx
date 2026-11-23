import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "@/lib/auth";
import { myWorkerQuery } from "@/lib/workers";
import { TRADE_LABEL, TYPE_LABEL } from "@/lib/workerRules";
import { EmptyState, Field, Loading } from "@/components/fw/common";
import { WorkerStatusBadge } from "@/components/fw/workforce/WorkerBadges";

export const Route = createFileRoute("/_authenticated/tech/profile")({
  head: () => ({ meta: [
    { title: "My profile — FieldWrench Pro" },
    { name: "description", content: "Your HR profile on file." },
    { property: "og:title", content: "My profile — FieldWrench Pro" },
    { property: "og:description", content: "Your HR profile on file." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: MyProfile,
});

/** Read-only own profile. Pay is never loaded here. */
function MyProfile() {
  const { data: me } = useMe();
  const q = useQuery({ ...myWorkerQuery(me?.userId ?? ""), enabled: !!me?.userId });
  if (q.isLoading || !me) return <Loading />;
  const w = q.data;
  if (!w) return <EmptyState title="No profile on file" hint="Ask the office to set up your worker record." />;
  return (
    <div className="space-y-3 p-3">
      <div><h1 className="text-lg font-semibold">{w.full_name}</h1>
        <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground">{TYPE_LABEL[w.worker_type]} <WorkerStatusBadge status={w.status} /></p></div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3">
        <Field label="Phone">{w.phone}</Field><Field label="Email">{w.email && <span className="break-all">{w.email}</span>}</Field>
        <Field label="Trades">{w.trades.map((t) => TRADE_LABEL[t as keyof typeof TRADE_LABEL] ?? t).join(", ")}</Field>
        <Field label="Home shop">{w.home_shop}</Field>
        <Field label="Hire date">{w.hire_date}</Field>
        <Field label="Emergency contact">{[w.emergency_contact_name, w.emergency_contact_phone].filter(Boolean).join(" · ")}</Field>
      </dl>
      <p className="text-xs text-muted-foreground">To change anything here, contact the office.</p>
    </div>
  );
}
