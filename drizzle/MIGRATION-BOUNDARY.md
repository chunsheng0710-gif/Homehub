# Database migration deployment boundary

- The numbered SQL files and repository journal are an inventory. Journal timestamps are monotonic repository sequence metadata, not Supabase deployment timestamps.
- Production uses Supabase migration history as the authority. Read `list_migrations` before applying the exact next reviewed SQL migration. Do not run Drizzle migrate, push, or a bulk SQL replay against the existing production database.
- Read-only inspection on 2026-12-20 Taiwan time found the Supabase migration history through 0023 and neither of the default Drizzle migration history tables. Adding repository journal entries 0023 and 0024 does not apply or mark 0024 as deployed.
- 0024 revokes the photo reservation RPCs while the release gate is closed. It does not enable uploads, remove real files, or schedule recovery. Cleanup must use the Storage API; the recovery finalization RPC requires a current claim and absence of both object metadata rows.
- Require successful functional and database CI at the exact reviewed commit, check production migration history and existing privileges again, and apply only with production deployment authorization. Recheck privileges, recovery definition, private bucket, RLS, and the application upload gate after deployment. Do not seed production test records.
- Existing Drizzle schema snapshots were not regenerated; the journal consistency check is not a Drizzle schema-diff validation.

## Consolidated MVP release candidate (2026-12-22)

- Read-only hosted migration history previously confirmed through 0024. Prepare 0025 (nationwide area guard) and 0026 (Agent Pro) as numbered SQL, with no hosted execution. Reconfirm history before any authorized deployment.
- Apply the exact two migrations in sequence to disposable PostgreSQL and the disposable Supabase stack. The complete security suite must pass after migration, including real Auth/REST/Storage and both photo reservation locks. Do not replay the historical migrations on hosted Supabase.
- 0025 preserves existing records and rejects new invalid area combinations. 0026 grants no founder role, approves no applications, consumes no founding slots, and starts with no verified qualifications or public cards. Do not enable billing or uploads.
- The repository journal is inventory only. No Drizzle push or migration replay against the hosted database. If the release gate fails, retain the existing site and migration history.

## Founder review authorization

- 0027 adds MFA-founder SELECT policies only to the three existing review tables and extends the existing review RPC authorization; all validation, locking, audit and quota logic remains unchanged. No role, review or benefit is seeded. Apply only after exact-commit functional and disposable-database CI succeed and production authorization is confirmed; verify migration history and privileges before deploying the frontend.
