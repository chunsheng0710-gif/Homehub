BEGIN;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.platform_founder WHERE user_id='96000000-0000-4000-8000-000000000001')<>1
 OR (SELECT count(*) FROM public.listing_moderation_blocks WHERE listing_id='96000000-0000-4000-8000-000000000004')<>1
 OR (SELECT count(*) FROM public.listing_moderation_audit WHERE listing_id='96000000-0000-4000-8000-000000000004')<>1
 OR (SELECT count(*) FROM public.listing_inquiries WHERE message='synthetic backup inquiry')<>1
 OR (SELECT count(*) FROM public.property_listing_addresses WHERE exact_address='synthetic backup private address')<>1
 THEN RAISE EXCEPTION 'Backup restore data mismatch'; END IF;
END $test$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $test$ BEGIN
 IF public.current_platform_founder() THEN RAISE EXCEPTION 'Restored AAL1 bypass'; END IF;
END $test$;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $test$ BEGIN
 IF NOT public.current_platform_founder() THEN RAISE EXCEPTION 'Restored AAL2 denied'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 BEGIN PERFORM public.set_listing_publication('96000000-0000-4000-8000-000000000004',true); RAISE EXCEPTION 'Restored block bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id='96000000-0000-4000-8000-000000000004') THEN RAISE EXCEPTION 'Restored private listing leak'; END IF;
 BEGIN PERFORM exact_address FROM public.property_listing_addresses; RAISE EXCEPTION 'Restored address leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
DO $test$ BEGIN RAISE NOTICE 'PASS: isolated backup restore, data integrity, privileges, MFA and moderation'; END $test$;
ROLLBACK;
