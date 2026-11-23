## Account/user management rules
- `ensureTechnician` auto-links new Field Technicians or staff working jobs; `adminSetGroup` does so on later changes. `employees.user_id` is unique. Legacy re-link/deactivation use Advanced via `adminRelinkTechnician`/`adminSetUserActive`; ban login, mark profile inactive and retain job history.
- AccountPasswords owns account-creation visibility and live checklist state; keep its displayed length limits aligned with adminCreateAccount validation, without introducing new password policy requirements.
- Public sign-up is disabled in auth settings; admins create accounts via `adminCreateAccount` (username-or-email + password; usernames use a synthetic non-deliverable email and live in `profiles.username`) or `adminCreateUser` invite → `/activate`. Username/Employee ID sign-in resolves server-side via `employee_login_email(company, code)`, scoped to one company.

## Multi-company & login
- Tenant rows default `company_id` to `current_company_id()`; service-role writes set it explicitly (`callerCompany`). Companies/first Owners are created only from /platform (platform.functions.ts, `platform_*` RPCs checking `is_platform_admin`).
- Act-as sessions expire after 60 min (`platform_sessions.expires_at`, enforced in `acting_company()`); entering and status changes need a logged reason. ActingBanner counts down.
- `employeeSignIn` resolves the company from the host subdomain (`companies.slug`, loginGuard.ts, tested); typed company only when the host has none. Lockout via server-only `login_attempts` (per company+ID and per IP).
- Deleting payments, time entries and line items requires `delete_financials` in RLS.
- `guard_financial_edit` limits techs to own-row edits without lowering amount/hours/quantity/unit price; invoiced INSERTs/UPDATEs require `delete_financials`. Company-scoped work-order locks serialize these checks with invoicing. Punches enforce server-time bounds and tech immutability; staff use the RLS-bound `staff_save_punch` RPC with a fresh audited reason for each INSERT/UPDATE.
- Console RPCs and platform server fns require an aal2 session (`require_aal2()` / `requireAal2`). The /platform layout shows Require2FA when no factor is set up. Create + invite rolls back via `platform_discard_company`.
- Login lockout increments atomically via `login_attempt_fail()`. Failures are padded to MIN_FAIL_MS, and unknown IDs run a dummy password check.
- Shop Stops use SELECT-only client grants and company/MFA-checked RPCs; acknowledgement is own-employee-only, while management requires the permission and excludes technician accounts. Query keys and drive caches include the active company and material stop values so tenant switches and acknowledgements cannot leak or unnecessarily refresh routes.
- Opt-in PostgreSQL security suites run serially against the fixed local fw_security_test database because each rebuilds its fixture; never use managed connection variables.
- Discount/refund requests use `request_/decide_money_approval` RPCs (audited, no self-approval); `view_billing` stays Owner-only by trigger.
- Docs sign-in sharing: `src/lib/docsCookie.ts` sets the non-HttpOnly `fw_docs` cookie only on fieldwrenchpro.com hosts and only for aal2/no-factor sessions, synced from the root auth listener; `?next=` accepts only `safeDocsNext` docs URLs (tested) to prevent open redirects.
