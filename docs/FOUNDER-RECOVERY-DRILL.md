# Isolated founder recovery drill

Runs only on ci/founder-recovery, using a fresh local Supabase stack on GitHub's disposable runner. No hosted project link, production user, production key or migration deployment. Existing repository migrations are applied locally. Test credentials generated at runtime, no secret output.

Actual Auth API factor enrollment, challenge, verification, administrator factor deletion and refresh denial are exercised. The drill removes the disposable founder assignment before revocation and restores it only after captured old access JWTs expire and two new factors are verified. Production incident identity checks remain a human-controlled step; email alone is insufficient. The test's 120-second JWT lifetime is local only; use the real maximum token lifetime and clock skew in an actual incident. A successful drill is not authorization to grant a real founder role. No production security rule is relaxed.

Recovery requires explicit global Auth sign-out, verification of refresh-token rejection, password rotation, and a conservative JWT expiry/clock-skew wait before restoring the disposable founder assignment. Deleting MFA factors alone is not treated as sufficient revocation.
