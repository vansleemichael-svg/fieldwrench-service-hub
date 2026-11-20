## Account/user management rules
- `ensureTechnician` auto-links new Field Technicians or staff working jobs; `adminSetGroup` does so on later changes. `employees.user_id` is unique. Legacy re-link/deactivation use Advanced via `adminRelinkTechnician`/`adminSetUserActive`; ban login, mark profile inactive and retain job history.
- AccountPasswords owns account-creation visibility and live checklist state; keep its displayed length limits aligned with adminCreateAccount validation, without introducing new password policy requirements.
- Public sign-up is disabled in auth settings; admins create accounts via `adminCreateAccount` (username-or-email + password; usernames use a synthetic non-deliverable email and live in `profiles.username`) or `adminCreateUser` invite → `/activate`. Username/Employee ID sign-in resolves server-side via `employee_login_email(company, code)`, scoped to one company.

## Multi-company & login
- Tenant rows default `company_id` to `current_company_id()`; service-role writes set it explicitly (`callerCompany`). Companies/first Owners are created only from /platform (platform.functions.ts, `platform_*` RPCs checking `is_platform_admin`).
- Act-as sessions expire after 60 min (`platform_sessions.expires_at`, enforced in `acting_company()`); entering and status changes need a logged reason. ActingBanner counts down.
- `employeeSignIn` resolves the company from the host subdomain (`companies.slug`, loginGuard.ts, tested); typed company only when the host has none. Lockout via server-only `login_attempts` (per company+ID and per IP).
- Deleting payments, time entries and line items requires `delete_financials` in RLS.
