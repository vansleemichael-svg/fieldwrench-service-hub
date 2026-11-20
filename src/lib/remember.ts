import { supabase } from "@/integrations/supabase/client";

const NO_REMEMBER = "fw-no-remember";
const ALIVE = "fw-session-alive";

/** Call right after a successful sign-in. */
export function setRemember(remember: boolean) {
  if (typeof window === "undefined") return;
  if (remember) localStorage.removeItem(NO_REMEMBER);
  else localStorage.setItem(NO_REMEMBER, "1");
  sessionStorage.setItem(ALIVE, "1");
}

/** If the user chose not to be remembered and this is a fresh app/browser launch, end the session. */
export async function enforceRemember() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(NO_REMEMBER) && !sessionStorage.getItem(ALIVE)) {
    localStorage.removeItem(NO_REMEMBER);
    await supabase.auth.signOut();
  }
}
