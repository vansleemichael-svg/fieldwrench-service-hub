# Shop Stop — Phase 1 only

## Scope and approval
Planning only. After approval, implement in four small, checked steps below. Do not publish. No Parts, inventory, estimates, push providers, new demo seed data, board redesign, or changes to financial, pricing, wage/profit, login, branding, or technician workflow rules.

Preserve migrations 0042–0045 and all existing guards. Keep TEST-only operational verification separate from protected Demo and non-TEST data.

## Step 1 — Tenant-safe storage, permission, and RPCs

### New table: `public.shop_stops`
- `id` UUID primary key; `company_id` NOT NULL, default `current_company_id()`.
- `employee_id`, `stop_date`, `scheduled_start` (timestamp with time zone), positive integer `duration_min`, `type` (required short text), `notes` (optional), `checklist` (JSON array, default empty), optional `ride_along_employee_id`.
- `acknowledged_at`, `acknowledged_by`, `created_by`, `created_at`, `updated_at`.
- Unique `(company_id, employee_id, stop_date)`; index `(company_id, stop_date)` for board reads.

### Grants and policies
Create table → explicit grants → enable RLS → policies, in that order.
- `authenticated`: SELECT only on the table; writes go exclusively through the three RPCs. `service_role`: required table privileges. No anon table access.
- Permissive SELECT: callers with `manage_shop_stops` can read stops in their active company; technicians can read only rows whose `employee_id` resolves to their own authenticated employee identity. A ride-along alone does not gain read/acknowledge rights.
- RESTRICTIVE **company scope**, FOR ALL: `company_id = current_company_id()` in USING and WITH CHECK.
- RESTRICTIVE **require 2fa when enrolled**, FOR ALL: `mfa_ok()` in USING and WITH CHECK.
- Each definer RPC explicitly checks auth, non-null current company, `mfa_ok()`, permission/ownership and company membership; never accept company_id.

### Permission rollout
- Add `manage_shop_stops` to the client catalogue and test permission resolution and overrides.
- Add missing defaults: admin, supervisor, office = allowed; technician = denied. Owners inherit all permission keys without changing owner logic.
- Insert NULL-company templates and corresponding missing rows for every existing company, idempotently, without replacing customized existing permission rows or overrides. Future companies already copy these templates through `platform_create_company`; do not replace that function.
- This is permission configuration data, not DDL: apply the inserts through the database data tool, separately from the migration, and verify the exact new key/defaults. Do not seed shop stops.

### RPCs
Names: `upsert_shop_stop`, `delete_shop_stop`, `acknowledge_shop_stop`.
- SECURITY DEFINER, fixed `search_path = public`, schema-qualified helpers; revoke EXECUTE from PUBLIC/anon and grant to authenticated.
- Upsert/delete require `manage_shop_stops`; technicians cannot manage stops, including through a manipulated request. Validate the selected active technician and optional active ride-along against the active company. Reject identical primary/ride-along employees and cross-company IDs.
- Verify actor membership or existing trusted, unexpired platform act-as context; never trust client context or create membership.
- Upsert derives creator/updated time server-side. Changing material stop details resets acknowledgement; unchanged saves preserve it and do not generate redundant changes.
- Acknowledge resolves the caller's own employee and stamps `now()` + `auth.uid()`. It is idempotent; cannot acknowledge another technician's stop, impersonate the user/time, or change any other field.

### New triggers
- `audit_changes`: AFTER INSERT/UPDATE/DELETE on shop_stops, using the **existing** `audit_row()` unchanged; captures actor, time, company, old/new values, including acknowledgement.
- `touch_updated_at`: BEFORE UPDATE using the existing helper.
- `validate_shop_stop`: new table-only validation trigger for same-company references and timing/data invariants where not enforced by immutable constraints. No trigger edits on existing financial/punch tables.

### Migration
- One additive migration, next available filename after 0045 (expected **0046_shop_stops**), applied using the migration tool: new table, indexes/constraints, grants, restrictive/SELECT policies, triggers, and three RPCs.

### Step 1 checks
Run tests and isolated `FW_SECURITY_TEST=1` coverage against **fw_security_test only**: permission defaults/overrides; own-only reads/acknowledgement; tech/direct/anonymous/MFA denials; missing company and cross-company actor/employee/ride-along/stop rejection; invalid timing; uniqueness; audit contents; unchanged-save and acknowledgement idempotence; concurrent updates. Re-run 0042–0045 security regressions. Fixtures use only TEST-prefixed records.

Company-local time/date must agree; end = start + positive duration. Validate same-company references without cascading employee-history deletion. Use row locks for save/acknowledge races; return persisted results. Query keys include company/date/employee/user, and failed saves retain drafts. Catalogue checks gate office controls; inputs never start dragging. Existing dispatch packing/Undo stays unchanged.

## Step 2 — Compact office control on dispatch
- Add one small inline/collapsible editor beneath each technician column header for the visible date; never on the unassigned column. Fields: time, duration, type, notes/checklist text, optional ride-along, Save and Clear.
- Read all visible-date stops in one company-filtered query, preloaded in parallel with existing dispatch requests. No query per column.
- Verify at 390px and desktop with TEST technicians only: save → reload/read back → change → clear, visible-date switching, permission denial, and existing drag-and-drop regression checks without modifying non-TEST jobs.

## Step 3 — Technician card and acknowledgement
- On `tech/index.tsx`, show the selected day's own stop above the first job, outside the jobs-only/empty-list branch so it remains visible even with no jobs or filtered-out jobs.
- Display time/end, type, notes/checklist, optional ride-along details, and **Got it**. After acknowledgement show the persisted time/status and leave the card visible.
- Preload alongside schedule reads; acknowledgement reads back the saved row. Preserve staff-preview restrictions; never impersonate a technician acknowledgement.
- Refresh stop data on focus/resume/reconnect and with a small bounded polling interval while the schedule is visible, so office changes appear without introducing notification or realtime infrastructure.
- Verify as a TEST technician: card appears, Got it persists after reload, changed stop becomes unacknowledged, other-company/other-technician stop remains inaccessible, and no-job state still shows the stop.

No technician overlays or confirm(); retain compact phone controls and preview restrictions. Use company-local today/tomorrow; multi-day filters show a clearly dated current-day stop.

## Step 4 — Leave-by and cache correctness
- Extend `getLeaveBy` to read the authenticated technician's same-company stop for the first job's date, using the work order's company settings/address/time zone.
- No stop: preserve today's behavior exactly.
- With a stop: use company_address as origin, and the stop end as the earliest departure. Compute recommended departure as the later of stop end and job start minus travel duration. If that makes arrival later than the booked start, do not silently move the job; return a concise timing-conflict state alongside leave-by.
- Include company ID, employee ID, stop ID, scheduled start/duration and a material-change fingerprint in `job_drive_times.source_key`, in addition to existing origin/destination/job start. Acknowledgement alone must not need another Maps call. Deleting or modifying a stop must invalidate stale leave-by results.
- Scope privileged cache reads/writes by verified company and set company_id. Preserve first-assigned-job verification and missing-address/key/Maps fallback.
- Extend driveTime tests: no-stop parity, stop end/conflict, company-local dates/DST, cache invalidation and acknowledgement-only cache reuse. Exercise a TEST first job/stop. Missing Maps service/credential means live drive-time verification remains explicitly unverified; no new provider or key in code.

## Files and tables
**New files:** tool-generated `drizzle/migrations/0046_shop_stops.sql` (name may differ); `src/lib/shopStops.ts`, `shopStops.test.ts`, `shopStops.integration.test.ts`, dedicated `shopStops.fixture-*.sql`; `src/components/fw/ShopStopEditor.tsx`, `ShopStopCard.tsx`.

**Existing files:** `src/lib/permissions.ts`, `permissions.test.ts`; `src/routes/_authenticated/_office/dispatch.tsx`; `src/routes/_authenticated/tech/index.tsx`; `src/lib/driveTime.functions.ts`, `driveTime.ts`, `driveTime.test.ts`; generated `src/integrations/supabase/types.ts` (never hand-edited); `src/lib/AGENTS.md`, `roadmap.md` after approval. Preserve current route metadata; no new pages or CSS redesign.

**Tables:** new `shop_stops`; configuration additions to `role_permissions` for the new key only; `audit_log` through audit_row; `job_drive_times` cache writes. Read-only: companies, employees, user_roles/profiles for membership, app_settings, work_orders, work_order_assignments, locations, user_permission_overrides, platform_sessions through existing acting helpers. No financial, inventory, punch, pricing, or notification table changes.

## Risks and checkpoints
1. **Demo configuration:** the required rollout adds only the new permission key to each company, including Demo. No existing configuration row, Demo company row, demo technician 101–104, is_demo row or non-TEST job/person is updated/deleted. Operational checks use TEST-only records outside Demo.
2. **Definer RPCs bypass RLS:** explicit company/MFA/permission/ownership checks and adversarial isolated tests are mandatory before UI work. Act-as must use existing trusted, unexpired context, never fabricated membership.
3. **Timing conflicts:** departure cannot precede stop end. Show conflicts rather than repack/move jobs. Approval includes this interpretation.
4. **Notifications deferred:** no notification tables/triggers or push work. Refresh stop reads in-app instead.
5. **After each step:** run `bun run test`, isolated security coverage where relevant, and inspect the platform's automatic build result (no duplicate manual build). Exercise persisted UI flows at 390px and desktop. Report changed/verified/unverified items separately. Missing authorized TEST accounts or Maps access blocks only those live checks; never substitute protected Demo technicians.

Approval starts the four checked steps above; nothing is published.
