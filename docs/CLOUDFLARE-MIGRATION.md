# Migration candidate – do not switch production DNS yet

Cloudflare Pages build: npm ci && npm run build, dist. Set the real club-owned
public VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the environment
only after verifying the restored backend. A generic SQLite/D1 restore is not
compatible with the PostgreSQL policies, functions, Auth, triggers and Storage.
The frontend must never point to a blank or another club's database.

## Required prerequisites
- Obtain a complete, recent private PostgreSQL dump AND storage objects (media,
  private player documents, associated access settings). Do not put them in Git.
- Restore the managed schemas, auth users and password hashes, application data,
  grants, RLS, extensions, and existing configuration into a separate verified
  club-owned PostgreSQL/Supabase project. Preserve UUIDs and foreign keys.
  Run baseline reconciliation against the source before switching.
- Deploy the full Edge Function set with the original role checks; recreate
  server-only secrets, URLs and callback settings in the destination's vault.
  Existing secrets and encrypted settings must remain recoverable until restore.
- Direct GitHub season-manifest writes require a scoped Contents token named
  GITHUB_CONTENTS_TOKEN. It must have access only to the required repository.
- Optional direct Cloudflare text generation requires FBK_AI_ENABLED=yes,
  CF_AI_ACCOUNT_ID and CF_AI_TOKEN (Workers AI only). Keep disabled until the
  free-plan limits and allowed content policy are verified. Never use a paid
  model or upgrade the plan without authorization. No AI call occurs by default.
- Repoint scheduled GitHub workflows ONLY after restoration and verification.
  Do not test by sending real mail or invoices, or by triggering production
  newsletter, sports, social or payment workflows.
- Validate URLs for media and private documents before retiring the old storage.
  Legacy image origins remain supported temporarily to avoid breaking links.
- Validate login, role/tenant isolation, membership, documents, newsletters,
  existing articles, matches, video and integrations in a separate preview.
  Match row counts and samples / object checksums. Test declined, missing and
  wrong-role cases. Make sure production captcha accepts only real configured
  domains (no staging test-token bypass).
- Keep the old deployment and a verified rollback mapping until all checks pass.
  Do not delete any source data to save money.

This branch is code only; it is not evidence of database or object migration.

## Validation of this candidate (2026-12-28)

- 43/43 frontend unit tests passed, including three synthetic direct-AI adapter tests.
- Vite build passed with dummy local test configuration. No production endpoint
  was contacted by these tests.
- The existing schema replay stops at drizzle/migrations/0026_page_visit_stats.sql
  because the creation of public.page_visits is absent from the archived migration
  history. Do not invent the schema. Verify from the complete production dump.
  This is a cutover blocker.
