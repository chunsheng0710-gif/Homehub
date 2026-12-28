-- Disposable CI only. Capture the effective baseline outside the candidate transaction.
CREATE TEMP VIEW release_state AS
SELECT
  (SELECT jsonb_agg(jsonb_build_array(p.oid,pg_get_functiondef(p.oid),p.proacl) ORDER BY p.oid)
   FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
   AND p.proname IN ('set_listing_publication','touch_property_listing','publish_authorized_listing',
     'apply_listing_publication_private','create_viewing_request','my_viewing_inquiries',
     'change_viewing','founder_viewing_overview','release_viewing','cancel_unlisted_viewings',
     'valid_viewing_time','guard_photo_declaration','sync_viewing_slot_reservations')) AS routines,
  (SELECT count(*) FROM auth.users) AS members,
  (SELECT count(*) FROM public.property_listings) AS listings,
  (SELECT count(*) FROM public.listing_inquiries) AS inquiries,
  (SELECT count(*) FROM public.platform_founder) AS founders,
  (SELECT count(*) FROM public.listing_photos) AS photos,
  (SELECT array_agg(oid ORDER BY oid) FROM pg_trigger
   WHERE tgrelid IN ('public.listing_photos'::regclass,'public.property_listings'::regclass,
                     'public.listing_inquiries'::regclass)) AS triggers;
CREATE TEMP TABLE release_before AS SELECT * FROM release_state;

BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
\i drizzle/migrations/0028_viewing_rights.sql
\i tests/database/viewing-rights-applied.sql
ROLLBACK;
DO $check$
BEGIN
  IF EXISTS (SELECT * FROM release_state EXCEPT SELECT * FROM release_before)
    OR to_regclass('public.viewing_appointments') IS NOT NULL
    OR to_regclass('public.viewing_slot_reservations') IS NOT NULL
    OR to_regclass('public.listing_rights_receipts') IS NOT NULL
    OR EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.listing_inquiries'::regclass
               AND conname='listing_inquiries_viewing_participants') THEN
    RAISE EXCEPTION 'Release rehearsal failed to restore baseline';
  END IF;
  RAISE NOTICE 'PASS: clean schema rehearsal, rights and appointment grants, pre-commit rollback';
END $check$;
DROP TABLE release_before;
DROP VIEW release_state;
