# Roadmap
- [x] Performance: intent preloading/cache, six route loaders, parallel dispatch/status-only lists, narrow detail reads, on-demand palette; 112 tests passed and read-only browser checks completed. Analytics aggregation deferred (no migrations); technician-account checks and reliable dispatch baseline unavailable.
- [x] Compact settings tables and consistent editable lists; verified at 390px and desktop with isolated UI fixtures; 108 regression tests passed
- [x] Final security gaps: time-clock boundaries/reasons/audits, console read 2FA, price/invoiced insertion guards, company-only usernames
- [x] Verify final guards in an isolated database (78 integration checks); technician clock-in/read-back/clock-out at 390px; Demo fingerprints unchanged
- [x] Security: first-signup webmaster logic removed, techs can't delete payments/time/parts, company-scoped ID login with lockout, settings read per company
- [x] Console functions: pause/archive with typed name + reason, act-as with reason and 60-min limit, users count, company detail, activity log with filters/paging
- [x] Console design + mobile layout, "Edit with Lovable" badge hidden
- [ ] Connect each company's web address (e.g. demo.fieldwrenchpro.com) — waits on you deciding to publish/connect the domain
