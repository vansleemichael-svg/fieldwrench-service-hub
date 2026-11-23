import { beforeAll, describe, expect, it } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const enabled = process.env["FW_SECURITY_TEST"] === "1";
const args = ["-X", "-h", "127.0.0.1", "-p", "55444", "-U", "fw_test", "-v", "ON_ERROR_STOP=1", "-Atq"];
const env = { ...process.env, PGSSLMODE: "disable", PGPASSWORD: "", PGOPTIONS: "" };
const id = (n: number) => `'00000000-0000-0000-0000-${String(n).padStart(12, "0")}'`;
function sql(input: string, db = "fw_security_test") { return spawnSync("psql", [...args, "-d", db], { input, encoding: "utf8", env }); }
function ok(input: string) { const r = sql(input); expect(r.status, r.stderr).toBe(0); return r.stdout.trim(); }
function session(n = 12, aal = "aal2", role = "authenticated") { return `SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims','{"sub":${id(n).replaceAll("'", '"')},"aal":"${aal}"}',true);`; }
const save = (emp = 100, ride = "NULL", duration = 30, start = "'2026-11-21 08:00:00-05'") => `SELECT (public.upsert_shop_stop(${id(emp)},'2026-11-21',${start},${duration},'TEST Shop prep',NULL,'[]',${ride})).id`;
function allowed(query: string, n = 12) { return ok(`BEGIN; ${session(n)} ${query}; ROLLBACK;`); }
function denied(query: string, match: RegExp, n = 10, aal = "aal2", role = "authenticated") { const r = sql(`BEGIN; ${session(n, aal, role)} ${query}; ROLLBACK;`); expect(r.status).not.toBe(0); expect(r.stderr).toMatch(match); }

(enabled ? describe : describe.skip)("Shop Stop real PostgreSQL security", () => {
  beforeAll(() => {
    const reset = sql("DROP DATABASE IF EXISTS fw_security_test WITH (FORCE); CREATE DATABASE fw_security_test;", "postgres");
    expect(reset.status, reset.stderr).toBe(0);
    for (const part of ["schema", "functions", "policies", "data"]) ok("SET check_function_bodies=off;\n" + readFileSync(join("src/lib", `securityGaps.fixture-${part}.sql`), "utf8"));
    ok(readFileSync("src/lib/shopStops.fixture-extra.sql", "utf8"));
    for (const name of readdirSync("drizzle/migrations").filter((f) => /^004[4-8]_.*\.sql$/.test(f)).sort()) ok(readFileSync(join("drizzle/migrations", name), "utf8"));
  });
  it.each([12, 13, 14, 15])("allows management by staff %s", (n) => expect(allowed(save(), n)).toContain("-"));
  it("denies technician management", () => denied(save(), /management is not permitted/));
  it("denies technician even with manipulated allowed override", () => denied(`RESET ROLE; INSERT INTO user_permission_overrides VALUES(${id(10)},${id(1)},'manage_shop_stops',true); ${session(10)} ${save()}`, /management is not permitted/));
  it("respects a denied office override", () => denied(`RESET ROLE; INSERT INTO user_permission_overrides VALUES(${id(13)},${id(1)},'manage_shop_stops',false); ${session(13)} ${save()}`, /management is not permitted/, 13));
  it.each([save(200), save(100, id(200))])("rejects cross-company employee reference", (q) => denied(q, /belong|Ride-along/, 12));
  it("rejects the same person as ride-along", () => denied(save(100, id(100)), /Ride-along/, 12));
  it("permits a same-company ride-along", () => expect(allowed(save(100, id(101)))).toContain("-"));
  it("rejects inactive technician", () => denied(`RESET ROLE; UPDATE employees SET active=false WHERE id=${id(100)}; ${session()} ${save()}`, /Active technician/, 12));
  it("rejects invalid duration", () => denied(save(100, "NULL", 0), /check constraint/, 12));
  it("rejects mismatched company-local date", () => denied(save(100, "NULL", 30, "'2026-11-22 08:00-05'"), /company-local date/, 12));
  it("rejects unknown-company session", () => denied(save(), /Company and verified session/, 98));
  it("denies anonymous RPCs", () => denied(save(), /permission denied/, 10, "aal1", "anon"));
  it("denies enrolled aal1 RPC", () => denied(`RESET ROLE; INSERT INTO auth.mfa_factors VALUES(${id(12)},'verified'); ${session(12, "aal1")} ${save()}`, /verified session/, 12, "aal1"));
  it("owns reads and acknowledgement, not other stops", () => {
    const r = ok(`BEGIN; ${session()} ${save()}; ${save(101)}; ${session(10)} SELECT count(*) FROM shop_stops; SELECT (acknowledge_shop_stop((SELECT id FROM shop_stops))).acknowledged_by=${id(10)}; ROLLBACK;`);
    expect(r).toMatch(/\n1\nt$/);
  });
  it("rejects acknowledgement for another technician", () => denied(`${session(12)} ${save(101)}; RESET ROLE; SELECT set_config('fw.stop',(SELECT id::text FROM shop_stops),true); ${session(10)} SELECT acknowledge_shop_stop(current_setting('fw.stop')::uuid)`, /Own Shop Stop not found/));
  it("cross-company reads are empty", () => expect(allowed(`${save()}; ${session(20)} SELECT count(*) FROM shop_stops`)).toMatch(/\n0$/));
  it("cross-company stop acknowledgement is denied", () => denied(`${session(12)} ${save()}; RESET ROLE; SELECT set_config('fw.stop',(SELECT id::text FROM shop_stops),true); ${session(20)} SELECT acknowledge_shop_stop(current_setting('fw.stop')::uuid)`, /Own Shop Stop not found/, 20));
  it("cross-company clear is denied", () => denied(`SELECT delete_shop_stop(${id(200)},'2026-11-21')`, /Technician must belong/, 12));
  it("profile company alone cannot authorize a nonmember actor", () => denied(`RESET ROLE; DELETE FROM user_roles WHERE user_id=${id(13)}; INSERT INTO user_permission_overrides VALUES(${id(13)},${id(1)},'manage_shop_stops',true); ${session(13)} ${save()}`, /Actor must belong/, 13));
  it("denies direct INSERT UPDATE DELETE TRUNCATE and keeps SELECT only", () => {
    denied(`INSERT INTO shop_stops(company_id,employee_id,stop_date,scheduled_start,duration_min,type,created_by) VALUES(${id(1)},${id(100)},'2026-11-21','2026-11-21 08:00-05',30,'TEST',${id(10)})`, /permission denied/);
    denied("UPDATE shop_stops SET notes='wipe'", /permission denied/);
    denied("DELETE FROM shop_stops", /permission denied/);
    denied("TRUNCATE shop_stops", /permission denied/);
    denied("TRUNCATE shop_stops", /permission denied/, 10, "aal1", "anon");
    const priv = ok("SELECT has_table_privilege('authenticated','public.shop_stops','SELECT')||','||has_table_privilege('authenticated','public.shop_stops','INSERT')||','||has_table_privilege('authenticated','public.shop_stops','UPDATE')||','||has_table_privilege('authenticated','public.shop_stops','DELETE')||','||has_table_privilege('authenticated','public.shop_stops','TRUNCATE')||','||has_table_privilege('anon','public.shop_stops','SELECT')||','||has_table_privilege('anon','public.shop_stops','TRUNCATE')");
    expect(priv).toBe("true,false,false,false,false,false,false");
  });
  it("keeps MFA restrictive on reads", () => expect(allowed(`${save()}; RESET ROLE; INSERT INTO auth.mfa_factors VALUES(${id(10)},'verified'); ${session(10, "aal1")} SELECT count(*) FROM shop_stops`)).toMatch(/\n0$/));
  it("acknowledgement and unchanged save are idempotent; material edit resets", () => {
    const r = allowed(`${save()}; ${session(10)} SELECT acknowledge_shop_stop((SELECT id FROM shop_stops)); SELECT acknowledge_shop_stop((SELECT id FROM shop_stops)); ${session(12)} ${save()}; RESET ROLE; SELECT count(*) FROM audit_log WHERE entity='shop_stops'; ${session(12)} ${save(100,"NULL",45)}; SELECT acknowledged_at IS NULL AND duration_min=45 FROM shop_stops`);
    expect(r).toMatch(/\n2\n.*\nt$/s);
  });
  it("audit captures actor/company/old/new", () => expect(allowed(`${save()}; RESET ROLE; SELECT actor=${id(12)} AND company_id=${id(1)} AND details->'new'->>'type'='TEST Shop prep' FROM audit_log WHERE entity='shop_stops'`)).toMatch(/\nt$/));
  it("clear returns persisted result and tech clear is denied", () => { expect(allowed(`${save()}; SELECT delete_shop_stop(${id(100)},'2026-11-21'); SELECT count(*) FROM shop_stops`)).toMatch(/\nt\n0$/); denied(`SELECT delete_shop_stop(${id(100)},'2026-11-21')`, /management is not permitted/); });
  it("act-as creator history survives session exit", () => {
    const r = allowed(`RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${id(99)},${id(1)},now()+interval '60 minutes'); ${session(99)} ${save()}; RESET ROLE; UPDATE platform_sessions SET ended_at=now(); ${session(10)} SELECT (acknowledge_shop_stop((SELECT id FROM shop_stops))).acknowledged_by=${id(10)}`);
    expect(r).toMatch(/\nt$/);
  });
  it("expired act-as cannot manage", () => denied(`RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${id(99)},${id(1)},now()-interval '1 minute'); ${session(99)} ${save()}`, /Company and verified session/, 99));
  it("serializes a changed stop and acknowledgement without stale acknowledgement", async () => {
    ok(`BEGIN; ${session()} ${save()}; COMMIT;`);
    const worker = spawn("psql", [...args, "-d", "fw_security_test"], { env });
    let stderr = "";
    worker.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    const done = new Promise<number | null>((resolve) => worker.on("close", resolve));
    const locked = new Promise<void>((resolve) => worker.stdout.on("data", (chunk: Buffer) => { if (chunk.toString().includes("locked")) resolve(); }));
    worker.stdin.end(`BEGIN; ${session()} ${save(100,"NULL",45)}; SELECT 'locked'; SELECT pg_sleep(0.3); COMMIT;`);
    await locked;
    const result = allowed("SELECT (acknowledge_shop_stop((SELECT id FROM shop_stops))).duration_min", 10);
    expect(await done, stderr).toBe(0);
    expect(result).toMatch(/\n45$/);
    ok(`DELETE FROM shop_stops WHERE company_id=${id(1)} AND employee_id=${id(100)} AND stop_date='2026-11-21';`);
  });
});