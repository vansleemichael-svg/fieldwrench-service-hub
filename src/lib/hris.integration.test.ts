import { beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Opt-in: FW_SECURITY_TEST=1 against the fixed local fw_security_test database only. Applies the real 0054/0055 files.
const enabled = process.env["FW_SECURITY_TEST"] === "1";
const args = ["-X", "-h", "127.0.0.1", "-p", "55444", "-U", "fw_test", "-v", "ON_ERROR_STOP=1", "-Atq"];
const env = { ...process.env, PGSSLMODE: "disable", PGPASSWORD: "", PGOPTIONS: "" };
const id = (n: number) => `'00000000-0000-0000-0000-${String(n).padStart(12, "0")}'`;
function sql(input: string, db = "fw_security_test") { return spawnSync("psql", [...args, "-d", db], { input, encoding: "utf8", env }); }
function ok(input: string) { const r = sql(input); expect(r.status, r.stderr).toBe(0); return r.stdout.trim(); }
const session = (n: number, aal = "aal2", role = "authenticated") => `SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims','{"sub":${id(n).replaceAll("'", '"')},"aal":"${aal}"}',true);`;
const last = (s: string) => s.split("\n").pop();
const as = (n: number, q: string) => last(ok(`BEGIN; ${session(n)} ${q}; ROLLBACK;`));
function denied(n: number, q: string, match: RegExp, aal = "aal2", role = "authenticated") { const r = sql(`BEGIN; ${session(n, aal, role)} ${q}; ROLLBACK;`); expect(r.status).not.toBe(0); expect(r.stderr).toMatch(match); }
// Platform admin (99) entered company A for act-as.
const acting = `RESET ROLE; INSERT INTO platform_sessions(user_id,company_id,expires_at) VALUES(${id(99)},${id(1)},now()+interval '30 minutes');`;
const getPay = (w: number) => `SELECT count(*) FROM public.get_worker_compensation(${id(w)})`;
const setPay = (w: number, reason = "'TEST raise'") => `SELECT (public.set_worker_compensation(${id(w)},'hourly',35,current_date,${reason})).base_rate`;
const W = 900, HELPER = 901, DEMO = 902, WB = 990;

let backfilled = "";
(enabled ? describe : describe.skip)("Workforce (HRIS) real PostgreSQL security", () => {
  beforeAll(() => {
    const reset = sql("DROP DATABASE IF EXISTS fw_security_test WITH (FORCE); CREATE DATABASE fw_security_test;", "postgres");
    expect(reset.status, reset.stderr).toBe(0);
    for (const part of ["schema", "functions", "policies", "data"]) ok("SET check_function_bodies=off;\n" + readFileSync(join("src/lib", `securityGaps.fixture-${part}.sql`), "utf8"));
    for (const f of ["shopStops", "inventory", "approvals", "hris"]) ok(readFileSync(`src/lib/${f}.fixture-extra.sql`, "utf8"));
    const files = readdirSync("drizzle/migrations").filter((f) => /^00(4[4-9]|5[0-5])_.*\.sql$/.test(f)).sort();
    expect(files.filter((f) => /^005[45]_/.test(f))).toHaveLength(2);
    for (const name of files) ok(readFileSync(join("drizzle/migrations", name), "utf8"));
    ok(readFileSync("src/lib/hris.fixture-data.sql", "utf8"));
    // 0056 (backfill + reason rule) runs after fixture workers exist, like it did live.
    for (const name of readdirSync("drizzle/migrations").filter((f) => /^0056_.*\.sql$/.test(f))) ok("BEGIN;\n" + readFileSync(join("drizzle/migrations", name), "utf8") + "\nCOMMIT;");
    // Backfill created one worker per active non-demo employee without one; record it, then remove so the fixed fixture counts stay stable.
    backfilled = ok(`SELECT string_agg(w.full_name||':'||e.is_demo||':'||e.active, ',' ORDER BY w.full_name) FROM workers w JOIN employees e ON e.id = w.employee_id JOIN hr_audit_log a ON a.worker_id = w.id AND a.reason = 'Backfill from employees'`);
    ok(`SET session_replication_role = replica; DELETE FROM hr_audit_log WHERE reason = 'Backfill from employees'; DELETE FROM workers w WHERE NOT EXISTS (SELECT 1 FROM hr_audit_log a WHERE a.worker_id = w.id); SET session_replication_role = origin;`);
    for (const name of readdirSync("drizzle/migrations").filter((f) => /^005[78]_.*\.sql$/.test(f)).sort()) ok(readFileSync(join("drizzle/migrations", name), "utf8"));
  });

  // Pay access
  it("authenticated has no direct privileges on worker_compensation", () =>
    expect(ok(`SELECT has_table_privilege('authenticated','worker_compensation','SELECT,INSERT,UPDATE,DELETE')`)).toBe("f"));
  it.each([13, 14, 10])("user %s cannot read the pay table directly", (n) => denied(n, `SELECT * FROM worker_compensation`, /permission denied/));
  it.each([13, 14])("dispatcher/manager %s gets 0 pay rows from the RPC", (n) => expect(as(n, getPay(W))).toBe("0"));
  it("technician gets 0 pay rows, even their own", () => expect(as(10, getPay(W))).toBe("0"));
  it("admin reads pay and the view is audited in the same call", () =>
    expect(as(15, `${getPay(W)}; RESET ROLE; SELECT count(*) FROM hr_audit_log WHERE action='view' AND worker_id=${id(W)} AND actor_user_id=${id(15)}`)).toBe("1"));
  it("platform admin in act-as gets 0 pay rows and writes no view audit", () =>
    expect(last(ok(`BEGIN; ${acting} ${session(99)} ${getPay(W)}; RESET ROLE; SELECT count(*) FROM hr_audit_log WHERE action='view'; ROLLBACK;`))).toBe("0"));
  it("platform admin in act-as gets 0 compensation audit rows but admin sees them", () => {
    expect(last(ok(`BEGIN; ${acting} ${session(99)} SELECT count(*) FROM hr_audit_log WHERE table_name='worker_compensation'; ROLLBACK;`))).toBe("0");
    expect(Number(as(15, `SELECT count(*) FROM hr_audit_log WHERE table_name='worker_compensation'`))).toBeGreaterThan(0);
  });
  it("platform admin in act-as cannot write pay", () => {
    const r = sql(`BEGIN; ${acting} ${session(99)} ${setPay(W)}; ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/permission to change pay/);
  });
  it("office cannot write pay", () => denied(13, setPay(W), /permission to change pay/));
  it("admin appends pay with a reason and it is audited", () =>
    expect(as(15, `${setPay(W)}; RESET ROLE; SELECT count(*)||':'||max(reason) FROM worker_compensation WHERE worker_id=${id(W)}`)).toBe("2:TEST start"));
  it("pay change requires a reason", () => denied(15, setPay(W, "' '"), /reason is required/));
  it("pay audit carries the reason and new values", () =>
    expect(as(15, `${setPay(W)}; RESET ROLE; SELECT reason||':'||(changed_fields->>'base_rate') FROM hr_audit_log WHERE table_name='worker_compensation' AND action='create' AND actor_user_id=${id(15)}`)).toBe("TEST raise:35.00"));
  it("company A admin gets Worker not found for a company B worker (read and write)", () => {
    denied(15, getPay(WB), /Worker not found/);
    denied(15, setPay(WB), /Worker not found/);
  });
  it("aal1 session with a verified factor is rejected", () =>
    denied(15, `RESET ROLE; INSERT INTO auth.mfa_factors VALUES(${id(15)},'verified'); ${session(15, "aal1")} ${getPay(W)}`, /Two-step/, "aal1"));
  it("anon cannot execute get_worker_compensation", () => denied(15, getPay(W), /permission denied/, "aal2", "anon"));
  it("pay rows cannot be updated or deleted by the Owner", () => {
    denied(12, `UPDATE worker_compensation SET base_rate=1`, /permission denied/);
    denied(12, `DELETE FROM worker_compensation`, /permission denied/);
  });
  it("pay rows cannot be updated or deleted even by the database owner", () => {
    for (const q of ["UPDATE worker_compensation SET base_rate=1", "DELETE FROM worker_compensation"]) {
      const r = sql(`BEGIN; ${q}; ROLLBACK;`); expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/append-only|cannot be deleted/);
    }
  });
  it("non-demo pay cannot be deleted even with the demo-clear flag", () => {
    const r = sql(`BEGIN; SET LOCAL fieldwrench.hr_demo_clear='on'; DELETE FROM worker_compensation WHERE worker_id=${id(W)}; ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/cannot be deleted/);
  });

  // Workers visibility and writes
  it("technician sees only their own worker row", () => expect(as(10, `SELECT string_agg(full_name, ',') FROM workers`)).toBe("TEST Tech A"));
  it("technician without a worker row sees none", () => expect(as(11, `SELECT count(*) FROM workers`)).toBe("0"));
  it("office sees only company A workers", () => expect(as(13, `SELECT count(*) FROM workers`)).toBe("3"));
  it("office cannot edit workers", () => expect(as(13, `WITH u AS (UPDATE workers SET home_shop='x' RETURNING 1) SELECT count(*) FROM u`)).toBe("0"));
  it("admin cannot create a worker in another company", () => denied(15, `INSERT INTO workers(company_id,full_name) VALUES(${id(2)},'TEST X')`, /row-level security|Worker not found/));
  it("no one can delete workers", () => {
    denied(12, `DELETE FROM workers WHERE id=${id(HELPER)}`, /permission denied/);
    const r = sql(`BEGIN; DELETE FROM workers WHERE id=${id(HELPER)}; ROLLBACK;`); expect(r.stderr).toMatch(/cannot be deleted/);
  });
  it("HR audit log cannot be written or changed by admin", () => {
    denied(15, `INSERT INTO hr_audit_log(company_id,table_name,action) VALUES(${id(1)},'workers','view')`, /permission denied/);
    denied(15, `UPDATE hr_audit_log SET reason='x'`, /permission denied/);
    denied(15, `DELETE FROM hr_audit_log`, /permission denied/);
  });
  it("office (no manage_workers) reads no HR audit rows", () => expect(as(13, `SELECT count(*) FROM hr_audit_log`)).toBe("0"));

  // Audit triggers
  it("create is audited", () =>
    expect(as(15, `INSERT INTO workers(full_name) VALUES('TEST New'); RESET ROLE; SELECT action||':'||(changed_fields->>'full_name') FROM hr_audit_log WHERE actor_user_id=${id(15)} AND table_name='workers'`)).toBe("create:TEST New"));
  it("status change is audited with old and new values and reason", () =>
    expect(as(15, `SELECT set_config('fieldwrench.hr_reason','TEST leave',true); UPDATE workers SET status='on_leave' WHERE id=${id(HELPER)}; RESET ROLE; SELECT action||':'||(changed_fields#>>'{status,old}')||'>'||(changed_fields#>>'{status,new}')||':'||reason FROM hr_audit_log WHERE actor_user_id=${id(15)}`)).toBe("update:active>on_leave:TEST leave"));
  it("archive is audited as archive", () =>
    expect(as(15, `SELECT set_config('fieldwrench.hr_reason','TEST archive',true); UPDATE workers SET archived_at=now() WHERE id=${id(HELPER)}; RESET ROLE; SELECT action FROM hr_audit_log WHERE actor_user_id=${id(15)}`)).toBe("archive"));

  // Step 2 (0056): backfill, reasons and save_worker
  it("backfill adds only active non-demo employees, never demo ones", () => { expect(backfilled).not.toBe(""); expect(backfilled).not.toMatch(/:true:|:false:false/); });
  it("status change without a reason is refused", () => denied(15, `UPDATE workers SET status='on_leave' WHERE id=${id(HELPER)}`, /reason is required/));
  it("archive without a reason is refused", () => denied(15, `SELECT public.save_worker(${id(HELPER)}, '{"archived":true}'::jsonb, NULL)`, /reason is required/));
  it("save_worker records the reason on archive", () =>
    expect(as(15, `SELECT public.save_worker(${id(HELPER)}, '{"archived":true}'::jsonb, 'TEST left'); RESET ROLE; SELECT action||':'||reason FROM hr_audit_log WHERE actor_user_id=${id(15)}`)).toBe("archive:TEST left"));
  it("save_worker still obeys RLS: office without manage_workers changes nothing", () => denied(13, `SELECT public.save_worker(${id(HELPER)}, '{"full_name":"TEST X"}'::jsonb, NULL)`, /Worker not found/));
  it("save_worker refuses another company's worker", () => denied(15, `SELECT public.save_worker(${id(WB)}, '{"full_name":"TEST X"}'::jsonb, NULL)`, /Worker not found/));
  it("save_worker refuses an unverified 2-step session", () => denied(15, `RESET ROLE; INSERT INTO auth.mfa_factors VALUES(${id(15)},'verified'); ${session(15, "aal1")} SELECT public.save_worker(${id(HELPER)}, '{"full_name":"TEST X"}'::jsonb, NULL)`, /Two-step/, "aal1"));

  // Integrity
  it("inactive requires a termination date", () => denied(15, `SELECT set_config('fieldwrench.hr_reason','TEST end',true); UPDATE workers SET status='inactive' WHERE id=${id(HELPER)}`, /workers_inactive_needs_termination/));
  it("supervisor cycles are rejected", () => denied(15, `UPDATE workers SET supervisor_id=${id(HELPER)} WHERE id=${id(W)}`, /loop back/));
  it("worker cannot supervise themself", () => denied(15, `UPDATE workers SET supervisor_id=${id(W)} WHERE id=${id(W)}`, /not_own_supervisor|loop back/));
  it("supervisor from another company is rejected", () => denied(15, `UPDATE workers SET supervisor_id=${id(WB)} WHERE id=${id(HELPER)}`, /same company/));
  it("user from another company cannot be linked", () => denied(15, `UPDATE workers SET user_id=${id(20)} WHERE id=${id(HELPER)}`, /same company/));
  it("employee from another company cannot be linked", () => denied(15, `UPDATE workers SET employee_id=${id(200)} WHERE id=${id(HELPER)}`, /same company/));
  it("an employee can be linked to only one worker", () => denied(15, `UPDATE workers SET employee_id=${id(100)} WHERE id=${id(HELPER)}`, /workers_company_employee_key/));

  // One-way sync
  it("sync updates only the linked employee in the same company", () => {
    const r = as(15, `UPDATE workers SET full_name='TEST Renamed', phone='555-0199' WHERE id=${id(W)}; RESET ROLE; SELECT string_agg(id::text||'='||full_name||'/'||coalesce(phone,'-'), ',' ORDER BY id) FROM employees`);
    expect(r).toBe([
      `${id(100).replaceAll("'", "")}=TEST Renamed/555-0199`,
      `${id(101).replaceAll("'", "")}=TEST Emp 101/-`,
      `${id(102).replaceAll("'", "")}=TEST Demo Worker/-`,
      `${id(200).replaceAll("'", "")}=TEST Tech B/-`,
    ].join(","));
  });

  // Demo cleanup
  it("clear_demo_data removes demo workers and pay but never non-demo ones", () => {
    const r = as(12, `SELECT public.clear_demo_data(); RESET ROLE; SELECT (SELECT string_agg(full_name, ',' ORDER BY full_name) FROM workers WHERE company_id=${id(1)})||'|'||(SELECT string_agg(worker_id::text, ',' ORDER BY worker_id) FROM worker_compensation)`);
    expect(r).toBe(`TEST Helper A,TEST Tech A|${id(W).replaceAll("'", "")},${id(WB).replaceAll("'", "")}`);
  });

  // Seed
  it("seed refuses when the company already has workers", () => denied(15, `SELECT public.seed_sample_workers()`, /empty workforce/));
  it("seed adds 12 demo workers with pay to an empty company, once", () => {
    expect(as(30, `SELECT public.seed_sample_workers(); RESET ROLE; SELECT count(*) FILTER (WHERE is_demo)||':'||(SELECT count(*) FROM worker_compensation WHERE company_id=${id(3)}) FROM workers WHERE company_id=${id(3)}`)).toBe("12:12");
    denied(30, `SELECT public.seed_sample_workers(); SELECT public.seed_sample_workers()`, /empty workforce/);
  });
  it("technician cannot seed", () => denied(10, `SELECT public.seed_sample_workers()`, /forbidden/));

  // Step 2 fixes (0057/0058): service-only worker creation and group-change promotion record the admin.
  const svc = `SET LOCAL ROLE service_role; SELECT set_config('request.jwt.claims','',true);`;
  it("account-created worker records the creating admin as HR log actor", () =>
    expect(last(ok(`BEGIN; ${svc} SELECT public.service_ensure_worker(${id(1)},${id(11)},'TEST New Tech','','w2_technician',${id(15)}); RESET ROLE;
      SELECT a.actor_user_id||':'||a.reason||':'||coalesce(w.email,'null') FROM workers w JOIN hr_audit_log a ON a.worker_id=w.id AND a.action='create' WHERE w.user_id=${id(11)}; ROLLBACK;`))).toBe(`${id(15).replaceAll("'", "")}:Account created:null`));
  it("signed-in users cannot call the service worker functions", () => {
    denied(15, `SELECT public.service_ensure_worker(${id(1)},${id(11)},'TEST X','','w2_technician',${id(15)})`, /permission denied/);
    denied(15, `SELECT public.service_promote_worker_to_tech(${id(1)},${id(11)},${id(15)})`, /permission denied/);
  });
  it("service worker creation rejects an actor from another company", () => {
    const r = sql(`BEGIN; ${svc} SELECT public.service_ensure_worker(${id(2)},${id(11)},'TEST X','','w2_technician',${id(15)}); ROLLBACK;`);
    expect(r.status).not.toBe(0); expect(r.stderr).toMatch(/Actor not in company/);
  });
  it("moving to Technician promotes dispatch_office to w2_technician with reason 'Group changed'", () =>
    expect(last(ok(`BEGIN; ${svc} SELECT public.service_ensure_worker(${id(1)},${id(11)},'TEST New','','dispatch_office',${id(15)});
      SELECT public.service_promote_worker_to_tech(${id(1)},${id(11)},${id(15)}); RESET ROLE;
      SELECT w.worker_type||':'||a.reason||':'||a.actor_user_id FROM workers w JOIN hr_audit_log a ON a.worker_id=w.id AND a.action='update' WHERE w.user_id=${id(11)}; ROLLBACK;`))).toBe(`w2_technician:Group changed:${id(15).replaceAll("'", "")}`));
  it("promotion leaves other worker types unchanged", () =>
    expect(last(ok(`BEGIN; ${svc} SELECT public.service_ensure_worker(${id(1)},${id(11)},'TEST New','','apprentice_helper',${id(15)});
      SELECT public.service_promote_worker_to_tech(${id(1)},${id(11)},${id(15)}); RESET ROLE;
      SELECT worker_type FROM workers WHERE user_id=${id(11)}; ROLLBACK;`))).toBe("apprentice_helper"));
});
