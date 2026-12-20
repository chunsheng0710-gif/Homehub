# Phase 5.7 — HEIF runtime and locked Storage acceptance

Candidate based on 90f747a0. Build installs pinned binary Pillow 13.0.0 and pillow-heif 1.9.0; full 12 MP synthetic GPS HEIC probe exercises both codecs and sizes, startup repeats four smaller conversions. Child peak RSS and elapsed time are measured, not a guarantee of Render instance capacity. The decoder remains behind the unconditional application gate. Database migration 0024 is unchanged.

Disposable Storage workflow uses actual HEIC-derived WebP bytes, real temporary Auth identities, private objects and the public handler. Both reservation RPCs must fail for all API roles. Pending fixture rows are seeded only in the isolated PostgreSQL container, without restoring grants. Tests include actual first-object rollback after injected second-write failure and existing stale recovery, visibility, delete and privacy checks.

Not release approval: CI results pending, real device fixtures, HEIF codec variants, host memory and startup acceptance still required. No production deployment or database changes.
