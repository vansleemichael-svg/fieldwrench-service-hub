import { describe, expect, it } from "vitest";
import { loginDestination } from "./loginDestination";

describe("post-login destination", () => {
  it("sends technicians straight to today's schedule", () => {
    expect(loginDestination("technician")).toBe("/tech");
  });
  it.each(["owner", "admin", "office", "supervisor"] as const)("sends %s straight to office dispatch", (group) => {
    expect(loginDestination(group)).toBe("/dispatch");
  });
  it("keeps unassigned accounts out of both apps", () => {
    expect(loginDestination(null)).toBe("/pending");
  });
});
describe("loginDestination for the webmaster", () => {
  it("sends a platform administrator outside any workspace to the master console", () => {
    expect(loginDestination(null, true)).toBe("/platform");
  });
  it("sends a platform administrator acting inside a workspace to dispatch", () => {
    expect(loginDestination("owner", true)).toBe("/dispatch");
  });
});
