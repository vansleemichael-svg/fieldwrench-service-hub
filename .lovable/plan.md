# Per-company features + company sign-in code

## 1. Feature switches (webmaster console)
On each company's detail page in `/platform`, a new **Features** card with on/off switches:

| Feature | Hides when off |
|---|---|
| Analytics | Analytics page |
| Inventory & parts | Inventory page, tech "My truck", stock picker on job lines |
| Workforce (HR) | Workforce pages, tech "My profile" |
| Approvals (discount/refund) | Approvals page, request buttons on jobs |
| Shop stops | Dispatch shop-stop control, tech shop-stop card |
| Data import | Data import page |
| Equipment | Equipment pages and job equipment pickers |

Core features (Dispatch, Work orders, Customers, Price book, Settings, Billing) always stay on.

- New companies start with everything on; existing companies (including the Demo) keep everything on — no data changes.
- Turning a feature off only hides it; no data is deleted, and turning it back on restores everything.
- Enforced in the database too: when off, that feature's data can't be read or changed by the company's users (not just hidden), via the existing permission check.
- Every switch change requires 2FA and is logged in the platform activity log (who, when, which feature, on/off).

## 2. Company sign-in code in company Settings
- Owners/Admins with `manage_settings` see a **Company sign-in code** row in Settings (e.g. `acme`) and can change it, using the same rules as the webmaster (lowercase letters/numbers/dashes, unique, reserved names blocked). Change is audit-logged.
- The Add user screen shows the code with a Copy button and a line like "Staff sign in with company code **acme**", so admins can tell new staff.
- Webmaster can still edit it from the console.

## Risks / notes
- Changing the code immediately breaks sign-in for anyone typing the old code (and future `acme.fieldwrenchpro.com` address). A confirmation warning will say so.
- Feature-off database enforcement touches several existing policies; done additively inside `has_permission()` so no existing RLS is weakened.

## Technical details
- Migration 0059: `company_features (company_id, feature, enabled, updated_at, updated_by)` with grants, RLS (company members read own; writes only via RPC), restrictive company-scope + `mfa_ok()` policies. Missing row = enabled.
- `feature_enabled(_company, _feature)` SECURITY DEFINER; `has_permission()` returns false for permissions mapped to a disabled feature (e.g. `manage_inventory`, `view_workers`, `view_compensation`, `view_analytics`, `import_data`, `approve_*`, `manage_shop_stops`). Owner shortcut also respects it.
- `platform_set_feature(_company, _feature, _enabled)`: platform admin + `require_aal2()`, writes `platform_audit_log`. `platform_company_features(_company)` read RPC with aal2.
- `company_set_slug(_slug)`: requires `manage_settings` + `mfa_ok()`, scoped to `current_company_id()`, writes `audit_log`; reuses slug validation from `platform_update_company`.
- `login_context()` returns enabled features; `src/lib/features.ts` (tested) maps features → nav items/routes; `OfficeShell` NAV, tech menu and route guards filter on it.
- Files: `platform.companies.$id.tsx`, `OfficeShell.tsx`, `tech/route.tsx`, `_office/settings.tsx`, `src/lib/auth.ts`, `src/lib/permissions.ts`, new `src/lib/features.ts` + test, security tests in the isolated test DB (feature off ⇒ 0 rows; non-admin can't toggle; slug change cross-company denied).
- Verify: full tests, build, browser check toggling Inventory off for the Demo company's TEST view and back on (restored to on afterwards).
