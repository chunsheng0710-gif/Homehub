-- Recovery is deliberately restricted to an isolated, trusted service worker.
-- A pending reservation may be abandoned only after its upload deadline.
ALTER TABLE public.listing_photos ADD COLUMN recovery_claimed_at timestamptz;
ALTER TABLE public.listing_photos ADD COLUMN recovery_token uuid;
ALTER TABLE public.listing_photos ADD CONSTRAINT photo_recovery_pair CHECK ((recovery_claimed_at IS NULL)=(recovery_token IS NULL));
CREATE FUNCTION public.claim_stale_listing_photo(_photo uuid)
RETURNS public.listing_photos LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $recover$
DECLARE p public.listing_photos; _listing uuid;
BEGIN
 SELECT listing_id INTO _listing FROM public.listing_photos WHERE id=_photo;
 IF _listing IS NULL THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 UPDATE public.listing_photos SET recovery_claimed_at=clock_timestamp(),recovery_token=gen_random_uuid()
 WHERE id=_photo AND NOT ready AND created_at<clock_timestamp()-interval '24 hours'
 AND (recovery_claimed_at IS NULL OR recovery_claimed_at<clock_timestamp()-interval '1 hour')
 RETURNING * INTO p;
 RETURN p;
END $recover$;
REVOKE ALL ON FUNCTION public.claim_stale_listing_photo(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_stale_listing_photo(uuid) TO service_role;
CREATE FUNCTION public.finish_listing_photo_recovery(_photo uuid,_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $recover$
BEGIN
 DELETE FROM public.listing_photos WHERE id=_photo AND recovery_token=_token AND NOT ready;
 RETURN FOUND;
END $recover$;
REVOKE ALL ON FUNCTION public.finish_listing_photo_recovery(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finish_listing_photo_recovery(uuid,uuid) TO service_role;
-- Prevent a late upload from reviving a reservation being cleaned up.
CREATE FUNCTION public.prevent_recovered_photo_ready() RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $guard$ BEGIN
 IF NEW.ready AND OLD.recovery_token IS NOT NULL THEN RAISE EXCEPTION 'Photo recovery claimed' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER prevent_recovered_photo_ready BEFORE UPDATE ON public.listing_photos FOR EACH ROW EXECUTE FUNCTION public.prevent_recovered_photo_ready();
