import { supabase } from "@/integrations/supabase/client";
import { chunkedInsert, type ImportField, type RowError } from "@/components/fw/CsvImporter";
import type { PbCategory, WoStatus } from "./format";
import { STATUSES } from "./format";

import { isEquipmentCategory, suggestEquipmentCategory } from "./equipmentCategories";

type Rec = Partial<Record<string, string>>;

export interface ImportSpec {
  key: string;
  label: string;
  hint: string;
  fields: ImportField[];
  validate: (r: Rec) => Record<string, unknown>;
  commit: (rows: { row: number; value: Record<string, unknown> }[]) => Promise<RowError[]>;
}

const req = (v: string | undefined, name: string): string => {
  if (!v) throw new Error(`${name} is required`);
  return v;
};
const num = (v: string | undefined, name: string) => {
  if (!v) return 0;
  const n = Number(v.replace(/[$,]/g, ""));
  if (Number.isNaN(n)) throw new Error(`${name} must be a number`);
  return n;
};
const date = (v: string | undefined, name: string) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`${name} is not a valid date`);
  return d.toISOString().slice(0, 10);
};
const bool = (v: string) => !["n", "no", "false", "0"].includes(v.toLowerCase());
const nul = (v: string | undefined) => v || null;

async function lookup(table: "customers" | "locations", ids: string[]) {
  const map = new Map<string, string>();
  const uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 200) {
    const { data } = await supabase.from(table).select("id,legacy_id").in("legacy_id", uniq.slice(i, i + 200));
    data?.forEach((d) => d.legacy_id && map.set(d.legacy_id, d.id));
  }
  return map;
}

const CATS: Record<string, PbCategory> = { labor: "labor", servicecall: "service_call", service_call: "service_call", service: "service_call", material: "material", materials: "material", parts: "material", part: "material", motor: "motor", motors: "motor", other: "other" };

async function levelsAndWarehouse() {
  const [{ data: lv }, { data: wh }] = await Promise.all([
    supabase.from("price_levels").select("id,sort").order("sort"),
    supabase.from("inventory_locations").select("id,name,kind").order("created_at"),
  ]);
  return { levels: lv ?? [], locs: wh ?? [] };
}

export const priceBookSpec: ImportSpec = {
  key: "price_book",
  label: "Items / price list",
  hint: "Wintac item list: item code, description, cost, base price, a price for each price level (1–4 in level order), unit, on hand, and quantity per location (warehouse / truck name in the Location column).",
  fields: [
    { key: "category", label: "Category / item type", required: true, aliases: ["type", "class", "item type"] },
    { key: "part_number", label: "Item code", aliases: ["sku", "part", "partno", "item number", "item code", "code"] },
    { key: "name", label: "Description", required: true, aliases: ["description", "item", "name"] },
    { key: "unit", label: "Unit", aliases: ["uom", "units"] },
    { key: "cost", label: "Cost" },
    { key: "price", label: "Base price", aliases: ["price", "sell", "retail"] },
    { key: "l1", label: "Price level 1", aliases: ["level 1", "price 1", "tier 1"] },
    { key: "l2", label: "Price level 2", aliases: ["level 2", "price 2", "tier 2"] },
    { key: "l3", label: "Price level 3", aliases: ["level 3", "price 3", "tier 3"] },
    { key: "l4", label: "Price level 4", aliases: ["level 4", "price 4", "tier 4"] },
    { key: "taxable", label: "Taxable", aliases: ["tax 1", "tax1"] },
    { key: "on_hand", label: "On hand", aliases: ["onhand", "qty on hand"] },
    { key: "loc_name", label: "Location", aliases: ["current location", "warehouse", "truck"] },
    { key: "loc_qty", label: "Location qty", aliases: ["current location qty", "location quantity"] },
  ],
  validate: (r) => {
    const cat = CATS[req(r["category"], "Category").toLowerCase().replace(/[^a-z_]/g, "")];
    if (!cat) throw new Error(`Unknown category “${r["category"]}”`);
    const lv = [r["l1"], r["l2"], r["l3"], r["l4"]].map((x, i) => (x ? num(x, `Price level ${i + 1}`) : null));
    return { category: cat, name: req(r["name"], "Description"), part_number: nul(r["part_number"]), unit: r["unit"] || "EA", cost: num(r["cost"], "Cost"), price: r["price"] ? num(r["price"], "Price") : (lv[0] ?? 0), taxable: r["taxable"] ? bool(r["taxable"]) : cat === "material" || cat === "motor", on_hand: num(r["on_hand"], "On hand"), _levels: lv, _loc: r["loc_name"] ?? null, _locQty: r["loc_qty"] ? num(r["loc_qty"], "Location qty") : null };
  },
  commit: async (rows) => {
    const { levels, locs } = await levelsAndWarehouse();
    const errors: RowError[] = [];
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300);
      const { data, error } = await supabase.from("price_book_items").insert(chunk.map(({ value: { _levels: _l, _loc: _c, _locQty: _q, on_hand: _oh, ...v } }) => v) as never).select("id");
      if (error || !data) { chunk.forEach((c) => errors.push({ row: c.row, message: error?.message ?? "Insert failed" })); continue; }
      const lp: { item_id: string; level_id: string; price: number }[] = [];
      const st: { item_id: string; location_id: string; qty: number }[] = [];
      chunk.forEach((c, j) => {
        const id = data[j]!.id;
        (c.value["_levels"] as (number | null)[]).forEach((p, k) => { if (p != null && levels[k]) lp.push({ item_id: id, level_id: levels[k]!.id, price: p }); });
        const ln = c.value["_loc"] as string | null;
        const loc = ln ? locs.find((l) => l.name.toLowerCase() === ln.toLowerCase()) : locs.find((l) => l.kind === "warehouse");
        const q = (c.value["_locQty"] as number | null) ?? (c.value["on_hand"] as number);
        if (loc && q) st.push({ item_id: id, location_id: loc.id, qty: q });
      });
      if (lp.length) await supabase.from("price_level_prices").insert(lp);
      // Opening quantities go through the audited bulk count; on-hand totals are kept by the database.
      if (st.length) {
        const { error: stErr } = await supabase.rpc("inventory_count", { _rows: st, _note: "Wintac import" });
        if (stErr) chunk.forEach((c) => errors.push({ row: c.row, message: `Item saved, stock not set: ${stErr.message}` }));
      }
    }
    return errors;
  },
};

async function woLookup(ids: string[]) {
  const map = new Map<string, string>();
  const uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 200) {
    const { data } = await supabase.from("work_orders").select("id,legacy_id").in("legacy_id", uniq.slice(i, i + 200));
    data?.forEach((d) => d.legacy_id && map.set(d.legacy_id, d.id));
  }
  return map;
}

const taskGroupSpec: ImportSpec = {
  key: "task_groups",
  label: "Task groups",
  hint: "Checklist items separated by |. Default items as CODE:qty separated by | (codes must exist in the item list).",
  fields: [
    { key: "name", label: "Task group", required: true, aliases: ["group", "task group name"] },
    { key: "description", label: "Default work description", aliases: ["description"] },
    { key: "instructions", label: "Tech instructions" },
    { key: "checklist", label: "Checklist", aliases: ["tasks"] },
    { key: "duration", label: "Duration (min)", aliases: ["minutes", "hours"] },
    { key: "items", label: "Default items", aliases: ["item codes"] },
  ],
  validate: (r) => ({ name: req(r["name"], "Task group"), default_description: nul(r["description"]), default_instructions: nul(r["instructions"]), default_checklist: (r["checklist"] ?? "").split("|").map((x) => x.trim()).filter(Boolean), default_duration_min: r["duration"] ? Math.round(num(r["duration"], "Duration")) || 60 : 60, _items: r["items"] ?? "" }),
  commit: async (rows) => {
    const errors: RowError[] = [];
    for (const r of rows) {
      const { _items, ...v } = r.value;
      const { data, error } = await supabase.from("job_groups").insert(v as never).select("id").single();
      if (error) { errors.push({ row: r.row, message: error.message }); continue; }
      const parts = String(_items).split("|").map((x) => x.trim()).filter(Boolean).map((x) => { const [code, q] = x.split(":"); return { code: code!.trim(), qty: Number(q ?? 1) || 1 }; });
      if (!parts.length) continue;
      const { data: its } = await supabase.from("price_book_items").select("id,part_number,name,category,price").in("part_number", parts.map((p) => p.code));
      const lines = parts.map((p) => { const it = its?.find((x) => x.part_number?.toLowerCase() === p.code.toLowerCase()); return it ? { job_group_id: data.id, price_book_item_id: it.id, description: it.name, line_type: it.category === "labor" ? "labor" : it.category === "service_call" ? "service_call" : it.category === "other" ? "other" : "material", qty: p.qty, unit_price: it.price } : null; }).filter(Boolean);
      if (lines.length < parts.length) errors.push({ row: r.row, message: "Some item codes were not found and were skipped" });
      if (lines.length) await supabase.from("job_group_line_items").insert(lines as never);
    }
    return errors;
  },
};

const lineItemSpec: ImportSpec = {
  key: "wo_lines",
  label: "Historical work order items",
  hint: "Line items for imported historical work orders, linked by Invoice / WO #.",
  fields: [
    { key: "wo", label: "Invoice / WO #", required: true, aliases: ["work order", "invoice", "job number"] },
    { key: "code", label: "Item code", aliases: ["item", "part"] },
    { key: "description", label: "Description", required: true },
    { key: "qty", label: "Qty", aliases: ["quantity"] },
    { key: "price", label: "Price", aliases: ["unit price"] },
    { key: "cost", label: "Cost" },
    { key: "model", label: "Model number", aliases: ["model"] },
    { key: "serial", label: "Serial number", aliases: ["serial"] },
    { key: "taxable", label: "Taxable", aliases: ["tax 1"] },
  ],
  validate: (r) => ({ wo: req(r["wo"], "WO #"), code: nul(r["code"]), description: req(r["description"], "Description"), qty: r["qty"] ? num(r["qty"], "Qty") : 1, unit_price: num(r["price"], "Price"), unit_cost: num(r["cost"], "Cost"), model_number: nul(r["model"]), serial_number: nul(r["serial"]), taxable: r["taxable"] ? bool(r["taxable"]) : false }),
  commit: async (rows) => {
    const wm = await woLookup(rows.map((r) => r.value["wo"] as string));
    const codes = [...new Set(rows.map((r) => r.value["code"] as string | null).filter(Boolean))] as string[];
    const im = new Map<string, { id: string; category: string }>();
    for (let i = 0; i < codes.length; i += 200) { const { data } = await supabase.from("price_book_items").select("id,part_number,category").in("part_number", codes.slice(i, i + 200)); data?.forEach((d) => d.part_number && im.set(d.part_number, d)); }
    const errors: RowError[] = [];
    const ok = rows.filter((r) => {
      const w = wm.get(r.value["wo"] as string);
      if (!w) { errors.push({ row: r.row, message: `WO # ${r.value["wo"]} not found` }); return false; }
      const it = im.get((r.value["code"] as string) ?? "");
      const { wo: _w, code: _c, ...rest } = r.value;
      r.value = { ...rest, work_order_id: w, price_book_item_id: null, inventory_location_id: null, line_type: it ? (it.category === "labor" ? "labor" : it.category === "service_call" ? "service_call" : it.category === "other" ? "other" : "material") : "other" };
      return true;
    });
    // price_book_item_id left null so historical lines don't change today's stock levels
    return [...errors, ...(await chunkedInsert(ok, async (v) => await supabase.from("work_order_line_items").insert(v as never)))];
  },
};

const paymentSpec: ImportSpec = {
  key: "payments",
  label: "Payments",
  hint: "Payments applied to imported work orders / invoices.",
  fields: [
    { key: "wo", label: "Invoice / WO #", required: true, aliases: ["invoice", "work order"] },
    { key: "reference", label: "Payment reference", aliases: ["method", "type"] },
    { key: "number", label: "Number", aliases: ["check number", "ck#", "ref"] },
    { key: "amount", label: "Amount", required: true },
    { key: "date", label: "Date", aliases: ["payment date"] },
  ],
  validate: (r) => ({ wo: req(r["wo"], "WO #"), reference: nul(r["reference"]), ref_number: nul(r["number"]), amount: num(req(r["amount"], "Amount"), "Amount"), created_at: r["date"] ? date(r["date"], "Date") + "T12:00:00Z" : new Date().toISOString() }),
  commit: async (rows) => {
    const wm = await woLookup(rows.map((r) => r.value["wo"] as string));
    const { data: refs } = await supabase.from("payment_references").select("id,name");
    const errors: RowError[] = [];
    const ok = rows.filter((r) => {
      const w = wm.get(r.value["wo"] as string);
      if (!w) { errors.push({ row: r.row, message: `WO # ${r.value["wo"]} not found` }); return false; }
      const ref = refs?.find((x) => x.name.toLowerCase() === String(r.value["reference"] ?? "").toLowerCase());
      const { wo: _w, reference: _r, ...rest } = r.value;
      r.value = { ...rest, work_order_id: w, reference_id: ref?.id ?? null };
      return true;
    });
    return [...errors, ...(await chunkedInsert(ok, async (v) => await supabase.from("payments").insert(v as never)))];
  },
};

export const IMPORT_SPECS: ImportSpec[] = [
  {
    key: "customers",
    label: "Customers",
    hint: "Include a Customer ID column from Wintac so locations and work orders can link to it.",
    fields: [
      { key: "legacy_id", label: "Customer ID", aliases: ["id", "customer number", "custno", "account"] },
      { key: "customer_number", label: "Customer number (numeric)", aliases: ["cust #", "cust no"] },
      { key: "first_name", label: "First name", aliases: ["first"] },
      { key: "name", label: "Name", required: true, aliases: ["customer", "customer name", "last name"] },
      { key: "address2", label: "Address 2" },
      { key: "county", label: "County" },
      { key: "salutation", label: "Salutation" },
      { key: "account_manager", label: "Account manager" },
      { key: "ref_code", label: "Ref. code", aliases: ["referral"] },
      { key: "office_phone", label: "Office phone", aliases: ["office", "work phone"] },
      { key: "fax", label: "Fax" },
      { key: "email2", label: "Email 2" },
      { key: "price_level", label: "Price level name", aliases: ["program", "price level"] },
      { key: "company", label: "Company" },
      { key: "kind", label: "Type", aliases: ["residential/commercial"] },
      { key: "phone", label: "Phone", aliases: ["phone1", "home phone"] },
      { key: "alt_phone", label: "Alt phone", aliases: ["phone2", "cell", "mobile"] },
      { key: "email", label: "Email" },
      { key: "billing_address", label: "Billing address", aliases: ["address", "address1"] },
      { key: "billing_city", label: "City" },
      { key: "billing_state", label: "State" },
      { key: "billing_zip", label: "ZIP", aliases: ["zipcode", "postal"] },
      { key: "notes", label: "Notes" },
    ],
    validate: (r) => {
      if (r["email"] && !/^\S+@\S+\.\S+$/.test(r["email"])) throw new Error("Invalid email");
      const cn = r["customer_number"] ? Math.round(num(r["customer_number"], "Customer number")) : null;
      return { ...(cn ? { customer_number: cn } : {}), first_name: nul(r["first_name"]), address2: nul(r["address2"]), county: nul(r["county"]), salutation: nul(r["salutation"]), account_manager: nul(r["account_manager"]), ref_code: nul(r["ref_code"]), office_phone: nul(r["office_phone"]), fax: nul(r["fax"]), email2: nul(r["email2"]), _level: nul(r["price_level"]), cell_phone: nul(r["alt_phone"]), legacy_id: nul(r["legacy_id"]), name: req(r["name"], "Name"), company: nul(r["company"]), kind: /comm/i.test(r["kind"] ?? "") ? "commercial" : "residential", phone: nul(r["phone"]), alt_phone: nul(r["alt_phone"]), email: nul(r["email"]), billing_address: nul(r["billing_address"]), billing_city: nul(r["billing_city"]), billing_state: nul(r["billing_state"]), billing_zip: nul(r["billing_zip"]), notes: nul(r["notes"]) };
    },
    commit: async (rows) => {
      const { data: lv } = await supabase.from("price_levels").select("id,name");
      rows.forEach((r) => { const { _level, ...rest } = r.value; r.value = { ...rest, price_level_id: lv?.find((l) => l.name.toLowerCase() === String(_level ?? "").toLowerCase())?.id ?? null }; });
      return chunkedInsert(rows, async (v) => await supabase.from("customers").insert(v as never));
    },
  },
  {
    key: "locations",
    label: "Sites / locations",
    hint: "Link each address to an imported customer via Customer ID.",
    fields: [
      { key: "legacy_id", label: "Location ID", aliases: ["site id", "id"] },
      { key: "customer_legacy_id", label: "Customer ID", required: true },
      { key: "label", label: "Label", aliases: ["site name"] },
      { key: "address", label: "Address", required: true, aliases: ["service address", "address1"] },
      { key: "city", label: "City" },
      { key: "state", label: "State" },
      { key: "zip", label: "ZIP" },
      { key: "access_notes", label: "Access notes", aliases: ["gate code"] },
      { key: "pets", label: "Pets" },
      { key: "directions", label: "Directions" },
    ],
    validate: (r) => ({ legacy_id: nul(r["legacy_id"]), customer_legacy_id: req(r["customer_legacy_id"], "Customer ID"), label: nul(r["label"]), address: req(r["address"], "Address"), city: nul(r["city"]), state: nul(r["state"]), zip: nul(r["zip"]), access_notes: nul(r["access_notes"]), pets: nul(r["pets"]), directions: nul(r["directions"]) }),
    commit: async (rows) => {
      const map = await lookup("customers", rows.map((r) => r.value["customer_legacy_id"] as string));
      const errors: RowError[] = [];
      const ok = rows.filter((r) => {
        const id = map.get(r.value["customer_legacy_id"] as string);
        if (!id) errors.push({ row: r.row, message: `Customer ID ${r.value["customer_legacy_id"]} not found` });
        else {
          const { customer_legacy_id: _c, ...rest } = r.value;
          r.value = { ...rest, customer_id: id };
        }
        return !!id;
      });
      return [...errors, ...(await chunkedInsert(ok, async (v) => await supabase.from("locations").insert(v as never)))];
    },
  },
  {
    key: "equipment",
    label: "Equipment",
    hint: "Link equipment to a location via Location ID. Category is suggested from type when omitted.",
    fields: [
      { key: "location_legacy_id", label: "Location ID", required: true },
      { key: "category", label: "Equipment category", aliases: ["category"] },
      { key: "name", label: "Name / label", aliases: ["equipment name"] },
      { key: "equipment_type", label: "Type", required: true, aliases: ["equipment type", "unit type"] },
      { key: "manufacturer", label: "Manufacturer", aliases: ["make", "brand"] },
      { key: "model", label: "Model", aliases: ["model number", "model #"] },
      { key: "serial", label: "Serial", aliases: ["serial number", "serial #"] },
      { key: "install_date", label: "Install date", aliases: ["installed"] },
      { key: "warranty_expires", label: "Warranty expires", aliases: ["warranty"] },
      { key: "refrigerant", label: "Refrigerant" },
      { key: "capacity", label: "Capacity", aliases: ["tonnage", "tons", "btu"] },
      { key: "notes", label: "Notes" },
    ],
    validate: (r) => {
      const suggestion = suggestEquipmentCategory(r["equipment_type"] ?? "", r["name"] ?? "");
      const category = r["category"]?.trim().toLowerCase().replace(/[ -]+/g, "_");
      if (category && !isEquipmentCategory(category)) throw new Error("Category must be HVAC, Exhaust, Refrigeration or Hot Side");
      return ({ category: category ?? suggestion.category, category_review: category ? false : suggestion.review, name: nul(r["name"]), location_legacy_id: req(r["location_legacy_id"], "Location ID"), equipment_type: req(r["equipment_type"], "Type"), manufacturer: nul(r["manufacturer"]), model: nul(r["model"]), serial: nul(r["serial"]), install_date: date(r["install_date"], "Install date"), warranty_expires: date(r["warranty_expires"], "Warranty"), refrigerant: nul(r["refrigerant"]), capacity: nul(r["capacity"]), notes: nul(r["notes"]) }); },
    commit: async (rows) => {
      const map = await lookup("locations", rows.map((r) => r.value["location_legacy_id"] as string));
      const errors: RowError[] = [];
      const ok = rows.filter((r) => {
        const id = map.get(r.value["location_legacy_id"] as string);
        if (!id) errors.push({ row: r.row, message: `Location ID ${r.value["location_legacy_id"]} not found` });
        else {
          const { location_legacy_id: _l, ...rest } = r.value;
          r.value = { ...rest, location_id: id };
        }
        return !!id;
      });
      return [...errors, ...(await chunkedInsert(ok, async (v) => await supabase.from("equipment").insert(v as never)))];
    },
  },
  {
    key: "employees",
    label: "Employees / technicians",
    hint: "Technicians appear on the dispatch board. Link them to logins in Settings.",
    fields: [
      { key: "employee_code", label: "Employee ID", aliases: ["emp id", "employee number", "tech id"] },
      { key: "full_name", label: "Name", required: true },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "color", label: "Color", aliases: ["hex"] },
      { key: "skills", label: "Skills" },
    ],
    validate: (r) => {
      if (r["color"] && !/^#[0-9a-f]{6}$/i.test(r["color"])) throw new Error("Color must be a hex value like #2563eb");
      return { employee_code: nul(r["employee_code"]), full_name: req(r["full_name"], "Name"), email: nul(r["email"]), phone: nul(r["phone"]), color: r["color"] || "#64748b", skills: r["skills"] ? r["skills"].split(/[;|,]/).map((s) => s.trim()).filter(Boolean) : [] };
    },
    commit: (rows) => chunkedInsert(rows, async (v) => await supabase.from("employees").insert(v as never)),
  },
  priceBookSpec,
  taskGroupSpec,
  {
    key: "work_orders",
    label: "Historical work orders",
    hint: "Builds service history. Links via Customer ID and Location ID.",
    fields: [
      { key: "legacy_id", label: "Invoice / WO #", aliases: ["work order", "wo", "invoice"] },
      { key: "customer_legacy_id", label: "Customer ID", required: true },
      { key: "location_legacy_id", label: "Location ID", required: true },
      { key: "date", label: "Date", required: true, aliases: ["service date", "completed"] },
      { key: "description", label: "Description", aliases: ["problem", "work requested"] },
      { key: "completion_notes", label: "Work performed", aliases: ["resolution", "notes"] },
      { key: "status", label: "Status" },
    ],
    validate: (r) => {
      const d = date(req(r["date"], "Date"), "Date")!;
      const st = (STATUSES as string[]).includes(r["status"]?.toLowerCase() ?? "") ? (r["status"]!.toLowerCase() as WoStatus) : "completed";
      return { legacy_id: nul(r["legacy_id"]), customer_legacy_id: req(r["customer_legacy_id"], "Customer ID"), location_legacy_id: req(r["location_legacy_id"], "Location ID"), scheduled_date: d, completed_at: st === "completed" || st === "invoiced" ? d + "T17:00:00Z" : null, description: nul(r["description"]), completion_notes: nul(r["completion_notes"]), status: st };
    },
    commit: async (rows) => {
      const [cm, lm] = await Promise.all([lookup("customers", rows.map((r) => r.value["customer_legacy_id"] as string)), lookup("locations", rows.map((r) => r.value["location_legacy_id"] as string))]);
      const errors: RowError[] = [];
      const ok = rows.filter((r) => {
        const c = cm.get(r.value["customer_legacy_id"] as string);
        const l = lm.get(r.value["location_legacy_id"] as string);
        if (!c || !l) {
          errors.push({ row: r.row, message: !c ? "Customer ID not found" : "Location ID not found" });
          return false;
        }
        const { customer_legacy_id: _c, location_legacy_id: _l, ...rest } = r.value;
        r.value = { ...rest, customer_id: c, location_id: l };
        return true;
      });
      return [...errors, ...(await chunkedInsert(ok, async (v) => await supabase.from("work_orders").insert(v as never)))];
    },
  },
  lineItemSpec,
  paymentSpec,
];
