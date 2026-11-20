import type { Group } from "./permissions";

/** One destination for both login forms; unknown groups never enter a protected app.
 *  A platform administrator outside any workspace lands on the master console. */
export function loginDestination(group: Group | null, platformAdmin = false): "/dispatch" | "/tech" | "/pending" | "/platform" {
  if (group === "technician") return "/tech";
  if (group === "owner" || group === "admin" || group === "office" || group === "supervisor") return "/dispatch";
  if (platformAdmin) return "/platform";
  return "/pending";
}
