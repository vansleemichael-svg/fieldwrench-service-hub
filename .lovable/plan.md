# Parts & Inventory — Phase 1 plan

## What already exists (keep it)
- Price book items carry an on-hand total; stocked categories are material and motor.
- Inventory locations (warehouses and trucks tied to a technician) are managed under Settings.
- Per-location quantities can be typed into the price book item editor.
- Adding a part to a job automatically takes it off the technician's truck (else the first warehouse); removing it puts it back. Stock may go negative.
- Job parts picker shows the stock at the technician's current location.
- Permission "Edit price book & inventory" controls editing.

## Gaps this phase closes
1. No stock history: quantities change silently, with no record of who, when or why.
2. No transfers: moving parts from the warehouse to a truck means hand-editing two numbers.
3. No way for a technician to see their own truck stock.
4. No low-stock warning or reorder list.
5. The item editor writes per-location stock and the total in two separate writes from the browser, so they can drift.

## Steps (each checked with tests + build before the next)

### Step 1 — Stock ledger and safe adjustments (database)
- New company-scoped table for stock movements: item, location, change amount, reason (adjustment, transfer in/out, job use, job return, count), optional work order, who, when. Read-only to the app; rows only written by database functions and the existing job-parts trigger.
- Extend the existing job-parts stock trigger to also write a movement row (same stock math, no behavior change).
- New functions, each requiring the current company and the inventory permission:
  - adjust stock (set or change one location, required reason),
  - transfer between two locations of the same company (atomic, quantity > 0, different locations),
  - physical count (set counted quantity, records the difference).
- The per-item total becomes recalculated from location stock inside these functions, never written by the browser.
- Add a minimum-stock (reorder point) value per item per location, optional.
- Restrictive company-scope and two-step-verification policies, grants, audit trigger — same pattern as Shop Stop.
- Isolated security tests (FW_SECURITY_TEST=1, fw_security_test only): cross-company denial, technician write denial, transfer atomicity, ledger matches stock, no negative transfer amounts, job-use rows still created.

### Step 2 — Office Inventory page
- New office page "Inventory" (needs the inventory permission): compact table of stocked items × locations with totals, negative stock in red, below-minimum flagged.
- Filters: location, category, below minimum only. Search by name/part number.
- Inline row actions (desktop) and full-screen panel (phone): Adjust, Transfer, Count, History.
- Price book editor switches to the new adjust function instead of direct writes.
- Reorder list: items below minimum per location, printable/CSV export.

### Step 3 — Technician truck stock (read-only)
- "My truck" section in the tech app: collapsible list of what is on their truck, search, low items marked. No editing, no modals, phone-first at 360px.
- Technicians can read only their own truck's stock rows (plus what the job parts picker already reads).

### Step 4 — Verify and report
- Run all tests and build; browser checks at 390px and desktop with TEST records only.

## Not in this phase
Purchase orders, vendors, receiving, serialized parts, barcode scanning, estimates, push notifications. No publishing.

## Risks / flags
- Changing the existing job-parts trigger touches billing-adjacent code: stock math stays identical, guarded by tests; financial guards (0042–0045) untouched.
- Existing stock has no history; the ledger starts with one "opening balance" row per location computed at migration time (the only data written, additive, no demo values changed).
- Demo company stock and demo items are not modified.

## Technical details
- Migrations: 0048 inventory ledger + min-stock column + functions + trigger update; 0049 technician own-truck read policy if needed separately.
- Tables touched: new inventory_movements; inventory_stock (add min_qty); price_book_items.on_hand recalculated by functions only.
- Files: src/lib/inventory.ts (+ tests), src/routes/_authenticated/_office/inventory.tsx, price-book.tsx, OfficeShell nav, tech truck section under src/routes/_authenticated/tech, permissions unchanged (reuses edit_price_book).
