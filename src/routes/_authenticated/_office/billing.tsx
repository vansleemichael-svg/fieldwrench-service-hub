import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { requirePermission } from "@/lib/auth";
import { PageHeader, SettingsRow, SettingsTable } from "@/components/fw/common";

const billingQuery = queryOptions({
  queryKey: ["billing-company"],
  queryFn: async () => {
    const { data, error } = await supabase.from("companies").select("name,plan,status").maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const Route = createFileRoute("/_authenticated/_office/billing")({
  beforeLoad: requirePermission("view_billing"),
  loader: ({ context }) => context.queryClient.ensureQueryData(billingQuery),
  head: () => ({ meta: [
    { title: "Billing — FieldWrench Pro" },
    { name: "description", content: "Your FieldWrench Pro plan and subscription status." },
    { property: "og:title", content: "Billing — FieldWrench Pro" },
    { property: "og:description", content: "Plan and subscription status." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Billing,
});

function Billing() {
  const { data } = useSuspenseQuery(billingQuery);
  return (
    <div>
      <PageHeader title="Billing" subtitle="Plan and subscription" />
      <div className="mx-auto max-w-3xl space-y-4 p-3 md:p-6">
        <SettingsTable title="Subscription">
          <SettingsRow label="Company">{data?.name ?? "—"}</SettingsRow>
          <SettingsRow label="Plan">{data?.plan ?? "—"}</SettingsRow>
          <SettingsRow label="Status"><span className="capitalize">{data?.status ?? "—"}</span></SettingsRow>
        </SettingsTable>
        <div className="flex items-start gap-3 rounded-lg border border-dashed bg-card p-4 text-sm">
          <CreditCard className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <div><p className="font-medium">Billing coming soon</p><p className="text-muted-foreground">Invoices, payment method and plan changes will appear here. Nothing is charged yet.</p></div>
        </div>
      </div>
    </div>
  );
}
