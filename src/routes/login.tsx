import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { safeDocsNext } from "@/lib/docsRedirect";

/** /login?next=<docs url> → office sign-in, keeping only an allowed docs destination. */
export const Route = createFileRoute("/login")({
  validateSearch: z.object({ next: z.string().optional() }),
  beforeLoad: ({ search }) => {
    const next = safeDocsNext(search.next);
    throw redirect({ to: "/", search: next ? { next } : {}, replace: true });
  },
});
