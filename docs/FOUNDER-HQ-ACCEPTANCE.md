# Founder HQ production acceptance

Baseline ac093f7a, Render live. Read-only production checks: one founder, one member, no ordinary admins, no applications or listings, no public tables without RLS and no public buckets. Founder RPCs remain MFA guarded. Qualification review intentionally belongs to delegated ordinary administrators; founder authority is not an automatic admin role. Do not grant or change real roles merely to test.

This change adds safe access-error recovery, prevents duplicate in-flight admin writes, resets confirmation on submission and clarifies delegated review. Existing browser/SQL suites cover member search and suspension, operations and listing moderation, admin grants, billing and subscription drafts, and cross-account/AAL1 denial. Live founder browser acceptance requires the founder's own device; isolated CI is not a substitute for that final check. No payment or photo upload unlock, schema change, production test records or permission expansion.
