# Phase 3.6 member workspace

Stable Phase 3.5 baseline: 699ec2a471b12213a8c3f8c3e1b51f34316ba932. Website CI #51 and SQL #46 passed, 81 Vitest and six browser groups. No deployment.

Private member tables: favorites, saved searches, recent views. Active self-only RLS even for administrators; no direct inserts or updates. RPCs derive session identity and verify expected owner. Limits chosen for initial free tier: 200 favorites, 30 saved searches, 50 distinct recent views; no background notifications. Hidden listings retain only their IDs/timestamps in private references, not title or address snapshots. Display data must come from public_property_listings. History is opt-in through explicit user action, with delete and clear options. Production migrations, real Auth, Storage and photo decoder remain untouched.
