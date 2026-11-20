import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { BrandMark } from "@/components/fw/BrandMark";
import { ThemeToggle } from "@/components/fw/common";

/** Minimal centered sign-in frame shared by office (/) and technician (/tech/login) logins. */
export function LoginCard({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="absolute right-3 top-3"><ThemeToggle /></div>
      <main className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <BrandMark className="h-10 w-10 rounded-xl" />
          <p className="text-base font-extrabold tracking-tight">{BRAND.name}</p>
          {BRAND.company !== BRAND.name && (
            <p className="-mt-1.5 text-xs text-muted-foreground">{BRAND.company}</p>
          )}
          <h1 className="text-lg font-semibold">{subtitle}</h1>
        </div>
        {children}
      </main>
    </div>
  );
}
