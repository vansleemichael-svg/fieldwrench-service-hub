# FieldWrench Pro: security fixes, then the /platform console

Four separate stages. Each one gets checked (tests, build, sign-in run-through) before the next starts. Tenant isolation stays as it is: every new policy is added on top of the existing restrictive "company scope" and 2-step-verification policies, never in place of them.

## Stage 1: Security fixes (do first)

**1. Remove the leftover first-signup logic**
- `handle_new_user()`: delete the block that makes the first account a platform admin. The profile insert stays.
- `signup_open()`: make it always return false. Public sign-up is permanently closed, and Owners are created only through invites.
- Sign-in page: remove the "First time setup? Create the admin account" link and its code path.
- Your `platform_admins` row for mike@mikeswebservice.com is not touched.

**2. Technicians cannot delete money, time or parts**
- Today `payments`, `time_entries` and `work_order_line_items` each have one ALL policy (`can_see_wo`), so a tech can delete on their own jobs.
- Split each one into separate SELECT, INSERT and UPDATE policies that keep today's `can_see_wo` rule, plus a DELETE policy that also requires a new `delete_financials` permission.
- Seed that permission for the owner, admin and office presets only. The technician preset gets false. Owners always pass.
- Add the key to `src/lib/permissions.ts` and its test.
- Hide the delete buttons in the shared job screen when the permission is missing. The database rule applies either way.
- **Question:** you wrote "Owner and Office". Admin and Supervisor are both treated as office here. Tell me if Admin should be left out.

**3. Employee ID login scoped by company web address, with lockout**
- Add `companies.slug` (for example `acme`). It is unique, lowercase, and reserved names like `www`, `app` and `admin` are blocked. The demo company gets `demo`.
- The sign-in page reads the company from the address it is opened at: `acme.fieldwrenchpro.com` means the company with slug `acme`. It then shows that company's name on the sign-in page. Techs only type their ID and password.
- If the address has no company part, for example in the preview or on the bare domain, the page shows a small "Company" field instead, so testing still works.
- The server works out the company from the request's own address and never trusts a value sent by the browser. The PWA's start page stays /tech on the same address, so the installed app remembers the company.
- Change `employee_login_email(_slug, _code)` so it matches only inside that company. Office username sign-in uses the same rule.
- Lockout: a new `login_attempts` table that only the server can access. After 5 failures per company+ID, and separately per IP, sign-in locks for 15 minutes. Every failure returns the same generic message.
- **Risk: each company address has to be connected as its own domain.** I can't confirm that one entry covering every company (`*.fieldwrenchpro.com`) is supported, so plan on connecting each company's address separately when that company starts. This also means publishing and connecting fieldwrenchpro.com, which stays off until you say so. Until then, the code is built and tested using the fallback field.
- Risk: techs at one shop share an IP address, so the IP limit may lock out the whole shop. I suggest 20 tries per IP instead of 5. Tell me if you want 5.

**4. Settings reads keyed by company**
I checked the code. All `id = 1` filters were already removed in the earlier work. These are the places I will recheck and make explicit with `company_id = current company`, which removes any reliance on RLS for row selection:
- `src/lib/auth.ts`: app_settings `.single()`
- `src/lib/driveTime.functions.ts`: app_settings
- `src/routes/_authenticated/_office/analytics.tsx`: app_settings and finance_settings
- `src/routes/_authenticated/_office/settings.tsx`: app_settings update, and finance_settings upsert (already keyed on company_id)

I will also search the database functions for `id = 1` and fix any I find.

## Stage 2: Console functions

**5. Pause company:** a dialog where you type the company name and give a reason (required). `platform_set_status` gains a `_reason` argument and writes the actor, time and reason to `platform_audit_log`.

**6. Enter workspace**
- `platform_enter` gains a required `_reason`, which is logged.
- `platform_sessions` gains an `expires_at` column, set to start + 60 minutes.
- `current_company_id()` ignores sessions past `expires_at`, so the database cuts off access at 60 minutes no matter what the browser does.
- The banner reads "Viewing as [Company] – Exit". It is fixed at the top, shows a countdown, and sends you back to /platform when time runs out.

**7. Users count:** count distinct users from `user_roles` plus `profiles` where company_id matches. Recent activity also reads `audit_log`, not only job activity. I will look at the demo company's data first to confirm why it shows 0. I will not change that data.

**8. Company detail page `/platform/companies/$id`**
- Rename the company.
- Plan: a new `companies.plan` text field. It is just a label for now, since billing comes later.
- Status, with Archive. Archive is a soft delete: status becomes `archived` and `archived_at` is set. It requires typing the company name, and archived companies are blocked the same way paused ones are.
- User list with each user's role.
- Pending invites with Resend and Revoke. Invites are people invited by email who have not signed in yet. Revoke deletes that unconfirmed account and its role. It only works on accounts that never signed in.
- Recent activity.
- New server functions go in `platform.functions.ts`, and every one checks `is_platform_admin`.

**9. Activity log**
- Columns: time, actor, company, action, target.
- Filters for company, actor, action and date range, with 50 rows per page. Paging and filtering happen in the database.
- Identical system events that happen in a row are collapsed into one line (for example "66 permission rows added").

## Stage 3: Console design

- **Sections:** `/platform` becomes a layout with child pages for Overview, Companies, Activity and Settings. A slim navy sidebar shows the admin email. Orange is used only for the active item and primary buttons. Dark mode toggle.
- **Overview:** four stat cards, each with a 30-day sparkline: companies, active users, jobs this week, open invites. The numbers come from a new `platform_overview()` database function. The sparklines are small inline graphics, with no new chart library.
- **Companies:** initials avatar, colored status badge, plan, users, jobs, and "2h ago" style last-active times. Search and sort. Pause, Enter and Invite move into a "⋯" menu. "New company" opens a dialog.
- **Activity timeline:** grouped by day, with an icon and color per event type and plain-sentence entries.
- **Visual system:** a type scale and design tokens in styles.css (navy sidebar, soft gray background, light borders), 8px spacing, 4.5:1 contrast, skeleton rows while loading, and friendly empty states.
- **Badge:** hide the "Edit with Lovable" badge through the publish settings. This changes no data.

The dialogs and menus are used only in the webmaster console. The technician app keeps its no-popups rule.

## Stage 4: Mobile (390px)

- The sidebar becomes a bottom tab bar.
- Stat cards become a row you swipe sideways.
- Companies show as tappable cards.
- Every tap target is at least 44px. No sideways scrolling.
- Checked with screenshots at 390px.

## Database changes (one migration per stage)
- **Stage 1:** `handle_new_user`, `signup_open`, and new `employee_login_email`. Add `companies.slug`, create `login_attempts` (with grants and RLS), add the `delete_financials` permission rows to every company's presets, and split the policies on payments, time_entries and work_order_line_items.
- **Stage 2:** add `companies.plan`, `companies.archived_at` and an `archived` status. Add `platform_sessions.expires_at` and `reason`. Update `current_company_id`, `platform_enter`, `platform_set_status` and `platform_companies`. Add new functions `platform_company_detail`, `platform_activity_page` and `platform_overview`.

## Risks, and why this is split into stages
- **Stage 1 changes how technicians sign in:** each company signs in at its own address. Their saved home-screen app needs reinstalling from the new address.
- **The 60-minute cut-off is enforced in the database,** so any unsaved edits are lost when time runs out. The banner warns you at 5 minutes left.
- **Revoking an invite deletes an account,** so it is limited to accounts that never signed in.
- **Demo company:** none of its rows change. It only receives the `demo` address name and the new permission defaults, which are new rows, not edits.
- **Order:** Stage 3 builds on the Stage 2 pages, so it can't come first. Mobile goes last.
- **Tests:** permissions (techs cannot delete), lockout counting and timing, the session expiry rule, and the event-collapsing helper.
