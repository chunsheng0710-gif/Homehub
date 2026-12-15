# Phase 3.5 mobile browser acceptance

The CI job starts Vite and a synthetic read-only PostgREST-style service on loopback. The mock includes 24 sale rows and one rental; control endpoints only mutate in-memory visibility and availability. Browser requests to other origins are aborted. CI supplies fake Supabase credentials and loopback URLs. Playwright is installed separately at a pinned version, without altering the application lockfile. No production data, deployment, paid resource or photo unlock.

Checks: 390x844 Chromium layout, sale/rent classification, sort, 20-row paging, filter sheet, detail, periodic unlisting and direct 404, outage/retry. This is browser emulation, not physical iPhone Safari or real Supabase integration; SQL authorization remains separately tested in PostgreSQL. The browser gate must pass before claiming acceptance.
