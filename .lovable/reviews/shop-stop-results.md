# Shop Stop Phase 1 results

## Delivered
- Company-isolated Shop Stops, one technician/date row, time/duration/type/notes/checklist/optional ride-along.
- SELECT-only client grants, restrictive company and MFA policies, explicit definer-RPC authorization, own-only acknowledgement, audit triggers.
- NULL-company and existing-company permission defaults added without changing existing permission rows or overrides. Technician management remains blocked even if an override is manipulated.
- Compact dispatch editor and technician card with persisted Got it; no job dragging/packing/dispatch_apply changes.
- Company-address departure after stop end, timing-conflict indication, company/employee/material-stop cache identity; acknowledgement does not invalidate routing.
- No optional notifications, push, Parts, inventory, estimates or publishing.

## Database changes
- 0046_shop_stops: new table, grants, RLS, RPCs, indexes and triggers.
- 0047_shop_stop_creator_history: additive correction preserving an original act-as creator after the administrator exits; original row identity is immutable. Existing financial and punch guards were not edited.
- The live Shop Stop table was read back after application and contained zero rows. All operational verification writes stayed inside localhost fw_security_test. The permission rollout is the only new live configuration data, including the requested defaults for Demo.

## Verification
- Final results: 133 standard tests pass; with FW_SECURITY_TEST=1 all 242 tests pass, including 78 existing and 31 Shop Stop PostgreSQL checks.
- Normal tests and opt-in PostgreSQL security tests run via bun run test; isolated database connection is hard-coded to localhost:55444/fw_security_test and suites run serially.
- Existing 78 security regressions pass; Shop Stop coverage includes permissions, direct-write denials, tenant/MFA boundaries, creator/acknowledgement integrity, idempotence, same-person/cross-company ride-along rejection, timing validation, auditing and concurrent change/acknowledgement.
- Browser drove the actual ShopStopEditor/ShopStopCard and their Query/RPC code against an authenticated local data service backed by fw_security_test: Save → persisted row read back → Got it → remount/read back → material update resets acknowledgement → Clear → remount confirms removal. Requests returned 200, with no browser runtime errors.
- Phone screenshots at 390px show readable forms/card, no page horizontal overflow, and persisted acknowledgement. Desktop checked at 1280×1800. These are isolated controls, not proof of the entire hosted dispatch route or technician session.
- Latest automatic preview build: build OK. No duplicate manual build command was run.

## Not verified / blockers
- The live backend has no TEST-prefixed company; no live person/work-order or demo technician was used. Full hosted-route navigation, drag-and-drop with a TEST work order, and real technician login remain unverified pending an authorized TEST workspace/account.
- GOOGLE_MAPS_API_KEY is unavailable in this sandbox. Pure routing/time/cache rules are tested, but live Maps lookup and a complete server-function first-job request remain unverified.
- Temporary isolated test tokens were never stored in project files, printed, or copied to another origin. No production data was inserted for browser tests.