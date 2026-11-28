# Per-company feature switches (revised)

## Kept from the earlier plan
- **Features** card on each company's page in `/platform` with on/off switches.
- Each change needs 2FA and goes in the platform activity log.
- A company with no saved setting has the feature on. Nothing is deleted when a feature is off, and turning it back on brings everything back.
- The Demo company and every existing company stay fully on. No data changes.
- Core stays on all the time: Dispatch, Work orders, Customers, Price book, Settings, Billing, invoices, payments.

## Toggles
| Feature key | Covers |
|---|---|
| `analytics` | Analytics page |
| `inventory` | Inventory page, tech "My truck", stock picker on job lines, stock deduction |
| `workforce` | Workforce directory and profiles, pay records, HR activity log, tech "My profile" |
| `time_clock` (**new, split out**) | Tech clock in/out and punch editing (`time_clock_entries`) |
| `approvals` | Approvals page, discount/refund request buttons |
| `shop_stops` | Dispatch shop-stop editor, tech shop-stop card, shop-stop time in leave-by |
| `data_import` | Data import page |
| `equipment` | Equipment pages, job equipment pickers, data plates |

**What Workforce includes:** HR worker records, pay history, HR activity log, and the tech's "My profile" page. Today the time clock is **not** part of Workforce; it gets its own `time_clock` toggle so turning off Workforce never touches clock-in. Job check-in/out and job time entries are core and never turn off.

**Requested toggles not added (no module exists in the app):** Maintenance agreements/service plans, Estimates/quotes (every saved document is a work order and there is no estimate screen), Customer SMS/email notifications (only in-app tech notifications exist, and those stay core), Online payments/card collection, Customer portal/online booking, GPS/live location tracking (only a one-time check-in location is saved, and that stays part of core check-in).

## 1. Database coverage: table → feature → policy
Today each table has a RESTRICTIVE `company scope` policy, a RESTRICTIVE `mfa_ok()` policy, and PERMISSIVE role policies (checked in the live database). Every table below gets one more **RESTRICTIVE FOR ALL** policy `feature on` with `USING/WITH CHECK (public.feature_enabled(company_id, '<key>'))`, so reads return no rows and writes are rejected when the feature is off.

| Table | Feature | Current permissive policies (unchanged) | New restrictive policy |
|---|---|---|---|
| equipment | equipment | staff equipment (ALL), tech read/add/update (can_see_location), delete needs `delete_records` (R) | feature on: equipment |
| work_order_equipment | equipment | wo eq (ALL) | feature on: equipment |
| inventory_locations | inventory | inventory managers (ALL), read (any role) | feature on: inventory |
| inventory_stock | inventory | read inventory_stock (staff, or tech's own truck); writes only via RPC | feature on: inventory |
| inventory_movements | inventory | inventory managers read; writes only via RPC | feature on: inventory |
| workers | workforce | read / add / edit workers; delete blocked by trigger | feature on: workforce |
| worker_compensation | workforce | no direct access; RPC only | feature on: workforce (plus RPC check) |
| hr_audit_log | workforce | read hr audit (pay rows need view_compensation and not acting) | feature on: workforce |
| time_clock_entries | time_clock | clock read / insert own or staff / update / delete staff | feature on: time_clock |
| money_approvals | approvals | read approvals; writes only via RPC | feature on: approvals |
| shop_stops | shop_stops | read managed or own stop; writes only via RPC | feature on: shop_stops |

Not gated, because core needs them: `price_book_items`, `price_levels`, `price_level_prices` (the Price book is core; the `on_hand` column simply isn't shown when Inventory is off), `work_order_line_items`, `payments`, `invoices`, `time_entries`, `job_drive_times`, `notifications`. Analytics and Data import own no tables: Analytics reads core rows, and Data import writes core tables. Those two are gated by their permission and routes.

Storage: `can_access_media` refuses `equipment/<id>/…` paths when Equipment is off. Job photos under `wo/…` stay readable.

## 2. Backend functions with an explicit `feature_enabled()` check
These run with elevated rights and skip row security, so each gets a check:
- `apply_line_inventory` (line trigger): when Inventory is off, it records no stock movement and doesn't change `on_hand`. The line saves normally.
- `inventory_adjust`, `inventory_transfer`, `inventory_count`, `inventory_set_min`, `inv_apply`, `parts_catalog`: refuse, or return nothing, when Inventory is off.
- `request_money_approval`, `decide_money_approval`: refuse with "This feature isn't enabled for your company."
- `guard_money`: when Approvals is off, discounts and refunds that need approval stay blocked. They are never auto-approved.
- `acknowledge_shop_stop`, `upsert/delete_shop_stop`, `validate_shop_stop`: refuse when Shop stops is off.
- `get_worker_compensation`, `set_worker_compensation`, `save_worker`, `seed_sample_workers`: refuse when Workforce is off.
- `hr_audit`, `workers_sync_employee`: they still run so linked records stay correct, but nobody can edit workers while the feature is off.
- `service_ensure_worker`, `service_promote_worker_to_tech` (called by account creation): skipped when Workforce is off, so creating a user still works. Missing worker records are filled in by the backfill when Workforce comes back on.
- `staff_save_punch`, `guard_clock_out`: refuse when Time clock is off.
- `service_history`: leaves out equipment details when Equipment is off.
- `driveTime.functions.ts` (server function): ignores shop stops in leave-by when Shop stops is off.
- `admin-users.functions.ts` `ensureWorker`: skipped when Workforce is off, so the account isn't rolled back.
- `has_permission()`: returns false for permissions mapped to a disabled feature, including for the Owner.

The project has no cron jobs or edge functions. The first build step re-checks this with the schedule list, and lists any it finds.

## 3. Core pages must not break
- Job lines keep their own description, qty, price, model and serial. When Equipment or Inventory is off, linked equipment or location lookups come back empty. The UI handles empty lookups and hides the equipment and stock pickers.
- New test, `featuresOff.integration.test.ts` on the isolated database: turn every optional feature off, then create a work order, add part, labor and equipment-linked lines, dispatch, check in, complete, invoice and take a payment. Each step must succeed, with no stock movement and saved values intact.

## 4. What "off" means for in-progress data
- **Approvals off:** no new requests. Pending ones keep their status, can't be decided, and reappear unchanged when turned back on.
- **Inventory off:** completing a job or adding part lines doesn't change stock (trigger check). Stock isn't back-filled when the feature comes back on.
- **Shop stops off:** saved stops are hidden and kept, and leave-by ignores them.
- **Time clock off:** open punches stay as they are and show again when turned back on.

## 5. Hardening
- New enum type `app_feature`; `company_features.feature` uses it, so unknown names are rejected.
- Primary key `(company_id, feature)`. `feature_enabled()` is `STABLE SECURITY DEFINER`, `search_path=public`, granted to authenticated users only.
- `feature_permissions(feature, permission)` table is the single source of truth. `has_permission()` reads it, and `login_context()` returns `enabled_features` plus the mapping. A test fails if `features.ts` route/nav keys and the SQL enum differ.
- Reading `company_features`: company members only, with no aal2 or `mfa_ok()` requirement, so techs can read it. Writes go only through `platform_set_feature`, which needs platform admin and `require_aal2()`. `platform_company_features` also needs aal2.
- Audit: `platform_audit_log` details `{feature, old, new}`. If the new value equals the current one, it is not logged.
- Performance: run `EXPLAIN ANALYZE` on the job list and dispatch board queries before and after, and report the results.

## 6. App behaviour
- Enabled features load into a shared query that refetches on window focus and every 3 minutes. Updates arrive within minutes, without signing out.
- Opening a disabled route shows a friendly "This feature isn't enabled for your company" page. Office and tech each get their own layout; the tech one has no dialogs.
- Errors raised as `feature_disabled` (SQLSTATE `P0001`, message prefix) show the same message in place of the raw error.

## 7. Testing
- Isolated database matrix (`FW_SECURITY_TEST=1`, applies the real 0059 file): for each feature × table, off ⇒ 0 rows and insert/update/delete rejected; on ⇒ normal; non-platform-admin and aal1 admin can't toggle; no-op toggle writes no log; unknown name rejected.
- Browser check on a TEST company created for the run. If the Demo must be touched, a `finally` step turns every feature back on.
- Down-migration `0059_feature_switches.down.sql`: drops the new policies, functions, table and enum, and restores the previous `has_permission`, trigger and RPC bodies. It is kept in the repo and run only in the isolated test.
- Then run the full tests and build.

## Build order
1. Re-check cron jobs, edge functions and current function bodies. Migration 0059: enum, tables, `feature_enabled`, restrictive policies, function checks, platform RPCs, down file, isolated matrix tests.
2. `features.ts` + test, feature query refresh, nav/route filtering, disabled page, error mapping, hide pickers.
3. Features card in `/platform`, the core-flow-off test, EXPLAIN report, browser check.
