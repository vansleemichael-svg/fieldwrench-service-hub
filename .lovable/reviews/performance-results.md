# Performance-only pass

No publishing, migrations, data writes, permission changes, or workflow redesign.

## Changes
- Intent navigation preloading; per-router QueryClient defaults of 30 seconds freshness and 10 minutes retention.
- Shared Query options and route loaders for dispatch, work-order list/detail, customer detail, technician schedule and technician job.
- Independent dispatch board, employees, settings, status codes, colors and preferences load in parallel. Dispatch no longer fetches the ten-list administration bundle.
- Board and technician schedule use a short five-second freshness window; existing mutation/realtime/resume invalidations remain in place. A regression test verifies invalidation forces a new board read.
- Detail reads explicitly select rendered work-order/customer/location/job-group fields. Full equipment, line-item and photo rows remain because their shared editors use them. Invoices load in parallel outside the broad join; payments load when needed by the payment tab or print view, sharing the work-order invalidation prefix.
- CommandPalette and cmdk load on demand; desktop Ctrl+K and Escape verified. Mobile search routing unchanged.

## Measurements
Local Vite development preview, 390×844, 4× CPU slowdown, 100 ms network latency, 750 KB/s download. Single runs, not production benchmarks. Hard-navigation measurements include development module loading, auth and data latency.

| Page | Before | After | Interpretation |
| --- | ---: | ---: | --- |
| Work-order list | 25.74 s | 28.42 s | No measured improvement; cold development loading is noisy |
| Existing work-order detail | 6.58 s | 5.59 s | About 15% faster in this sample |
| Technician schedule, staff preview | 4.83 s | 4.02 s | About 17% faster; initial Today view empty |
| Dispatch | Invalid | 5.94 s | Baseline selector timed out despite rendered board; no valid before/after comparison |

The same existing job's initial serialized data shrank from 3,591 to 2,247 bytes (37%). Read-only browser comparison confirmed every retained value matched the original joined result and payments matched separately. This job had no invoices/payments; nonzero invoice/payment preservation is covered by the new unit test, not a live financial write.

## Verification
- 112 tests passed; 78 opt-in isolated database tests skipped (database unchanged).
- Latest preview build/typecheck signal: build OK.
- Populated November 20 dispatch rendered; network inspection confirmed no unrelated admin lists and no palette module before opening.
- Desktop Ctrl+K opened the lazy palette; Escape closed it.
- Existing work order, payment tab and printable balance rendered without runtime errors.
- Technician All-range schedule populated in staff preview. Preview protections remain; no job actions performed.
- No drag mutations, payment writes, company data writes or MFA bypasses performed.

## Deferred / not measured
- Analytics aggregation: requires database functions/migrations and broader financial equivalence checks; excluded under the no-migrations boundary.
- Signed-in technician-role end-to-end verification; only the requesting staff account was available without requesting another user's session.
- Production bundle sizes and production timings, repeated-run medians, valid dispatch baseline, live nonzero financial totals and mutating drag/checkout checks.