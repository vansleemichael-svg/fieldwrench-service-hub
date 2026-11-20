import type { Group } from "./permissions";

/** One destination for both login forms; unknown groups never enter a protected app. */
export function loginDestination(group: Group | null): "/dispatch" | "/tech" | "/pending" {
  if (group === "technician") return "/tech";
  if (group === "owner" || group === "admin" || group === "office" || group === "supervisor") return "/dispatch";
  return "/pending";
}