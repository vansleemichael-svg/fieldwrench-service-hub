# Follow-up: financial edit limits, audits, profile lock, time clock, console 2FA, login hardening, mobile fixes

Every change is limited to company_id and only adds limits. No existing RLS policy gets looser. No data in the FieldWrench Demo company changes. The migrations add rules only and never touch rows.

## Stage A: Security (one migration per step, applied in order)

1. **Limit financial edits (trigger `guard_financial_edit`)** on payments, time_entries, work_order_line_items, BEFORE UPDATE:
   - When the caller lacks `delete_financials` (that means technicians):
     - They may edit only rows they created (`applied_by` / `user_id` / `added_by` = auth.uid()).
     - They may not lower `amount`, hours (`clock_out - clock_in`), or `qty`.
   - When the work order status is `invoiced`, only `delete_financials` holders may edit, whatever their role.
   - Service role and the internal SECURITY DEFINER paths (process_document, dispatch_apply) are let through on purpose.
   - RLS stays as it is (can_see_wo). The trigger adds limits on top.
2. **Audit triggers:** attach the existing `audit_row()` to time_entries and work_order_line_items. It records the actor, the time, and old/new values as jsonb in audit_log with company_id. I'll check that audit_row already writes company_id.
3. **Profiles:**
   - A BEFORE UPDATE trigger `guard_profile_identity` blocks changes to `company_id` and `username` unless the caller is the service role. Admin server functions already use the admin client.
   - A partial unique index on `(company_id, lower(username)) WHERE username IS NOT NULL`.
4. **time_clock_entries:**
   - Drop the "own clock" ALL policy and replace it with:
     - SELECT: own rows, or `has_permission('manage_time')`.
     - INSERT: own rows only (user_id = auth.uid(), company scope).
     - UPDATE/DELETE: `manage_time` only. Owner, admin and supervisor get it by default; technicians don't.
     - Exception: a tech may set `ended_at` once on their own open punch. Clocking out needs this, and a trigger enforces that only that column changes, and only from null.
   - Attach `audit_row()` so office edits are logged.
   - New permission key `manage_time` is seeded per company in role_permissions. This adds permission rows to every company, including Demo. Those are settings rows, not business data. **Flag:** please confirm that's OK.
5. **Console 2FA:**
   - platform_enter, platform_set_status, platform_create_company and platform_update_company check `auth.jwt()->>'aal' = 'aal2'` and raise an error otherwise.
   - The resend/revoke server functions check the same claim from the verified token.
   - The UI gets a `/platform` gate: an aal1 session with no factor sees the "Set up 2FA to use the console" screen with the TwoFactorSettings setup. If a factor exists, it goes to the existing /mfa.
   - **Risk:** if your authenticator is lost, you're locked out of the console. Set up 2FA (and save the key) before this ships. I'll deploy this step last.
6. **Login lockout:**
   - New SQL function `login_attempt_fail(_key text, _limit int, _lock_minutes int)` does a single `INSERT … ON CONFLICT DO UPDATE SET failures = failures+1 … RETURNING`, so the count is atomic. It is service_role only.
   - A success clears the key.
   - Unknown IDs run a dummy password sign-in against a fixed non-existent email, plus a minimum response floor of about 600ms on every failure, so both paths take the same time.
   - Logic stays in src/lib/loginGuard.ts (tests updated).
7. **Atomic create + invite:**
   - A new `platformCreateCompanyWithOwner` server function calls platform_create_company.
   - If the invite fails, it calls a new `platform_discard_company(_id)`. That function is service-role only and deletes only a company that is less than 10 minutes old, has 0 work orders/customers, and has no members. This is a true rollback of what was just created, never Demo.
   - **Flag:** the database and the email invite can't share one transaction, so this is compensating rollback, not a true transaction.

## Stage B: Mobile (390px)

8. Overview stat cards: `grid grid-cols-2 gap-2` below md (removing the swipe row). Labels wrap instead of truncating.
9. Platform layout main column: bottom padding of `calc(tab bar height + env(safe-area-inset-bottom))` on mobile.
10. CompanyMenu "⋯" trigger: `h-11 w-11` (44px).

## Files

- src/lib/employee-login.functions.ts, src/lib/loginGuard.ts (+test)
- src/lib/platform.functions.ts, src/components/platform/ui.tsx (NewCompanyDialog uses the new combined function)
- src/routes/_authenticated/platform.tsx (2FA gate, bottom padding), new src/components/platform/Require2FA.tsx
- src/routes/_authenticated/platform.index.tsx (2x2 grid)
- src/lib/permissions.ts (+test: manage_time defaults)
- New tests: src/lib/financialGuard.test.ts mirrors the edit rules (lower qty blocked, others' rows blocked, invoiced locked)

## Tables / functions touched

payments, time_entries, work_order_line_items, profiles, time_clock_entries, role_permissions (seed only), login_attempts; functions platform_enter / set_status / create_company / update_company, new guard_financial_edit, guard_profile_identity, guard_clock_out, login_attempt_fail, platform_discard_company.

## Risks / suggested splits

- Ship Stage A steps 1 to 4 and 6 to 7 first, then step 5 (2FA) once your authenticator is set up, then Stage B.
- Step 1 could break the current tech flow where a tech corrects a part quantity downward. After this change, the office has to fix those.
- Step 3's unique index will fail if duplicate usernames already exist in a company. I'll check before applying and stop if there are any.
