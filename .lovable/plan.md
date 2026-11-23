# Parts & Inventory — Phase 1 plan (revised)

## What already exists (kept)
- Price book items with an on-hand total; stocked categories are material and motor.
- Inventory locations (warehouses, trucks tied to a technician) under Settings.
- Job parts come off the tech's truck (else a warehouse) through the existing job-parts stock trigger; stock may go negative.
- Job parts picker shows stock at the tech's location.

## Steps (tests + build after each; no publishing)

### Step 1 — Migration 0049: ledger, locked-down writes, fixed trigger
**Access lockdown**
- Revoke all from anon on inventory_stock, inventory_locations, price_book_items, inventory_movements.
- Authenticated: SELECT only on inventory_stock and inventory_movements. No direct writes to stock or on_hand by anyone in the app.
- Every stock change goes through functions: price book editor, Settings, and the Wintac importer (new bulk count function).

**New table: inventory movements (ledger)**
- company_id (default current company), item, location, signed change, reason (opening, adjustment, transfer_in, transfer_out, job_use, job_return, count), optional work order, actor, created_at, is_demo.
- Grants as above, RLS, restrictive company-scope and two-step-verification policies.

**Integrity**
- on_hand kept in sync by an AFTER trigger on inventory_stock (on_hand = sum of that item's location quantities).
- Trigger enforcing stock company = location company = item company.
- Unique (company_id, lower(part_number)) where part number is set; unique (company_id, lower(name)) on inventory locations.
- Optional minimum-stock value per item per location (reorder point).
- Audit trigger (audit_row) on inventory_stock and inventory_locations.

**Fix the job-parts stock trigger**
- Warehouse fallback filters company_id = current_company_id(); truck lookup stays the tech's own truck.
- Reject an inventory location or price book item from another company.
- Also fires on UPDATE of price_book_item_id, inventory_location_id, line_type: reverse the old effect, apply the new one.
- Writes job_use / job_return ledger rows in the same transaction. Stock math otherwise unchanged.

**Functions** (security definer, search_path public, revoked from PUBLIC/anon, granted to authenticated, require current company + manage_inventory, ledger rows in the same transaction)
- Adjust stock (required reason).
- Transfer between two same-company locations: quantity > 0, different locations, both stock rows locked FOR UPDATE ordered by location_id to avoid deadlocks.
- Physical count (records the difference).
- Bulk count for the importer.

**Opening balance**
- One "opening" ledger row per existing stock row equal to its current signed quantity. Demo company rows are tagged is_demo so clear_demo_data() removes them. No demo quantities or items change.

**Permission**
- New manage_inventory (separate from edit_price_book), seeded into NULL-company templates and every existing company; added to src/lib/permissions.ts and its test.
- New "Parts" group preset (office group, parts-focused permissions) seeded as a template.

### Step 2 — Migration 0050: technician reads without cost
- Techs read stock only for their own truck and warehouses.
- The job picker and My truck read through a function/view that leaves out cost unless the user has view_profit. Techs never get price book cost columns through this path.

### Step 3 — Office Inventory page
- Compact item × location table with totals; negative stock red; below-minimum flagged.
- Filters: location, category, below minimum; search by name/part number.
- Adjust, Transfer, Count, History (inline on desktop, full-screen panel on phone).
- Price book editor and importer switch to the new functions.
- Reorder list with CSV export.

### Step 4 — Technician "My truck"
- Collapsible read-only list in the tech app, search, low items marked. No modals, phone-first from 360px.

### Step 5 — Verify
- All tests and build.
- Isolated security tests (FW_SECURITY_TEST=1, fw_security_test only):
  - ledger sum = stock, and on_hand = sum(stock), for every item;
  - cross-company warehouse fallback denied; foreign location id rejected; foreign item id rejected;
  - job line UPDATE of item/location/type reverses and reapplies correctly;
  - technician cannot read cost; technician cannot write stock;
  - concurrent opposing transfers complete without deadlock;
  - anon has no access.
- Browser checks at 390px and desktop with a TEST warehouse, TEST truck and TEST items only. Demo items untouched.

## Not in this phase
Purchase orders, vendors, receiving, serialized parts, barcodes, estimates, push notifications.

## Risks / flags
- The job-parts trigger is billing-adjacent; financial guards from 0042–0045 are not touched, and stock math is covered by tests.
- Revoking direct writes breaks the current price book stock editor and the importer until Step 3 switches them over. Step 1 and the editor/importer switch should ship together, or the editor is briefly read-only for stock.
- Unique part numbers/location names: if existing rows already collide, the migration would fail. I'll check for duplicates first and report them instead of changing data.
- The "Parts" preset needs a defined permission set. Proposed: manage_inventory, edit_price_book, view jobs; no profit or wages.
