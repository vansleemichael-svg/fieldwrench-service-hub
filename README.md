# FieldWrench Pro

FieldWrench Pro is a field-service management platform for HVAC, refrigeration, exhaust, and restaurant hot-side equipment service. It combines a desktop office app with a mobile-first technician PWA at `/tech`.

This source package is intended for a **new, independent repository and Lovable project**. It contains no CrossSync account data, backend credentials, repository metadata, dependencies, or generated build output.

## Included

- Office dashboard, dispatch, work orders, customers, equipment, price book, analytics, imports, and settings
- Technician schedule and one-page job workflow with equipment, labor/parts, photos, time, and optional signature
- Role groups, permission presets and overrides, row-level security, audit logging, and two-step verification support
- Private field-media storage paths and server-only AI work-order summaries
- FieldWrench Pro branding, icons, PWA manifest, and light/dark display preferences
- Fictional demo seeds only; demo rows are marked `is_demo` or `TEST`
- Database schema and migrations in `drizzle/migrations`

## Create the independent app

1. Create a new empty repository named `fieldwrench-pro` and add this package's contents at the repository root.
2. Create or open the separate Lovable project in the workspace where FieldWrench Pro should live.
3. Enable a new Lovable Cloud backend for that project. Do **not** reuse CrossSync's backend or environment values.
4. Apply the SQL files in `drizzle/migrations` in filename order through the new project's database migration workflow.
5. Configure authentication and create the initial Owner account in the new project.
6. Copy `.env.example` to `.env` for local development and fill in values from the new backend only.
7. After disconnecting `fieldwrenchpro.com` from the old project, connect it in the new project's **Project Settings → Domains**.

The generated `supabase/config.toml` is intentionally not included because it contained the original project's identifier. The new Lovable project should generate its own configuration.

## Local development

Requirements: Bun and a new backend configured as described above.

```sh
bun install
cp .env.example .env
bun run dev
```

Useful checks:

```sh
bunx vitest run
bun run build
```

## Notes

- Do not publish until you explicitly choose to publish the new app.
- The included demo data is fictional and contains no exported CrossSync customer, user, or work-order data.
- Keep service-role credentials server-side. The browser needs only the new project's publishable Supabase values.
