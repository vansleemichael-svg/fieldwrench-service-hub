# FieldWrench Pro — final security gaps

## Scope and safety

Plan only. After approval, implement four narrowly scoped steps below. Do not publish, change the existing admin account, or insert/update/delete any FieldWrench Demo data. Leave migrations 0042/0043 intact and append new migrations through the migration tool.

Keep restrictive `company scope` and `require 2fa when enrolled` policies, all financial DELETE policies, ownership guards, inventory triggers, and existing grants. Tenant operations must match `current_company_id()` and validate related users/employees/work orders in that company. The platform console remains the explicitly authorized cross-company exception, requiring both platform-admin authorization and AAL2; its company-specific reads retain their company filters.

## 1. Secure time-clock punches and audit reasons

### Technician rules
- INSERT: `user_id = auth.uid()`, company matches the active company, and any supplied employee belongs to that user and company.
- `started_at` must be between database `now() - 5 minutes` and `now() + 5 minutes`, inclusive; `ended_at` must be NULL. Keep the server-time defaults.
- UPDATE: retain every 0042 restriction: only finish an open own punch; do not alter its start, kind, user, employee, or company, or reopen/change a finished punch.
- Clock-out must be strictly after `started_at` and no later than `now() + 1 minute`. Validate time with triggers, not time-dependent CHECK constraints.

### Staff rules and required reason
- Preserve the current staff authorization for punches, including Supervisor, Office, Owner, existing Admin access, and authorized act-as. Do not change group presets or grant technicians a staff capability.
- Staff can create or correct punches for users in their current company, including historical punches, but must supply a trimmed, nonblank reason for each INSERT or UPDATE. Completed punches must still have an end after their start and not beyond the one-minute future grace.
- Provide an authenticated, SECURITY INVOKER staff punch RPC: validate staff access and company relationships, set a transaction-local reason, and perform the write under the caller's RLS. No privileged client bypass.
- The trigger rejects direct staff INSERT/UPDATE without that fresh transaction-local reason. Extend `audit_row()` only for time-clock events to capture that reason alongside actor, company, old/new values, and event time. A reason on an older edit cannot silently authorize another edit.
- Add a small inline reason input to the existing clock controls when a staff member uses them; technicians keep the current one-tap controls. Do not build a separate payroll editor or add technician dialogs.
- Correct the existing clock mutation error handling so rejected INSERTs cannot show a successful clock-in message.

### Policies and triggers touched
- Replace `clock insert own` with a narrowly scoped own-or-authorized-staff INSERT policy. This restores staff insertion for another person, which the current policy blocks; it does not relax company/MFA restrictions.
- Keep `clock read`, `clock update`, and `clock delete staff` permissions unchanged.
- Extend `guard_clock_out()` and its trigger to cover BEFORE INSERT OR UPDATE while preserving its existing UPDATE protections.
- Replace `time_clock_entries.audit_changes` with AFTER INSERT OR UPDATE OR DELETE using `audit_row()`.
- Leave financial/time-entry audit behavior unchanged.

## 2. Require 2FA for every listed console read

Add `PERFORM public.require_aal2()` immediately after the platform-admin check and before any data read in:

1. `platform_companies()`
2. `platform_company_users(uuid)`
3. `platform_activity(integer)`
4. `platform_activity_page(uuid, uuid, text, date, date, integer)`
5. `platform_overview()`
6. `platform_activity_filters()`

Preserve signatures, return shapes, filters, pagination, SECURITY DEFINER boundaries, and platform-admin checks. Verify explicit EXECUTE grants remain limited to intended roles and PUBLIC/anon cannot gain access. Do not change tenant RLS or authentication enrollment.

## 3. Close financial price and invoiced-INSERT gaps

- Extend `guard_financial_edit()` without losing any 0042 rules. For callers without `delete_financials`, reject line-item UPDATEs where `NEW.unit_price < OLD.unit_price`, including a price change combined with a quantity increase.
- Add BEFORE INSERT coverage on `payments` and `work_order_line_items`. Branch by operation so INSERT never reads OLD.
- For those INSERTs, resolve the work order by both its ID and `NEW.company_id`, validate the caller's current company, and reject additions to an already invoiced work order unless the caller has `delete_financials`.
- Use a consistent parent-work-order locking strategy to serialize financial writes against invoicing; a concurrent status change must not bypass the check.
- Keep UPDATE ownership, no-lowering amount/hours/quantity, no job reassignment, and invoiced-job restrictions. Preserve `guard_money`, `apply_line_inventory`, audit triggers, and the 0043 `added_by` default.
- Keep existing SELECT/INSERT/UPDATE/DELETE RLS policies on financial records; the trigger adds enforcement rather than replacing or broadening RLS.

## 4. Remove global username uniqueness

- Verify `profiles_company_username_key` exists and enforces `(company_id, lower(username))` before removing anything.
- Drop only `public.profiles_username_lower_key`, without CASCADE.
- Keep the per-company index, profile identity guard, company RLS, and company-scoped login resolution unchanged.
- No username or profile data changes. Test same-company duplicates fail while equal usernames in different companies succeed.

## Migrations and files

Append two migrations, with final numbering assigned by the migration tool:

| Proposed migration | Changes |
|---|---|
| `0044_close_punch_console_financial_gaps.sql` | Staff punch RPC; time-clock policies/guard/audit trigger; scoped reason support in `audit_row`; AAL2 checks in six console functions; financial price/INSERT guard and trigger coverage. |
| `0045_drop_global_username_index.sql` | Verify company index and remove only the legacy global username index. Split out to make the deliberate index removal easy to review. |

**Existing application files:**
- `src/routes/_authenticated/tech/route.tsx`: inline staff reason, scoped RPC calls, explicit company filters for clock reads/writes, and reliable error handling.
- `AGENTS.md`, `src/lib/AGENTS.md`: document the resulting security boundaries, without changing unrelated rules.
- `roadmap.md`: track implementation and verification after approval.

**New verification files:**
- `src/lib/securityGaps.integration.test.ts`: tests invoking actual database policies/functions in a disposable isolated test database with authenticated JWT claims. No mocked guard tests as proof of database enforcement.
- A test fixture beside that suite for two fictional companies, staff, technicians, open/invoiced jobs, and punches; use only the isolated test database.

**Tool-managed files:** the two new SQL migration files, their journal/snapshots, and generated client types if signatures change. Do not hand-edit generated migration metadata or rewrite 0042/0043.

**Tables affected structurally:** `time_clock_entries`, `payments`, `work_order_line_items`, and the legacy index on `profiles`. Existing `audit_log` receives reasons through its JSON details; no new reason column or data backfill is needed. Console functions read existing platform/tenant tables without modifying their rows.

## Verification before completion

- Exercise technician INSERT boundaries at exactly ±5 minutes and just outside; reject non-null initial end times and another user's punches.
- Exercise clock-out exactly at the one-minute grace, beyond it, equal to/before start, and attempts to edit closed punches or immutable fields.
- Exercise staff historical creation/correction with a reason; reject missing/blank reasons and cross-company targets; confirm INSERT and correction audits contain actor, company, reason and values.
- For each of the six read functions: deny signed-out callers, AAL1 platform admins, and AAL2 non-admins; allow an AAL2 platform admin.
- Reject a technician's price reduction; allow an unchanged/increased price on their eligible own line; retain all existing amount/hours/quantity/ownership checks.
- Reject technician payment/line-item INSERTs on invoiced jobs; test allowed privileged writes and concurrent invoicing. Confirm rejected inserts leave neither financial, inventory nor audit side effects.
- Test both username uniqueness cases and cross-company RLS isolation.
- Run the existing regression suites plus the new database integration suite. Check preview errors and the real clock UI flow with test accounts when available; never bypass 2FA to verify the console.

## Risks and split points

1. **Staff authorization:** the current Demo Office preset has `edit_time_entries = false`, while the existing punch guard allows staff through `is_staff()`. Reusing that permission as a new clock gate would remove Office access. Preserve the existing staff punch gate and leave Demo presets untouched; this does not alter work-order check-in/out correction permissions.
2. **Offline/device time:** delayed queued punches or an inaccurate phone clock may now be rejected. Use database time for new punches and show rejected clock-outs clearly; do not silently backdate them.
3. **Trigger concurrency/order:** locking work orders may interact with inventory updates or invoicing. Test for deadlocks and rollback behavior before applying to the project database.
4. **Mandatory staff reasons:** existing direct staff writes will fail after the guard is active. Deliver the RPC and compatible controls with the migration; do not leave staff clock actions broken between steps.
5. **Index removal:** this intentionally changes global uniqueness, not tenant uniqueness. Null-company profiles are not protected by normal composite uniqueness; do not assign tenant usernames to unscoped profiles or change those profiles in this task.
6. **Verification environment:** live policy tests need an isolated disposable database and suitable test accounts. If unavailable, report database enforcement tests as blocked rather than modifying Demo data or claiming mocked tests prove RLS.

Await approval before application code, migrations, or settings changes.