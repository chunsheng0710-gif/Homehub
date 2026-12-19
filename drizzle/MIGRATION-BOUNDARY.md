# Database migration deployment boundary

- The numbered SQL files and repository journal are an inventory. Journal timestamps are monotonic repository sequence metadata, not Supabase deployment timestamps.
- Production uses Supabase migration history as the authority. Read `list_migrations` before applying the exact next reviewed SQL migration. Do not run Drizzle migrate, push, or a bulk SQL replay against the existing production database.
- Read-only inspection on 2026-12-20 Taiwan time found the Supabase migration history through 0023 and neither of the default Drizzle migration history tables. Adding repository journal entries 0023 and 0024 does not apply or mark 0024 as deployed.
- 0024 revokes the photo reservation RPCs while the release gate is closed. It does not enable uploads, remove real files, or schedule recovery. Cleanup must use the Storage API; the recovery finalization RPC requires a current claim and absence of both object metadata rows.
- Require successful functional and database CI at the exact reviewed commit, check production migration history and existing privileges again, and apply only with production deployment authorization. Recheck privileges, recovery definition, private bucket, RLS, and the application upload gate after deployment. Do not seed production test records.
- Existing Drizzle schema snapshots were not regenerated; the journal consistency check is not a Drizzle schema-diff validation.
