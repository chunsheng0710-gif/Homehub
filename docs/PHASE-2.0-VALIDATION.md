# Phase 2.0 migration acceptance

Source snapshot: f8e0600dca02694ee5f57f30540f2f23ef8bee07.

Status: source migration candidate only, not production ready.

- Original .env intentionally excluded; empty environment template supplied.
- Production Supabase config replaced with a development-only example; do not link production or run migrations.
- Seven original JPEGs unavailable from connector listing; portable references point to public/images. Favicon recovered from source text.
- Original Lovable documents retained as historical source; their statements about bidirectional sync do not establish a connection to this repository.
- Dependency install, build, lint, tests, browser rendering, auth and isolated database integration have not been executed or certified. Run bun install --frozen-lockfile, bun run test, bun run lint, bun run build in an isolated environment; never use production credentials. Verify all seven images, mobile 390px, desktop, login and reset, server-only keys and RLS with synthetic accounts.
- Vite depends on @lovable.dev/vite-tanstack-config; verify standalone compatibility. Drizzle schema and snapshots are empty; do not generate or apply migrations automatically. Review status history bug, suspended-account policy, resubmission grants, cross-user role lookup, and unfinished admin review UI remain release blockers.
- The source robots.txt permits indexing; do not expose test deployment publicly.
