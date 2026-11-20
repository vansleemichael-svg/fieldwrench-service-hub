import { describe, expect, it } from "vitest";
import { describeEvent, relativeTime, timeLeft, type ActivityRow } from "./platformActivity";

const row = (p: Partial<ActivityRow>): ActivityRow => ({ created_at: "2026-11-20T12:00:00Z", company_name: "Acme HVAC", actor_name: "Mike", source: "platform", action: "x", entity: null, details: {}, n: 1, ...p });

describe("activity sentences", () => {
  it("invite reads as a sentence", () => expect(describeEvent(row({ action: "invite_owner", details: { email: "jane@acme.com" } }))).toBe("Mike invited jane@acme.com as Owner at Acme HVAC"));
  it("repeated system rows collapse into one line", () => expect(describeEvent(row({ actor_name: null, action: "INSERT", entity: "role_permissions", n: 66, company_name: null }))).toBe("66 permission rows added"));
  it("enter shows the reason", () => expect(describeEvent(row({ action: "enter_workspace", details: { reason: "Support ticket" } }))).toBe("Mike entered at Acme HVAC — “Support ticket”"));
});

describe("relative time", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  it("hours", () => expect(relativeTime("2026-11-20T10:00:00Z", now)).toBe("2h ago"));
  it("minutes", () => expect(relativeTime("2026-11-20T11:55:00Z", now)).toBe("5m ago"));
});

describe("act-as session", () => {
  const start = new Date("2026-11-20T12:00:00Z");
  const expires = new Date(start.getTime() + 60 * 60_000).toISOString();
  it("has 60 minutes at start", () => expect(timeLeft(expires, start)?.label).toBe("60:00"));
  it("is over after 60 minutes", () => expect(timeLeft(expires, new Date(start.getTime() + 60 * 60_000))).toBeNull());
});
