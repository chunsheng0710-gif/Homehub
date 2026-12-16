# Independent hosting (staging first)
- Owner-controlled Render and Supabase accounts, no Lovable hosting or editor dependency for this deployment target.
- Independent Vite/Nitro Node build via vite.independent.config.ts. The legacy build remains temporarily available for regression comparisons.
- Render Blueprint uses free web service for staging only, manual deploys, no custom domain until ownership and DNS are verified. No paid services authorized.
- Set the four Supabase URL and publishable-key variables from the same owner-controlled staging project. Never place service-role/secret keys in VITE_ variables or Git. Do not reuse a Lovable-managed backend without confirming ownership and migration rights.
- Apply and verify schema on staging first. Storage buckets, authentication redirects and email confirmation, TOTP enrollment/recovery, private data retention, and backups must be verified separately.
- Photo upload gate remains locked; Cloudflare Images binding is not available on ordinary Node hosting. A verified independent decoder is a release blocker.
- Require green application, database, dependency and independent production-server checks before deployment. Do not assume a dev-server pass is a production-server pass.
- Register custom domain in owner's registrar account only after availability, price, renewal terms and explicit purchase authorization. Connect DNS/TLS after staging works; never claim ownership from a candidate name.
- Render free web services may sleep and are not intended for production. Review uptime and commercial costs before public launch.
