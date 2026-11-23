# Workforce (HRIS) module — Phase 1

## How it fits your existing app
- Tenant = existing `company_id` (no new tenant or login system). Membership = existing `user_roles` / `current_company_id()`; roles stay in `user_roles`.
- Every new table: `company_id not null default current_company_id()`, RLS on, RESTRICTIVE "company scope" + RESTRICTIVE `mfa_ok()` policies (same pattern as all tenant tables), anon revoked.
- Role mapping (enforced by permission keys via `has_permission()`, not group names):
  - **Admin / HR** = Owner, Admin, or anyone granted new `manage_workers` + `view_compensation`.
  - **Dispatcher / Manager** = Office (incl. Supervisor preset): `view_workers` only.
  - **Technician** = own worker row only (matched by `user_id = auth.uid()`), never pay.
- `workers.employee_id` (nullable) optionally links a worker to a dispatch employee; name/phone/email sync one way from workers to that linked employee (see approved change 4).
- No SSN, bank, full DOB or tax IDs. Optional `payroll_ref` text only.
- Soft delete only: `archived_at`; DELETE not granted to anyone.

## Database (migrations 0054, 0055)
**0054_hris_workers**
- `workers`: company_id, user_id (nullable), employee_id (nullable), full_name, phone, email, worker_type (enum: w2_technician, apprentice_helper, sub_1099, dispatch_office), status (enum: active, onboarding, on_leave, inactive), hire_date, termination_date, home_shop, supervisor_id → workers (trigger checks same company, no self), emergency_contact_name/phone, payroll_ref, created_at, updated_at, archived_at. Trade tag (hvac/plumbing/electrical/solar) as `trades text[]`.
- `worker_compensation`: worker_id, company_id, pay_type (hourly, flat_rate, salary, blended), base_rate, pay_notes, effective_date. Policies require `view_compensation` (SELECT) / `manage_compensation` (INSERT/UPDATE). Dispatchers and techs get zero rows from the API.
- `hr_audit_log`: company_id, actor_user_id, worker_id, table_name, action (view/create/update/archive), changed_fields jsonb (old/new per changed column), reason, created_at. SELECT only for Admin/HR; no INSERT/UPDATE/DELETE grants — written only by SECURITY DEFINER triggers on workers and worker_compensation. Status changes and archive detected and logged as such. Compensation diffs are logged only to Admin/HR-readable rows.
- `log_compensation_view(_worker)` RPC writes a "view" entry when the Compensation tab opens.
- Integrity trigger: worker/compensation company must match; user_id must be a member of the same company.
- New permission keys `view_workers`, `manage_workers`, `view_compensation`, `manage_compensation`: seeded in NULL-company templates and copied to every existing company (Admin all; Office/Supervisor `view_workers`; Technician/Parts none). Owner-equivalent via has_permission.

**0055_hris_seed_function**
- `seed_sample_workers()` SECURITY DEFINER, requires `manage_workers`, inserts ~12 fictional "TEST"-flagged workers (`is_demo=true`) for a sample HVAC/plumbing shop across all types/statuses with supervisors and compensation — only if the caller's company has zero workers. Triggered by an "Load sample workers" button on the empty directory, never automatically, never on the Demo company unless you click it there.

## App
- `src/lib/permissions.ts` + test: add the 4 keys and labels.
- `src/lib/workers.ts`: query options (directory, worker, compensation, audit), mutations, zod schema (name required ≤100, email/phone format, termination ≥ hire, rate ≥ 0).
- `src/lib/workerRules.ts` + test: filtering/search, status badge mapping, effective-pay pick (latest effective_date ≤ today).
- `src/routes/_authenticated/_office/workforce.index.tsx`: directory — search name/shop, filters (type, status, shop), status badges, "Show archived" off by default, compact table on desktop / cards under 768px.
- `src/routes/_authenticated/_office/workforce.$id.tsx`: profile with tabs Overview, Compensation (only rendered with `view_compensation`), Activity. Archive with typed reason.
- `src/components/fw/WorkerForm.tsx`: Add/Edit in the existing office side drawer (Sheet) — office only, tech app keeps its no-drawer rule.
- `src/routes/_authenticated/tech/profile.tsx`: technician's own read-only profile, no pay (inline sections only).
- OfficeShell nav: "Workforce" link gated by `view_workers`.
- Dev-only role preview toggle (Admin/HR, Dispatcher, Technician) shown only in dev/preview builds; it only changes what the UI hides — the database still enforces real permissions, and a banner says so.

## Tests
- Unit: permissions, workerRules, form validation.
- FW_SECURITY_TEST=1 isolated suite: dispatcher/tech get 0 compensation rows; tech sees only own worker; cross-company reads/writes denied; no DELETE anywhere; audit log not writable/updatable; triggers log create/update/status/archive with old/new; supervisor and user from another company rejected; seed refuses when workers exist.

## Risks / flags
- Overlap with `employees`: two people lists until a later phase decides on merging. Linking is optional and non-destructive.
- "view" audit entries are app-triggered (Postgres can't log SELECTs); the RPC records them but a direct API read wouldn't.
- Seeding into an existing company creates fictional rows there; kept as a manual button and marked TEST/is_demo so `clear_demo_data()` can remove them (function extended to include workers).
- Suggest splitting: Step 1 database + security tests; Step 2 directory/profile/drawer; Step 3 tech profile, role preview, seed.

## Approved changes (supersede anything above)
1. Pay access = `has_permission(auth.uid(),'view_compensation') AND acting_company(auth.uid()) IS NULL` — webmaster act-as never sees pay. Test: platform admin inside a company gets 0 rows.
2. No direct SELECT grant on `worker_compensation`. Pay is read only via SECURITY DEFINER `get_worker_compensation(_worker)`, which checks rule 1 and writes the "view" audit entry in the same call (replaces `log_compensation_view`).
3. `workers.employee_id` → employees ON DELETE SET NULL; unique (company_id, employee_id) and (company_id, user_id). `clear_demo_data()` deletes demo compensation and demo workers before demo employees; test proves non-demo workers are untouched.
4. `workers` is the HR source of truth: trigger copies full_name/phone/email to the linked employee (one direction). "Not linked to dispatch" badge on W-2 techs and apprentices without employee_id.
5. No separate worker_skills table, ever; skills stay on `employees.skills`.
6. Termination date required when status = inactive; supervisor trigger rejects cycles.
7. Indexes: workers(company_id, status), workers(supervisor_id), worker_compensation(worker_id, effective_date).

8. `hr_audit_log` rows with table_name = 'worker_compensation' readable only with `view_compensation` AND `acting_company(auth.uid()) IS NULL`; other rows keep the Admin/HR rule. Test: act-as admin gets 0 compensation audit rows.
9. No direct INSERT/UPDATE grants on `worker_compensation`. Writes only via SECURITY DEFINER `set_worker_compensation(...)` requiring `manage_compensation` AND not acting-as, writing the audit entry. Test: act-as cannot write pay.
10. Test: the employee sync touches only the linked employee row in the same company.

## Engineering requirements
- E1. Every SECURITY DEFINER function and trigger checks the target worker's company_id = current_company_id(), else raises 'Worker not found'. Test: Admin in A using a B worker_id errors on read and write.
- E2. Every SECURITY DEFINER RPC raises unless mfa_ok() (like delete_work_order). Test: aal1 user with a verified factor rejected.
- E3. All new functions: SET search_path = public; REVOKE EXECUTE FROM PUBLIC, anon; GRANT to authenticated only for app-called RPCs (none for triggers). Test: anon cannot execute get_worker_compensation.
- E4. worker_compensation is append-only: set_worker_compensation only INSERTs a new effective-dated row with a required reason. Test: UPDATE and DELETE fail for every role, including Owner. The only delete path is clear_demo_data(), limited to rows whose worker is_demo = true. Test: it removes demo pay and cannot delete non-demo pay.
- E5. Security tests apply the real 0054/0055 migration files. After applying live, a read-only check confirms authenticated has no SELECT/INSERT/UPDATE/DELETE on worker_compensation; result reported.

## Step 2 notes (not built now)
- Backfill workers from active non-demo employees.
- adminCreateAccount / adminCreateUser also create the linked worker row.

## Scope of this build
Step 1 only: migrations + permission seeding + FW_SECURITY_TEST suite. Security test results reported before Step 2.
