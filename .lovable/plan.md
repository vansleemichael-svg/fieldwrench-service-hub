# Docs sign-in sharing (app side only)

## What changes for users
- Signed-in users on fieldwrenchpro.com get a short-lived `fw_docs` cookie that docs.fieldwrenchpro.com can check.
- Visiting `/login?next=https://docs.fieldwrenchpro.com/...` signs you in (including 2-step verification) and sends you back to that docs page. Any other `next` is ignored.
- Signing out removes the cookie. Preview and localhost are untouched.

## Steps
1. **Cookie helper** — new `src/lib/docsCookie.ts`:
   - `isFieldWrenchHost(hostname)`: true only for `fieldwrenchpro.com` or `*.fieldwrenchpro.com` (exact label match, not "endsWith" on raw string, so `evilfieldwrenchpro.com` is rejected).
   - `setDocsCookie(session)`: `fw_docs=<access_token>; Domain=.fieldwrenchpro.com; Path=/; Secure; SameSite=Lax; Max-Age=<expires_at - now>` (skips if <= 0).
   - `clearDocsCookie()`: same Domain/Path, `Max-Age=0`.
2. **Wire into the existing single auth listener** in `src/routes/__root.tsx` (no second listener): set on `SIGNED_IN`, `TOKEN_REFRESHED` (and `INITIAL_SESSION`, so already-signed-in users who open the app get the cookie — say if you want this left out); clear on `SIGNED_OUT`. Placed before the current early returns so router/query behavior is unchanged. Supabase session storage untouched.
3. **`next` allow-list** — new `src/lib/docsRedirect.ts` `safeDocsNext(next)`: parse with `URL`, require `protocol === "https:"`, `hostname === "docs.fieldwrenchpro.com"`, no username/password, default port, and raw string starting with `https://docs.fieldwrenchpro.com/`. Otherwise `null`.
4. **`/login` route** — new `src/routes/login.tsx` that validates `next` and redirects to `/` (office sign-in) carrying `next`. Add optional `next` to `/` and `/tech/login` search.
5. **After sign-in** — in `src/routes/index.tsx` and `src/routes/tech_.login.tsx` (submit handler and the "already signed in" beforeLoad): if `prepareLogin` sends to `/mfa`, pass `next` along; otherwise, if `safeDocsNext(next)` is valid, set the cookie then `window.location.assign(url)` (external URL; router can't navigate cross-origin). Else normal landing.
6. **`/mfa`** — `src/routes/mfa.tsx`: after verify, check `safeDocsNext(next)` first, then existing `safeNext` for internal paths. Existing internal behavior unchanged.
7. **Tests** — `src/lib/docsRedirect.test.ts`: allowed docs URL; other domain; `docs.fieldwrenchpro.com.evil.com`; `javascript:` (incl. mixed case); plus `http://`, `https://docs.fieldwrenchpro.com@evil.com/`, protocol-relative `//evil.com`, empty. `src/lib/docsCookie.test.ts`: host check, Max-Age math, clear string.

## Files
- New: `src/lib/docsCookie.ts`, `src/lib/docsRedirect.ts`, their tests, `src/routes/login.tsx`
- Edit: `src/routes/__root.tsx`, `src/routes/index.tsx`, `src/routes/tech_.login.tsx`, `src/routes/mfa.tsx`, `AGENTS.md` (one rule)
- No database, RLS, role or tenant data changes. No migrations.

## Risks to weigh
- **Token in a readable cookie:** must be non-HttpOnly (set by browser JS), so any script on any fieldwrenchpro.com subdomain can read it, and it's sent to every subdomain — including future company subdomains (acme.fieldwrenchpro.com). The docs site should verify the JWT signature (JWKS) and expiry, not just presence.
- **Access token is a full API credential** for ~1 hour; if the docs site logs cookies or is compromised, it can call the backend as that user. A scoped short-lived docs token from a server function would be safer (can be a later step).
- **aal1 tokens:** a user with 2FA who hasn't finished the code step still has a token. I'll only set the cookie once the session is aal2 or the user has no verified factor; docs should also check `aal` if you want strictness.
- **"Remember me" off:** cookie may outlive the app session until token expiry (max ~1h).
- **Expiry gaps:** if the app tab is closed, the cookie isn't refreshed; docs will bounce to `/login?next=` after expiry — expected.
- Cookie size (~1–2 KB) is within limits.
- Can only be verified on the real domain, which is not published/connected yet; preview will show no cookie by design.
