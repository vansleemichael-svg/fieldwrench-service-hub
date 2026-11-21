import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { Activity, Building2, LayoutDashboard, LogOut, Settings } from "lucide-react";
import { meQuery, signOut, useMe } from "@/lib/auth";
import { BrandMark } from "@/components/fw/BrandMark";
import { ActingBanner } from "@/components/fw/ActingBanner";
import { ThemeToggle } from "@/components/fw/common";
import { Require2FA, useConsoleAal } from "@/components/platform/Require2FA";

export const Route = createFileRoute("/_authenticated/platform")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me?.platformAdmin) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Master console — FieldWrench Pro" },
      { name: "description", content: "Manage every company workspace on FieldWrench Pro." },
      { property: "og:title", content: "Master console — FieldWrench Pro" },
      { property: "og:description", content: "Manage every company workspace on FieldWrench Pro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlatformLayout,
});

const NAV = [
  { to: "/platform", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/platform/companies", label: "Companies", icon: Building2, exact: false },
  { to: "/platform/activity", label: "Activity", icon: Activity, exact: false },
  { to: "/platform/settings", label: "Settings", icon: Settings, exact: false },
] as const;

function PlatformLayout() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const aal = useConsoleAal();
  const out = () => signOut().then(() => navigate({ to: "/", replace: true }));
  return (
    <div className="flex min-h-dvh flex-col bg-muted/40">
      <div className="flex min-h-0 flex-1">
        {/* Desktop: slim navy sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col bg-rail text-rail-foreground md:flex">
          <div className="flex items-center gap-2 px-4 py-4">
            <BrandMark />
            <div className="min-w-0"><div className="truncate text-sm font-extrabold">FieldWrench Pro</div><div className="text-xs text-rail-muted">Master console</div></div>
          </div>
          <nav className="flex-1 space-y-1 px-2">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: n.exact }}
                className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-rail-foreground/85 hover:bg-rail-active hover:text-rail-foreground"
                activeProps={{ className: "!bg-primary !text-primary-foreground" }}>
                <n.icon className="h-4 w-4" />{n.label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-rail-active p-3">
            <div className="truncate text-xs text-rail-muted">Signed in as</div>
            <div className="truncate text-sm font-medium" title={me?.email}>{me?.email}</div>
            <div className="mt-2 flex gap-1">
              <ThemeToggle className="grid h-10 w-10 place-items-center" />
              <button type="button" aria-label="Sign out" onClick={out} className="grid h-10 w-10 place-items-center rounded-md hover:bg-rail-active"><LogOut className="h-4 w-4" /></button>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <ActingBanner />
          {/* Mobile: slim top bar with the admin email */}
          <header className="flex items-center gap-2 bg-rail px-3 py-2 text-rail-foreground md:hidden">
            <BrandMark />
            <div className="min-w-0 flex-1"><div className="text-sm font-extrabold">Master console</div><div className="truncate text-xs text-rail-muted">{me?.email}</div></div>
            <ThemeToggle className="grid h-11 w-11 place-items-center" />
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:p-6 md:pb-6">
            {aal === "ok" ? <Outlet /> : aal === "missing" ? <Require2FA /> : null}
          </main>
        </div>
      </div>

      {/* Mobile: bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-rail-active bg-rail pb-[env(safe-area-inset-bottom)] text-rail-foreground md:hidden" aria-label="Console">
        {NAV.map((n) => (
          <Link key={n.to} to={n.to} activeOptions={{ exact: n.exact }}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-rail-muted"
            activeProps={{ className: "!text-primary" }}>
            <n.icon className="h-5 w-5" />{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
