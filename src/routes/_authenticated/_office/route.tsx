import { createFileRoute, redirect } from "@tanstack/react-router";
import { meQuery } from "@/lib/auth";
import { lazy, Suspense } from "react";

const OfficeShell = lazy(() => import("@/components/fw/OfficeShell").then((m) => ({ default: m.OfficeShell })));

export const Route = createFileRoute("/_authenticated/_office")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/" });
    if (me.suspended) throw redirect({ to: "/pending" });
    if (!me.isStaff && me.platformAdmin) throw redirect({ to: "/platform" });
    if (!me.isStaff) throw redirect({ to: me.isTech ? "/tech" : "/pending" });
  },
  component: () => <Suspense fallback={<div role="status" aria-label="Loading office" className="min-h-screen bg-background p-4"><div className="h-10 animate-pulse rounded bg-muted" /></div>}><OfficeShell /></Suspense>,
});
