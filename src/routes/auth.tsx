import { createFileRoute, redirect } from "@tanstack/react-router";

/** Legacy sign-in URL — office sign-in now lives at "/". */
export const Route = createFileRoute("/auth")({
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
});
