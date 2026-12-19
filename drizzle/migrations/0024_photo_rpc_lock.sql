-- Phase 5.3 database release lock. Apply only through authorized production migration procedure.
-- Fail closed at the database boundary while the upload release gate is closed.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.reserve_listing_photo(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.reserve_listing_photo_format(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;

-- Recovery uses the Storage API to remove bytes first. Never DELETE storage.objects here.
-- Require a current claim and absence of both object metadata rows before releasing quota.
CREATE OR REPLACE FUNCTION public.finish_listing_photo_recovery(_photo uuid,_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $recover$
BEGIN
 DELETE FROM public.listing_photos p
 WHERE p.id=_photo AND p.recovery_token=_token AND NOT p.ready
 AND p.recovery_claimed_at>=clock_timestamp()-interval '1 hour'
 AND NOT EXISTS (
  SELECT 1 FROM storage.objects o WHERE o.bucket_id='listing-photos'
   AND (o.name=p.object_path OR o.name=p.thumbnail_path)
 );
 RETURN FOUND;
END $recover$;
REVOKE ALL ON FUNCTION public.finish_listing_photo_recovery(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finish_listing_photo_recovery(uuid,uuid) TO service_role;
COMMIT;
