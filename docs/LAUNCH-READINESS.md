# HOMEHUB readiness and next development gates
Taichung coverage: expand shared catalog from six to 29 districts, retain original IDs, expose select for Taichung listing entry. Existing non-Taichung free-text entry remains supported. No existing records rewritten.
Before real launch: review city spelling normalization (台/臺), server-side location validation, listing details (parking, management fee, building/land area, energy, facilities, rental terms), inquiry consent and retention, abuse reporting, moderation, admin pagination and search, accessibility and Safari testing. 
Security gates: founder provisioning must use a verified real auth account and trusted database owner transaction, MFA/step-up and recovery tested before granting privilege; never commit passwords or service-role keys. No public self-appointment endpoint. Review private data projections, rate limits, CSRF/session handling, audit retention, backup/restore, incident response, dependency scanning, storage decoder and recovery before launch. Photo gate stays locked. No live billing or deployment. 
Phase 3.9: inquiry workflow with consent, own consumer/assigned agent isolation, state transitions and abuse limits, then UI and tests. Phase 4: only after explicit approval, production payment architecture and financial audit. 

## HTTP cache and response security gate
- Dynamic SSR and server-function responses, redirects, errors and requests with credentials: private/no-store. Preserve existing cache policy only for anonymous fingerprinted static assets.
- Set nosniff and no-referrer at the server boundary. Check actual deployed headers (including CDN behavior) before launch.
- CSP and frame restrictions remain a separate verification gate: test Lovable embedded preview, Supabase authentication, image delivery and production origin before enforcing a policy.
- Unit tests do not replace production CDN checks or MFA, recovery, backup/restore and retention verification.

## Dependency audit and founder provisioning
- The dependency-security workflow checks the locked dependency graph at high/critical severity, including dev dependencies. No advisory is ignored and no dependency is upgraded automatically. Registry errors or failures must be resolved before release.
- Founder provisioning is an operator-only process: independently verify the owner's real auth account, confirm email, enroll TOTP, verify recovery, and use a trusted database-owner transaction for the singleton assignment. Never use a shared password or put credentials, TOTP seeds or recovery data in Git.
- Run scripts/founder-account-preflight.sql with ON_ERROR_STOP enabled against the intended Supabase database after controlled provisioning; it is read-only and outputs no email, account ID or factor secret. A verified factor is not proof of an AAL2 session: DB-level AAL2 enforcement and real login/step-up/recovery testing remain mandatory launch blockers.
- No production account has been provisioned or verified by this change.
