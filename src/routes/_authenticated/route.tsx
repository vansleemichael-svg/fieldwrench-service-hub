import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { DisplaySync } from "@/components/fw/DisplayControls";
import { supabase } from "@/integrations/supabase/client";
import { enforceRemember } from "@/lib/remember";
import { needsMfa } from "@/lib/mfa";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    await enforceRemember();
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: location.pathname.startsWith("/tech") ? "/tech/login" : "/" });
    if (await needsMfa()) throw redirect({ to: "/mfa", search: { next: location.pathname } });
  },
  component: () => <><DisplaySync /><Outlet /></>,
});
