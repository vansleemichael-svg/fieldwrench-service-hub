# Turn FieldWrench Pro into a multi-company app

## What you get
- **Companies (workspaces):** each company's customers, equipment, jobs, price book, staff, settings and photos are walled off from every other company.
- **Your master console** at `/platform`, separate from any workspace, and only open to you:
  - A list of all companies with status, user count, job count and last activity.
  - **New company:** name, plus the email of its first Owner. That person gets an invite and sets their own password. New companies start empty.
  - **Suspend / reactivate** a company. While suspended, its users can't sign in.
  - **Enter workspace:** you open any company's office app and work in it like its Owner. An orange banner shows "Acting in <Company> — Exit" the whole time. Everything you do is logged with your name and the company.
  - **Activity log** across all companies, including every enter and exit.
- **Demo company:** all of today's demo data moves into one company called "FieldWrench Demo (TEST)".
- **Sign-up:** public sign-up stays off. Accounts only come from your invites or from a company's own staff invites. Sign-in stays username and password only.
- **No billing in this step.**

## What stays the same
- Roles inside a company (Owner, Admin, Office/Supervisor, Technician) and the rules behind them.
- The look, the technician app, its no-pop-up rules and the equipment categories.
- One person belongs to one company. You, as webmaster, belong to none, and enter companies only through the console.

## Steps
1. **Database foundation:** add the companies table, a separate list of platform administrators (just you) and a cross-company audit log.
2. **Tag every record with its company:** add a company link to all 43 tables. Existing rows go to the demo company. Settings that exist only once today (company details, finance settings) become one row per company.
3. **Rewrite the access rules:** every rule, about 130 today, gets an extra condition that the record belongs to the caller's company. Your platform administrator role passes that check only for the company you've entered. Photos in storage move under a company folder and get the same check.
4. **Server functions:** the actions that create users, change groups and sign in by employee ID become company-aware. New platform-only actions: create company, invite first Owner, suspend, enter, exit.
5. **App:** the `/platform` pages, the "acting in" banner, and a company name in the office header. Technician and office pages keep working unchanged, because the company filter happens in the database.
6. **Your account:** after you create your Owner account, it becomes the platform administrator. A separate Owner for the demo company gets created.
7. **Checks:** automated tests confirming that one company can't see another company's records, that a technician still can't reach office or money data, that act-as is logged, and that suspended companies are blocked. Then a full test run and build.

## Technical details
- New tables: `companies` (name, status, is_demo), `platform_admins(user_id)`, `platform_audit_log`, and `platform_sessions(user_id, company_id, started_at, ended_at)` for act-as.
- New function `current_company_id()`, security definer. For a platform admin it returns the active `platform_sessions.company_id`. Otherwise it returns the user's membership company, from `company_id` added to `user_roles`. Every RLS policy and the security-definer helpers (`has_permission`, `can_see_wo`, `can_access_media`, `login_context`, `clear_demo_data`, `service_history`, `site_history`, …) are AND-ed with `company_id = current_company_id()`.
- `company_id uuid not null default current_company_id()` on tenant tables, so client inserts don't change. Backfill to the demo company id in the same migration. Unique keys such as job/customer numbers, employee codes and usernames become unique per company. The sequences stay global but are presented per company.
- The `app_settings` / `finance_settings` singletons drop the `id=1` key in favour of a `company_id` primary key, done additively: new table, backfill, switch code, old table marked deprecated.
- Storage path becomes `<company_id>/wo/...`. `can_access_media` checks the first segment. Existing demo objects get copied.
- `handle_new_user` stops auto-promoting the first sign-up. Roles come only from invites, which carry `company_id` and the group in app metadata set server-side. "Always one Owner" becomes per company.
- Suspended companies are blocked in `current_company_id()`, which returns null, and in the `_authenticated` gate.
- Migrations go through the migration tool. Breaking changes stay additive, with old columns marked deprecated.
