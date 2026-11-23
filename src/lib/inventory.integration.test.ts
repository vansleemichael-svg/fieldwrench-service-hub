import { beforeAll, describe, expect, it } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Opt-in: FW_SECURITY_TEST=1 against the fixed local fw_security_test database only.
const enabled = process.env["FW_SECURITY_TEST"] === "1";
const args = ["-X", "-h", "127.0.0.1", "-p", "55444", "-U", "fw_test", "-v", "ON_ERROR_STOP=1", "-Atq"];
const env = { ...process.env, PGSSLMODE: "disable", PGPASSWORD: "", PGOPTIONS: "" };
const id = (n: number) => `'00000000-0000-0000-0000-${String(n).padStart(12, "0")}'`;
function sql(input: string, db = "fw_security_test") { return spawnSync("psql", [...args, "-d", db], { input, encoding: "utf8", env }); }
function ok(input: string) { const r = sql(input); expect(r.status, r.stderr).toBe(0); return r.stdout.trim(); }
function session(n: number, role = "authenticated") { return `SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims','{"sub":${id(n).replaceAll("'", '"')},"aal":"aal2"}',true);`; }
const as = (n: number, q: string) => ok(`BEGIN; ${session(n)} ${q}; ROLLBACK;`);
function denied(n: number, q: string, match: RegExp, role = "authenticated") { const r = sql(`BEGIN; ${session(n, role)} ${q}; ROLLBACK;`); expect(r.status).not.toBe(0); expect(r.stderr).toMatch(match); }
const last = (s: string) => s.split("\n").pop();
// Every item: on_hand = sum(stock); every stock row: ledger sum = qty.
const INVARIANTS = `RESET ROLE; SELECT (SELECT count(*) FROM price_book_items p WHERE p.on_hand <> (SELECT coalesce(sum(qty),0) FROM inventory_stock s WHERE s.item_id=p.id)) || ',' || (SELECT count(*) FROM inventory_stock s WHERE s.qty <> (SELECT coalesce(sum(change),0) FROM inventory_movements m WHERE m.item_id=s.item_id AND m.location_id=s.location_id))`;
const qty = (item: number, loc: number) => `SELECT qty FROM inventory_stock WHERE item_id=${id(item)} AND location_id=${id(loc)}`;
const line = (item: number, extra = "", vals = "") => `INSERT INTO work_order_line_items(company_id,work_order_id,qty,unit_price,unit_cost,price_book_item_id${extra}) VALUES(${id(1)},${id(300)},2,12,999,${id(item)}${vals}) RETURNING inventory_location_id, unit_cost`;

(enabled ? describe : describe.skip)("Parts & Inventory real PostgreSQL security", () => {
  beforeAll(() => {
    const reset = sql("DROP DATABASE IF EXISTS fw_security_test WITH (FORCE); CREATE DATABASE fw_security_test;", "postgres");
    expect(reset.status, reset.stderr).toBe(0);
    for (const part of ["schema", "functions", "policies", "data"]) ok("SET check_function_bodies=off;\n" + readFileSync(join("src/lib", `securityGaps.fixture-${part}.sql`), "utf8"));
    ok(readFileSync("src/lib/shopStops.fixture-extra.sql", "utf8"));
    ok(readFileSync("src/lib/inventory.fixture-extra.sql", "utf8"));
    for (const name of readdirSync("drizzle/migrations").filter((f) => /^00(4[4-9]|5[0-2])_.*\.sql$/.test(f)).sort()) {
      ok(readFileSync(join("drizzle/migrations", name), "utf8"));
    }
  });

  it("opening balance makes the ledger match stock and on_hand match locations", () => {
    expect(ok(`SELECT count(*) FROM inventory_movements WHERE reason='opening'`)).toBe("2");
    expect(last(ok(INVARIANTS))).toBe("0,0");
  });
  it("parts preset resolves to its own group", () => expect(ok(`SELECT public.user_group(${id(16)})`)).toBe("parts"));
  it.each([15, 16, 12])("manager %s can adjust with a reason and invariants hold", (n) => {
    expect(last(as(n, `SELECT public.inventory_adjust(${id(600)},${id(501)},3,'TEST found'); ${INVARIANTS}`))).toBe("0,0");
  });
  it("adjust needs a reason", () => denied(15, `SELECT public.inventory_adjust(${id(600)},${id(501)},3,' ')`, /reason is required/));
  it.each([10, 13])("non-manager %s cannot adjust", (n) => denied(n, `SELECT public.inventory_adjust(${id(600)},${id(501)},3,'x')`, /not permitted/));
  it("technician with a manipulated override still cannot adjust", () => denied(10, `RESET ROLE; INSERT INTO user_permission_overrides VALUES(${id(10)},${id(1)},'manage_inventory',true); ${session(10)} SELECT public.inventory_adjust(${id(600)},${id(501)},3,'x')`, /not permitted/));
  it("anon cannot call stock functions", () => denied(10, `SELECT public.inventory_adjust(${id(600)},${id(501)},3,'x')`, /permission denied/, "anon"));
  it("transfer moves stock with paired ledger rows", () => {
    const r = as(15, `SELECT public.inventory_transfer(${id(600)},${id(500)},${id(501)},4,'TEST restock'); ${qty(600, 500)}; ${qty(600, 501)}; SELECT count(*) FROM inventory_movements WHERE reason IN ('transfer_in','transfer_out'); ${INVARIANTS}`);
    expect(r.split("\n").slice(-4)).toEqual(["6", "4", "2", "0,0"]);
  });
  it.each([
    [`${id(500)},${id(500)},1`, /different locations/],
    [`${id(500)},${id(501)},0`, /greater than zero/],
    [`${id(500)},${id(510)},1`, /not found in this company/],
  ])("transfer rejects %s", (a, m) => denied(15, `SELECT public.inventory_transfer(${id(600)},${a},'x')`, m));
  it("count sets the counted quantity and min", () => {
    const r = as(16, `SELECT public.inventory_count('[{"item_id":${id(601).replaceAll("'", '"')},"location_id":${id(501).replaceAll("'", '"')},"qty":7,"min_qty":2}]','TEST count'); ${qty(601, 501)}; SELECT min_qty FROM inventory_stock WHERE item_id=${id(601)}; ${INVARIANTS}`);
    expect(r.split("\n").slice(-3)).toEqual(["7", "2", "0,0"]);
  });
  it("count rejects another company's item", () => denied(15, `SELECT public.inventory_count('[{"item_id":${id(610).replaceAll("'", '"')},"location_id":${id(501).replaceAll("'", '"')},"qty":1}]','x')`, /not found in this company/));
  it("direct stock writes and on_hand writes are denied even for admins", () => {
    denied(15, `INSERT INTO inventory_stock(item_id,location_id,qty) VALUES(${id(601)},${id(500)},1)`, /permission denied/);
    denied(15, `UPDATE inventory_stock SET qty=99`, /permission denied/);
    denied(15, `UPDATE price_book_items SET on_hand=99`, /permission denied/);
    denied(15, `INSERT INTO inventory_movements(item_id,location_id,change,reason) VALUES(${id(600)},${id(500)},1,'adjustment')`, /permission denied/);
    expect(ok("SELECT has_table_privilege('anon','public.inventory_stock','SELECT')||','||has_table_privilege('anon','public.price_book_items','SELECT')||','||has_table_privilege('anon','public.inventory_movements','SELECT')||','||has_table_privilege('anon','public.inventory_locations','SELECT')")).toBe("false,false,false,false");
  });
  it("technician part comes off their truck with server-set cost", () => {
    const r = as(10, `${line(600)}; ${qty(600, 500)}; ${INVARIANTS}`);
    expect(r.split("\n").slice(-3)).toEqual([`${id(500).replaceAll("'", "")}|4`, "8", "0,0"]);
  });
  it("browser-sent cost is ignored on update", () => expect(last(as(15, `${line(600)}; UPDATE work_order_line_items SET unit_cost=1 RETURNING unit_cost`))).toBe("4"));
  it("warehouse fallback never crosses companies", () => {
    // Owner has no truck; with company A's warehouse gone, company B's warehouse must not be used.
    const r = as(12, `RESET ROLE; DELETE FROM inventory_locations WHERE id=${id(501)}; ${session(12)} ${line(601)}`);
    expect(last(r)).toBe("|7");
  });
  it("owner without truck falls back to own company's warehouse", () => expect(last(as(12, line(601)))).toBe(`${id(501).replaceAll("'", "")}|7`));
  it("foreign location id is rejected", () => denied(15, line(600, ",inventory_location_id", `,${id(510)}`), /another company/));
  it("zero or negative part quantity is rejected", () => {
    denied(15, line(600).replace(",2,12,", ",-10,12,"), /greater than zero/);
    denied(15, line(600).replace(",2,12,", ",0,12,"), /greater than zero/);
    denied(15, `${line(600)}; UPDATE work_order_line_items SET qty=-5`, /greater than zero/);
  });
  it("technician cannot take parts from another technician's truck", () => {
    denied(10, line(600, ",inventory_location_id", `,${id(502)}`), /own truck or a warehouse/);
    denied(10, `${line(600)}; UPDATE work_order_line_items SET inventory_location_id=${id(502)}`, /own truck or a warehouse/);
  });
  it("technician can still pick a warehouse", () => expect(last(as(10, line(600, ",inventory_location_id", `,${id(501)}`)))).toBe(`${id(501).replaceAll("'", "")}|4`));
  it("foreign item id is rejected", () => denied(15, line(610), /another company/));
  it("changing item, location or type reverses and reapplies", () => {
    const r = as(15, `${line(600, ",inventory_location_id", `,${id(500)}`)}; UPDATE work_order_line_items SET inventory_location_id=${id(502)}; ${qty(600, 500)}; ${qty(600, 502)}; UPDATE work_order_line_items SET price_book_item_id=${id(601)}; ${qty(600, 502)}; ${qty(601, 502)}; UPDATE work_order_line_items SET line_type='labor'; ${qty(601, 502)}; ${INVARIANTS}`);
    expect(r.split("\n").slice(-6)).toEqual(["10", "3", "5", "-2", "0", "0,0"]);
  });
  it("deleting a line returns stock", () => expect(last(as(15, `${line(600)}; DELETE FROM work_order_line_items; ${qty(600, 501)}`))).toMatch(/^0$|^$/));
  it("technician cannot read cost or the raw price book", () => {
    expect(as(10, `SELECT coalesce(cost::text,'hidden') FROM public.parts_catalog() WHERE id=${id(600)}; SELECT count(*) FROM price_book_items`).split("\n").slice(-2)).toEqual(["hidden", "0"]);
    expect(last(as(15, `SELECT cost FROM public.parts_catalog() WHERE id=${id(600)}`))).toBe("4");
  });
  it("technician reads stock only on own truck and warehouses", () => {
    expect(last(as(10, `SELECT string_agg(location_id::text, ',' ORDER BY location_id) FROM inventory_stock`))).toBe(id(500).replaceAll("'", ""));
    expect(last(as(10, `SELECT count(*) FROM inventory_movements`))).toBe("0");
  });
  it("other company sees nothing", () => expect(last(as(20, `SELECT count(*) FROM inventory_stock WHERE company_id=${id(1)}; SELECT count(*) FROM public.parts_catalog() WHERE id=${id(600)}`))).toBe("0"));
  it("concurrent opposing transfers finish without deadlock", async () => {
    const run = (from: number, to: number) => new Promise<{ code: number | null; err: string }>((resolve) => {
      const p = spawn("psql", [...args, "-d", "fw_security_test"], { env });
      let err = ""; p.stderr.on("data", (c: Buffer) => { err += c.toString(); });
      p.on("close", (code) => resolve({ code, err }));
      p.stdin.end(`BEGIN; ${session(15)} SELECT public.inventory_transfer(${id(600)},${id(from)},${id(to)},1,'TEST race'); SELECT pg_sleep(0.3); SELECT public.inventory_transfer(${id(600)},${id(to)},${id(from)},1,'TEST race'); COMMIT;`);
    });
    const [a, b] = await Promise.all([run(500, 502), run(502, 500)]);
    expect(a.code, a.err).toBe(0);
    expect(b.code, b.err).toBe(0);
    expect(last(ok(INVARIANTS))).toBe("0,0");
  });
});
