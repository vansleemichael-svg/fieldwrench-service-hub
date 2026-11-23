import { beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Opt-in: FW_SECURITY_TEST=1 against the fixed local fw_security_test database only.
const enabled = process.env["FW_SECURITY_TEST"] === "1";
const args = ["-X", "-h", "127.0.0.1", "-p", "55444", "-U", "fw_test", "-v", "ON_ERROR_STOP=1", "-Atq"];
const env = { ...process.env, PGSSLMODE: "disable", PGPASSWORD: "", PGOPTIONS: "" };
const id = (n: number) => `'00000000-0000-0000-0000-${String(n).padStart(12, "0")}'`;
function sql(input: string, db = "fw_security_test") { return spawnSync("psql", [...args, "-d", db], { input, encoding: "utf8", env }); }
function ok(input: string) { const r = sql(input); expect(r.status, r.stderr).toBe(0); return r.stdout.trim(); }
const session = (n: number, aal = "aal2", role = "authenticated") => `SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims','{"sub":${id(n).replaceAll("'", '"')},"aal":"${aal}"}',true);`;
const as = (n: number, q: string) => ok(`BEGIN; ${session(n)} ${q}; ROLLBACK;`);
function denied(n: number, q: string, match: RegExp, aal = "aal2", role = "authenticated") { const r = sql(`BEGIN; ${session(n, aal, role)} ${q}; ROLLBACK;`); expect(r.status).not.toBe(0); expect(r.stderr).toMatch(match); }
const last = (s: string) => s.split("\n").pop();
// Tech A (10) asks; returns the new request id in a psql variable-free way via a CTE.
const ask = (n: number, kind: string, wo = 300, inv = "NULL") => `SELECT (public.request_money_approval(${id(wo)},'${kind}',25,'TEST goodwill',${inv})).id`;
const askThen = (asker: number, kind: string, decider: number, approve: boolean, note = "'TEST ok'") =>
  `${session(asker)} CREATE TEMP TABLE r ON COMMIT DROP AS ${ask(asker, kind)}; GRANT SELECT ON r TO PUBLIC; ${session(decider)} SELECT (public.decide_money_approval((SELECT id FROM r), ${approve}, ${note})).status`;

(enabled ? describe : describe.skip)("Discount & refund approvals real PostgreSQL security", () => {
  beforeAll(() => {
    const reset = sql("DROP DATABASE IF EXISTS fw_security_test WITH (FORCE); CREATE DATABASE fw_security_test;", "postgres");
    expect(reset.status, reset.stderr).toBe(0);
    for (const part of ["schema", "functions", "policies", "data"]) ok("SET check_function_bodies=off;\n" + readFileSync(join("src/lib", `securityGaps.fixture-${part}.sql`), "utf8"));
    for (const f of ["shopStops", "inventory", "approvals"]) ok(readFileSync(`src/lib/${f}.fixture-extra.sql`, "utf8"));
    for (const name of readdirSync("drizzle/migrations").filter((f) => /^00(4[4-9]|5[0-3])_.*\.sql$/.test(f)).sort()) ok(readFileSync(join("drizzle/migrations", name), "utf8"));
  });

  it("assigned technician can request a discount", () => expect(as(10, `${ask(10, "discount")} IS NOT NULL`)).toMatch(/t$/));
  it("unassigned technician cannot request", () => denied(11, ask(11, "discount"), /Job not found/));
  it("another company's job is denied", () => denied(20, ask(20, "refund", 300), /Job not found/));
  it("another company's invoice is rejected", () => denied(13, ask(13, "discount", 300, id(710)), /Invoice does not belong/));
  it("amount must be above zero", () => denied(13, `SELECT public.request_money_approval(${id(300)},'discount',0,'x')`, /more than zero/));
  it("a session missing 2FA is denied when enrolled", () => denied(13, `RESET ROLE; INSERT INTO auth.mfa_factors VALUES(${id(13)},'verified'); ${session(13, "aal1")} ${ask(13, "discount")}`, /Two-step/, "aal1"));
  it("anon cannot request", () => denied(10, ask(10, "discount"), /permission denied/, "aal2", "anon"));
  it("direct writes to requests are denied", () => denied(15, `INSERT INTO money_approvals(work_order_id,kind,amount,reason,requested_by) VALUES(${id(300)},'discount',1,'x',${id(15)})`, /permission denied/));

  it("supervisor approves a discount and a negative line is created", () => {
    const r = ok(`BEGIN; ${askThen(10, "discount", 14, true)}; RESET ROLE; SELECT unit_price FROM work_order_line_items WHERE id=(SELECT result_line_id FROM money_approvals); ROLLBACK;`);
    expect(r.split("\n").slice(-2)).toEqual(["approved", "-25.00"]);
  });
  it("admin approves a refund and a negative payment is created", () => {
    const r = ok(`BEGIN; ${askThen(10, "refund", 15, true)}; RESET ROLE; SELECT amount FROM payments WHERE id=(SELECT result_payment_id FROM money_approvals); ROLLBACK;`);
    expect(r.split("\n").slice(-2)).toEqual(["approved", "-25.00"]);
  });
  it("rejecting creates nothing and needs a note", () => {
    const r = ok(`BEGIN; ${askThen(10, "refund", 15, false)}; RESET ROLE; SELECT count(*) FROM payments WHERE amount<0; ROLLBACK;`);
    expect(r.split("\n").slice(-2)).toEqual(["rejected", "0"]);
    const e = sql(`BEGIN; ${askThen(10, "refund", 15, false, "' '")}; ROLLBACK;`);
    expect(e.stderr).toMatch(/note is required/);
  });
  it.each([13, 10])("user %s without the permission cannot approve", (n) => {
    const e = sql(`BEGIN; ${askThen(10, "discount", n, true)}; ROLLBACK;`);
    expect(e.stderr).toMatch(/do not have permission/);
  });
  it("no self-approval for non-owners", () => {
    const e = sql(`BEGIN; ${askThen(14, "discount", 14, true)}; ROLLBACK;`);
    expect(e.stderr).toMatch(/Someone else must approve/);
  });
  it("owner may approve their own request", () => expect(last(ok(`BEGIN; ${askThen(12, "discount", 12, true)}; ROLLBACK;`))).toBe("approved"));
  it("a request cannot be decided twice", () => {
    const e = sql(`BEGIN; ${askThen(10, "discount", 14, true)}; SELECT public.decide_money_approval((SELECT id FROM r), true, 'again'); ROLLBACK;`);
    expect(e.stderr).toMatch(/already decided/);
  });
  it("another company's approver cannot see or decide", () => {
    const e = sql(`BEGIN; ${askThen(10, "discount", 20, true)}; ROLLBACK;`);
    expect(e.stderr).toMatch(/Request not found/);
  });
  it("request and decision are audited", () => {
    const r = ok(`BEGIN; ${askThen(10, "discount", 14, true)}; RESET ROLE; SELECT string_agg(action||':'||actor::text, ',' ORDER BY action) FROM audit_log WHERE entity='money_approvals'; ROLLBACK;`);
    expect(last(r)).toBe(`insert:${id(10).replaceAll("'", "")},update:${id(14).replaceAll("'", "")}`);
  });
  it("view_billing can never be granted to a preset or a person", () => {
    denied(12, `RESET ROLE; INSERT INTO role_permissions VALUES(${id(1)},'admin','view_billing',true)`, /reserved for the Owner/);
    denied(12, `RESET ROLE; INSERT INTO user_permission_overrides VALUES(${id(15)},${id(1)},'view_billing',true)`, /reserved for the Owner/);
  });
  it("password change is logged without the password", () => {
    const r = as(10, `SELECT public.log_own_password_change(); RESET ROLE; SELECT details::text FROM audit_log WHERE action='password_change'`);
    expect(last(r)).toBe('{"self": true}');
  });
});
