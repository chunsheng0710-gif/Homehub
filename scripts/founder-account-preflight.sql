-- Operator-only, read-only preflight. Run against the intended Supabase database
-- as a trusted database owner; never expose as a public RPC or add credentials.
BEGIN READ ONLY;
DO $preflight$
BEGIN
 IF (SELECT count(*) FROM public.platform_founder)<>1 THEN
  RAISE EXCEPTION 'Founder preflight: exactly one assignment required';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public.platform_founder f
  JOIN public.profiles p ON p.id=f.user_id
  JOIN auth.users u ON u.id=f.user_id
  WHERE p.status='active' AND u.email_confirmed_at IS NOT NULL
 ) THEN
  RAISE EXCEPTION 'Founder preflight: active verified account required';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public.platform_founder f
  JOIN auth.mfa_factors m ON m.user_id=f.user_id
  WHERE m.status='verified' AND m.factor_type='totp'
 ) THEN
  RAISE EXCEPTION 'Founder preflight: verified TOTP factor required';
 END IF;
 RAISE NOTICE 'PASS: founder assignment, verified email, active profile, verified TOTP factor';
END $preflight$;
ROLLBACK;
