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