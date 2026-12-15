# Phase 2.2 security candidate

Historical migrations unchanged. New migration must be validated on isolated PostgreSQL before any real deployment. CI uses synthetic auth.uid() and users, not a production Supabase project. Suspended users can read their own profile status only. Resubmission is RPC-only; UI and generated RPC types are deferred. Historical review records are not rewritten. Full Supabase Auth integration and concurrency tests remain pending.
