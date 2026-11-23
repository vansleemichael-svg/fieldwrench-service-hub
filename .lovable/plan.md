# Three small gaps: change password, Billing page, discount/refund approvals

What I found first:
- The newest database change is 0052, so this work uses **0053** and **0054**.
- "See billing & subscription" is the label of the `view_billing` permission in the roles screen, not a link. No page uses it yet. Right now no preset group has it in any company, so only Owners have it (Owners have every permission).
- Discounts and refunds are already blocked in the database for anyone without the permission. A negative price on a line, a negative payment, or a lower invoice total is rejected by the existing money guard. Approvers can enter them directly, but nobody else has a way to ask for one.

## 1. Change my own password (no migration)
- I'll add a "Change password" box with three fields: current password, new password, confirm. It goes in office My preferences and in technician Settings. On the technician side it is an inline box with a small toast, no pop-up.
- Checking the current password: a server function signs in once, out of sight, with your sign-in email and the current password you typed. Username accounts use their hidden internal sign-in email. Nothing is saved from that sign-in and your current session is not touched. If the password is wrong, you get "Current password is incorrect". Repeated wrong tries reuse the existing login lockout.
- If the check passes, your own signed-in session saves the new password with `updateUser`. The 2FA checks stay in place: a 2FA account must already be at its verified level. Length rules match what account creation already uses.
- Every role can change only their own password. There is no admin bypass here; admins keep their existing reset tools.
- An entry "Changed own password" goes in the audit log. The password itself is never logged.

## 2. Billing page, Owner only (no migration)
- New office page `/billing`, guarded by `view_billing`. It shows the company name, plan and status, a "Billing coming soon" note, and no payment controls.
- A "Billing" link appears in the office menu only for people with `view_billing`. Today that means Owners only.
- To keep it Owner-only in the future, the roles screen will not let anyone turn `view_billing` on for other groups or individual users. The database enforces the same rule in 0053, so the Owner-only rule rests on the permission and is not just a check of the group name.

## 3. Discount and refund approvals (0053, 0054)
How it works:
- On a work order, anyone allowed to edit the job can tap **Request discount** or **Request refund**. They enter an amount, a reason, and optionally pick the invoice. The job then shows a "Pending approval" chip.
- The office gets a new **Approvals** page, a filtered list of pending requests. It appears for anyone with `approve_discounts` or `approve_refunds`. Each request has Approve or Reject; rejecting needs a note.
- **Approving a discount** adds a negative "Discount" line to the job, and the invoice total recalculates as it already does.
- **Approving a refund** adds a negative payment and links it to the request.
- Both happen in one database step together with the approval, so either everything saves or nothing does.
- Technicians can request a discount or refund on jobs they can see. They can't approve, and they never see profit.

Enforced in the database:
- A new table holds the requests. Each has company, work order, optional invoice, discount or refund, amount, reason, status, who asked, who decided, when, and a note.
- It has the same separate-company and 2FA protections as every other table. People can only read it; all changes go through functions.
- `request_money_approval`: checks that the caller can see and edit the job, that the amount is above zero, and that the job and invoice belong to the caller's company.
- `decide_money_approval`: locks the request, rejects one that has already been decided, and requires the right permission (`approve_discounts` or `approve_refunds`). Nobody can approve their own request unless they are the Owner. It then writes the line or payment.
- The existing money guard stays as strict as it is. Approvers can still enter a discount or refund directly, exactly as today.
- Logging: every request, approval and rejection goes to the audit log with who, when, amount, reason and the resulting line or payment.

Migrations:
- **0053** `money_approvals`: the requests table, the request/decide functions, the audit trigger, and the `view_billing` lock (only Owners, no overrides or presets).
- **0054** only if needed: an additive follow-up if testing finds a gap. Otherwise there is just 0053.

No demo data changes. New companies inherit the existing permission templates; this adds no new permission keys.

## Tests
- `src/lib/approvals.integration.test.ts` (opt-in isolated database suite):
  - requesting needs edit access and the same company
  - approving needs the right permission
  - a request can't be decided twice
  - no self-approval
  - another company is denied
  - a session without 2FA is denied
  - the line or payment is created only when approved
  - audit rows are written
  - `view_billing` can't be granted to anyone but the Owner
- `src/lib/passwordChange.test.ts`: wrong current password fails, a mismatched confirm fails, and the limits match account creation.
- `src/lib/permissions.test.ts`: `view_billing` treated as Owner-only.
- Then the full test run, plus a preview check of the Billing page, a password change on a TEST account, and approve/reject on a TEST work order.

## Files
- New: `src/components/fw/ChangePassword.tsx`, `src/lib/password.functions.ts`, `src/routes/_authenticated/_office/billing.tsx`, `src/routes/_authenticated/_office/approvals.tsx`, `src/components/fw/job/MoneyRequest.tsx`, `src/lib/approvals.ts`, the tests above, `drizzle/migrations/0053_money_approvals.sql`
- Edited: `src/routes/_authenticated/_office/account.tsx`, `src/routes/_authenticated/tech/settings.tsx`, `src/components/fw/OfficeShell.tsx` (Billing and Approvals links), `src/components/fw/RolesPermissions.tsx` (lock `view_billing`), `src/lib/permissions.ts`, the work order screen (request button and pending chip), test fixtures, `AGENTS.md` (one rule)

## Risks
- Supabase may ask an account that has 2FA to verify 2FA again before the password change goes through. I'll show that message plainly instead of failing quietly.
- Discount lines change invoice totals. Already-invoiced jobs keep their existing lock: approving still works because approvers have the right permission.
