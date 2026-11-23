import { beforeAll, describe, expect, it } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Explicit opt-in; always uses an isolated local database, never managed PG env.
// Start local PostgreSQL on 55444, then run FW_SECURITY_TEST=1 bunx vitest run.
const enabled = process.env["FW_SECURITY_TEST"] === "1";
const args = ["-X", "-h", "127.0.0.1", "-p", "55444", "-U", "fw_test", "-v", "ON_ERROR_STOP=1", "-Atq"];
const env = { ...process.env, PGSSLMODE: "disable", PGPASSWORD: "", PGOPTIONS: "" };
const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const qid = (n: number) => `'${uid(n)}'`;
function sql(input: string, database = "fw_security_test") {
  return spawnSync("psql", [...args, "-d", database], { input, encoding: "utf8", env });
}
function ok(input: string) {
  const r = sql(input);
  expect(r.stderr, input).toBe("");
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.trim();
}
function session(n: number | null = 10, aal = "aal2", role = "authenticated") {
  return `BEGIN; SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims', '${JSON.stringify({ ...(n === null ? {} : { sub: uid(n) }), aal })}',true);`;
}
function allowed(input: string, n = 10) { return ok(`${session(n)} ${input}; ROLLBACK;`); }
function denied(input: string, message: RegExp, n: number | null = 10, aal = "aal2", role = "authenticated") {
  const r = sql(`${session(n, aal, role)} ${input}; ROLLBACK;`);
  expect(r.status).not.toBe(0);
  expect(r.stderr).toMatch(message);
}
const punch = (start = "now()", end = "NULL", user = 10, company = 1, emp = 100) =>
  `INSERT INTO time_clock_entries(id,company_id,user_id,employee_id,started_at,ended_at) VALUES(${qid(400)},${qid(company)},${qid(user)},${qid(emp)},${start},${end})`;
const staffPunch = (reason = "'Correct missing punch'", user = 10, emp = 100, entry = "NULL", start = "now()-interval '2 hours'", end = "now()-interval '1 hour'") =>
  `SELECT (staff_save_punch(${entry},${qid(user)},${qid(emp)},'work',${start},${end},${reason})).id`;
const line = (job = 300, price = 50, quantity = 2, addedBy = 10) =>
  `INSERT INTO work_order_line_items(id,work_order_id,company_id,added_by,qty,unit_price,price_book_item_id) VALUES(${qid(700)},${qid(job)},${qid(1)},${qid(addedBy)},${quantity},${price},${qid(600)})`;
const payment = (job = 300) => `INSERT INTO payments(id,work_order_id,company_id,amount) VALUES(${qid(701)},${qid(job)},${qid(1)},100)`;
const dbDescribe = enabled ? describe : describe.skip;

dbDescribe("final security gaps — real PostgreSQL policies and triggers", () => {
  beforeAll(() => {
    const reset = sql("DROP DATABASE IF EXISTS fw_security_test WITH (FORCE); CREATE DATABASE fw_security_test;", "postgres");
    expect(reset.status, reset.stderr).toBe(0);
    for (const file of ["schema", "functions", "policies", "data"]) {
      ok("SET check_function_bodies=off;\n" + readFileSync(join("src/lib", `securityGaps.fixture-${file}.sql`), "utf8"));
    }
    const migrations = readdirSync("drizzle/migrations").filter((f) => /_(close_punch_console_financial_gaps|drop_global_username_index)\.sql$/.test(f)).sort();
    if (migrations.length === 2) {
      for (const file of migrations) ok(readFileSync(join("drizzle/migrations", file), "utf8"));
    } else {
      // Preflight the exact pending SQL before it is applied by the migration tool.
      const pending = process.env["FW_SECURITY_PENDING_SQL"];
      const index = process.env["FW_SECURITY_PENDING_INDEX"];
      if (!pending || !index) throw new Error("The two security migrations are required");
      ok(readFileSync(pending, "utf8")); ok(readFileSync(index, "utf8"));
    }
  });

  it.each(["now()-interval '5 minutes'", "now()+interval '5 minutes'"])("permits a tech punch at the inclusive boundary %s", (start) => {
    expect(allowed(`${punch(start)}; SELECT count(*) FROM time_clock_entries`)).toMatch(/\n1$/);
  });
  it.each(["now()-interval '5 minutes 1 second'", "now()+interval '5 minutes 1 second'"])("rejects an out-of-window tech start %s", (start) => {
    denied(punch(start), /within five minutes/);
  });
  it("rejects an initially finished tech punch", () => denied(punch("now()-interval '1 minute'", "now()"), /must not already be finished/));
  it("rejects another user's punch even within the same company", () => denied(punch("now()", "NULL", 11, 1, 101), /only record your own/));
  it("rejects a mismatched employee", () => denied(punch("now()", "NULL", 10, 1, 101), /employee must match/));
  it("rejects cross-company punches", () => denied(punch("now()", "NULL", 20, 2, 200), /current company/));
  it("permits clock-out exactly at the one-minute grace", () => {
    expect(allowed(`${punch("now()-interval '2 minutes'")}; UPDATE time_clock_entries SET ended_at=now()+interval '1 minute' WHERE id=${qid(400)}; SELECT ended_at=now()+interval '1 minute' FROM time_clock_entries`)).toMatch(/\nt$/);
  });
  it.each(["now()+interval '1 minute 1 second'", "now()-interval '2 minutes'", "now()-interval '3 minutes'"])("rejects an invalid end %s", (end) => {
    denied(`${punch("now()-interval '2 minutes'")}; UPDATE time_clock_entries SET ended_at=${end} WHERE id=${qid(400)}`, /Clock-out must be after/);
  });
  it.each(["started_at=now()-interval '3 minutes'", "kind='break'", `user_id=${qid(11)}`, `employee_id=${qid(101)}`, `company_id=${qid(2)}`])("retains immutable punch protection for %s", (change) => {
    denied(`${punch("now()-interval '2 minutes'")}; UPDATE time_clock_entries SET ended_at=now(),${change} WHERE id=${qid(400)}`, /Punches cannot|employee must match|current company/);
  });
  it("cannot reopen a finished punch", () => denied(`${punch("now()-interval '2 minutes'")}; UPDATE time_clock_entries SET ended_at=now() WHERE id=${qid(400)}; UPDATE time_clock_entries SET ended_at=NULL WHERE id=${qid(400)}`, /Punches cannot/));
  it("logs a technician INSERT with the correct actor and company", () => {
    const r = ok(`${session()} ${punch()}; RESET ROLE; SELECT actor=${qid(10)} AND company_id=${qid(1)} AND action='insert' AND details->'new'->>'user_id'='${uid(10)}' FROM audit_log WHERE entity='time_clock_entries'; ROLLBACK;`);
    expect(r).toMatch(/\nt$/);
  });
  it.each([12, 13, 14, 15])("allows staff %s to create historical punches with a reason", (staff) => {
    expect(allowed(staffPunch(), staff)).toContain("-");
  });
  it.each(["NULL", "''", "'   '"])("rejects a blank staff reason %s", (reason) => denied(staffPunch(reason), /reason is required/, 12));
  it("blocks direct staff insertion without an RPC reason", () => denied(punch(), /reason is required/, 12));
  it("does not let technicians invoke the staff RPC", () => denied(staffPunch(), /Staff access/));
  it("blocks staff targeting another company's user", () => denied(staffPunch("'Correction'", 20, 200), /user must belong/, 12));
  it("allows staff correction and records a fresh reason without leaking it to the next write", () => {
    const r = ok(`${session(12)} ${staffPunch()};
      SELECT (staff_save_punch((SELECT id FROM time_clock_entries LIMIT 1),${qid(10)},${qid(100)},'work',now()-interval '3 hours',now()-interval '1 hour','Fixed start')).id;
      RESET ROLE; SELECT count(*) FROM audit_log WHERE entity='time_clock_entries' AND actor=${qid(12)} AND company_id=${qid(1)} AND details->>'reason' IN ('Correct missing punch','Fixed start'); ROLLBACK;`);
    expect(r).toMatch(/\n2$/);
    denied(`${staffPunch()}; ${punch()}`, /reason is required/, 12);
  });
  it("rejects staff invalid clock-out times", () => denied(staffPunch("'Correction'", 10, 100, "NULL", "now()", "now()+interval '2 minutes'"), /Clock-out must be after/, 12));
  it("keeps MFA restrictive RLS on punch writes", () => {
    const r = sql(`BEGIN; INSERT INTO auth.mfa_factors VALUES(${qid(10)},'verified'); SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','{"sub":"${uid(10)}","aal":"aal1"}',true); ${punch()}; ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/row-level security/);
  });

  const reads = ["platform_companies()", `platform_company_users(${qid(1)})`, "platform_activity(50)", `platform_activity_page(${qid(1)},NULL,NULL,NULL,NULL,0)`, "platform_overview()", "platform_activity_filters()"];
  it.each(reads)("requires AAL2 on %s", (fn) => denied(`SELECT * FROM ${fn}`, /Two-step verification is required/, 99, "aal1"));
  it.each(reads)("requires platform-admin access on %s", (fn) => denied(`SELECT * FROM ${fn}`, /forbidden/, 12));
  it.each(reads)("denies anonymous access to %s", (fn) => denied(`SELECT * FROM ${fn}`, /permission denied/, null, "aal1", "anon"));
  it.each(reads)("permits an AAL2 platform admin to read %s", (fn) => expect(allowed(`SELECT * FROM ${fn}`, 99).length).toBeGreaterThan(0));
  it("company users read does not mix tenant memberships", () => {
    expect(allowed(`SELECT count(*) FROM platform_company_users(${qid(2)})`, 99)).toMatch(/\n1$/);
  });

  it("rejects lowering unit price even when quantity rises", () => denied(`${line()}; UPDATE work_order_line_items SET qty=3,unit_price=49 WHERE id=${qid(700)}`, /lower a unit price/));
  it.each([50, 51])("allows an eligible tech's price %s", (price) => {
    expect(allowed(`${line()}; UPDATE work_order_line_items SET unit_price=${price} WHERE id=${qid(700)}; SELECT unit_price FROM work_order_line_items`)).toMatch(new RegExp(`\\n${price}$`));
  });
  it("retains no quantity reduction", () => denied(`${line()}; UPDATE work_order_line_items SET qty=1 WHERE id=${qid(700)}`, /lower a quantity/));
  it("retains creator-only line edits", () => denied(`${line(300, 50, 2, 11)}; UPDATE work_order_line_items SET unit_price=60 WHERE id=${qid(700)}`, /entries you added/));
  it("retains payment amount protection", () => denied(`${payment()}; UPDATE payments SET amount=99 WHERE id=${qid(701)}`, /lower a payment amount/));
  it("retains no hours reduction", () => denied(`INSERT INTO time_entries(id,company_id,work_order_id,user_id,clock_in,clock_out) VALUES(${qid(702)},${qid(1)},${qid(300)},${qid(10)},now()-interval '2 hours',now()); UPDATE time_entries SET clock_in=now()-interval '1 hour' WHERE id=${qid(702)}`, /shorten recorded time/));
  it("retains creator-only time edits", () => denied(`INSERT INTO time_entries(id,company_id,work_order_id,user_id,clock_in) VALUES(${qid(702)},${qid(1)},${qid(300)},${qid(11)},now()-interval '1 hour'); UPDATE time_entries SET clock_out=now() WHERE id=${qid(702)}`, /entries you added/));
  it("retains creator-only payment edits", () => denied(`INSERT INTO payments(id,company_id,work_order_id,applied_by,amount) VALUES(${qid(701)},${qid(1)},${qid(300)},${qid(11)},100); UPDATE payments SET amount=101 WHERE id=${qid(701)}`, /entries you added/));
  it.each([line(301), payment(301)])("rejects technician addition to an invoiced job: %s", (insert) => denied(insert, /job is invoiced/));
  it("retains invoiced UPDATE protection", () => denied(`${line()}; UPDATE work_orders SET status='invoiced' WHERE id=${qid(300)}; UPDATE work_order_line_items SET unit_price=51 WHERE id=${qid(700)}`, /job is invoiced/));
  it("allows authorized financial staff additions on invoiced jobs", () => {
    expect(allowed(`${line(301)}; ${payment(301)}; SELECT count(*) FROM payments`, 12)).toMatch(/\n1$/);
  });
  it("rejects a work order from another company even with local company_id", () => denied(line(302), /Job not found/));
  it("rejected financial inserts leave inventory, audits and rows unchanged", () => {
    const r = ok(`${session()} SAVEPOINT rejected;
      DO $$ BEGIN ${line(301)}; RAISE EXCEPTION 'Expected rejection'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
      RESET ROLE; SELECT (SELECT count(*) FROM work_order_line_items)=0 AND (SELECT count(*) FROM audit_log)=0 AND (SELECT on_hand FROM price_book_items WHERE id=${qid(600)})=10 AND (SELECT qty FROM inventory_stock LIMIT 1)=10; ROLLBACK;`);
    expect(r).toMatch(/\nt$/);
  });
  it("retains technician financial DELETE denial", () => {
    expect(allowed(`${line()}; ${payment()}; DELETE FROM work_order_line_items WHERE id=${qid(700)}; DELETE FROM payments WHERE id=${qid(701)}; SELECT count(*) FROM payments`)).toMatch(/\n1$/);
  });
  it("cross-tenant financial reads remain empty", () => {
    const r = ok(`BEGIN; ${line().replace(qid(1),qid(2)).replace(qid(300),qid(302))}; ${session().replace("BEGIN;", "")}; SELECT count(*) FROM work_order_line_items; ROLLBACK;`);
    expect(r).toMatch(/\n0$/);
  });
  it("allows matching usernames across companies", () => {
    expect(ok(`BEGIN; UPDATE profiles SET username='sam' WHERE id IN (${qid(10)},${qid(20)}); SELECT count(*) FROM profiles WHERE username='sam'; ROLLBACK;`)).toBe("2");
  });
  it("rejects matching usernames in the same company, case-insensitively", () => {
    const r = sql(`BEGIN; UPDATE profiles SET username='sam' WHERE id=${qid(10)}; UPDATE profiles SET username='SAM' WHERE id=${qid(11)}; ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/profiles_company_username_key/);
  });
  it("index removal fails closed if the company uniqueness index is absent", () => {
    const files = readdirSync("drizzle/migrations");
    const file = files.find((f) => f.endsWith("_drop_global_username_index.sql"));
    const pending = process.env["FW_SECURITY_PENDING_INDEX"];
    if (!file && !pending) throw new Error("Index migration is required");
    const input = readFileSync(file ? join("drizzle/migrations",file) : pending ?? "", "utf8");
    const r = sql(`BEGIN; DROP INDEX profiles_company_username_key; ${input}; ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/per-company username uniqueness/);
  });
  it("serializes financial insertion against concurrent invoicing", async () => {
    const child = spawn("psql", [...args, "-d", "fw_security_test"], { env, stdio: ["pipe", "pipe", "pipe"] });
    let output = ""; let error = "";
    child.stdout.on("data", (d: Buffer) => { output += d.toString(); });
    child.stderr.on("data", (d: Buffer) => { error += d.toString(); });
    child.stdin.write(`BEGIN; UPDATE work_orders SET status='invoiced' WHERE id=${qid(300)}; SELECT 'locked';\n`);
    for (let i = 0; i < 100 && !output.includes("locked"); i++) await new Promise((r) => setTimeout(r,20));
    expect(output).toContain("locked");
    const second = spawn("psql", [...args, "-d", "fw_security_test"], { env, stdio: ["pipe", "pipe", "pipe"] });
    let secondError = "";
    second.stderr.on("data", (d: Buffer) => { secondError += d.toString(); });
    const finished = new Promise<number | null>((r) => second.on("close",r));
    second.stdin.end(`${session()} SET LOCAL lock_timeout='3s'; ${line()}; ROLLBACK;`);
    await new Promise((r) => setTimeout(r,100));
    child.stdin.end("COMMIT;\n");
    expect(await finished).not.toBe(0);
    expect(secondError).toMatch(/job is invoiced/);
    expect(error).toBe("");
    ok(`UPDATE work_orders SET status='scheduled' WHERE id=${qid(300)}`);
  });

  it("platform admin with an active session can read that company's settings only", () => {
    const claims = (n: number) => JSON.stringify({ sub: uid(n), aal: "aal2" });
    const r = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${qid(99)},${qid(1)},now()+interval '60 minutes');
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${claims(99)}',true);
      SELECT count(*) FROM app_settings; SELECT time_zone FROM app_settings; SELECT count(*) FROM app_settings WHERE company_id=${qid(2)};
      SELECT count(*) FROM status_codes; SELECT name FROM status_codes; SELECT count(*) FROM status_codes WHERE company_id=${qid(2)};
      ROLLBACK;`);
    expect(r).toMatch(/\n1\nAmerica\/New_York\n0\n1\nTEST Open A\n0$/);
    const other = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${qid(99)},${qid(2)},now()+interval '60 minutes');
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${claims(99)}',true);
      SELECT time_zone FROM app_settings; SELECT name FROM status_codes; SELECT count(*) FROM app_settings WHERE company_id=${qid(1)};
      ROLLBACK;`);
    expect(other).toMatch(/\nAmerica\/Chicago\nTEST Open B\n0$/);
  });
  it("expired or ended act-as session cannot read settings", () => {
    const claims = JSON.stringify({ sub: uid(99), aal: "aal2" });
    const expired = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${qid(99)},${qid(1)},now()-interval '1 minute');
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${claims}',true);
      SELECT count(*) FROM app_settings; SELECT count(*) FROM status_codes; ROLLBACK;`);
    expect(expired).toMatch(/\n0\n0$/);
    const ended = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at,ended_at) VALUES(${qid(99)},${qid(1)},now()+interval '60 minutes',now());
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${claims}',true);
      SELECT count(*) FROM app_settings; SELECT count(*) FROM status_codes; ROLLBACK;`);
    expect(ended).toMatch(/\n0\n0$/);
  });
  it("a non-admin cannot act-as through a forged platform session", () => {
    const office = JSON.stringify({ sub: uid(13), aal: "aal2" });
    const member = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${qid(13)},${qid(2)},now()+interval '60 minutes');
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${office}',true);
      SELECT public.acting_company(${qid(13)}) IS NULL; SELECT time_zone FROM app_settings;
      SELECT count(*) FROM app_settings WHERE company_id=${qid(2)}; SELECT count(*) FROM status_codes WHERE company_id=${qid(2)};
      ROLLBACK;`);
    expect(member).toMatch(/\nt\nAmerica\/New_York\n0\n0$/);
    const stranger = JSON.stringify({ sub: uid(98), aal: "aal2" });
    const none = ok(`BEGIN; RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${qid(98)},${qid(1)},now()+interval '60 minutes');
      SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims','${stranger}',true);
      SELECT public.acting_company(${qid(98)}) IS NULL; SELECT count(*) FROM app_settings; SELECT count(*) FROM status_codes;
      ROLLBACK;`);
    expect(none).toMatch(/\nt\n0\n0$/);
  });
});
