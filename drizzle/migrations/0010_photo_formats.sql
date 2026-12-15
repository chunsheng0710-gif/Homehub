-- Format-aware paths; existing JPEG records remain valid.
ALTER TABLE public.listing_photos ADD COLUMN mime_type text NOT NULL DEFAULT 'image/jpeg';
ALTER TABLE public.listing_photos ADD CONSTRAINT listing_photo_mime CHECK(mime_type IN ('image/jpeg','image/webp'));
ALTER TABLE public.listing_photos DROP CONSTRAINT listing_photos_check;
ALTER TABLE public.listing_photos DROP CONSTRAINT listing_photos_check1;
ALTER TABLE public.listing_photos ADD CONSTRAINT listing_photo_main_path CHECK(object_path=listing_id::text||'/'||id::text||CASE WHEN mime_type='image/webp' THEN '.webp' ELSE '.jpg' END);
ALTER TABLE public.listing_photos ADD CONSTRAINT listing_photo_thumb_path CHECK(thumbnail_path IS NULL OR thumbnail_path=listing_id::text||'/'||id::text||'-thumb'||CASE WHEN mime_type='image/webp' THEN '.webp' ELSE '.jpg' END);
CREATE FUNCTION public.reserve_listing_photo_format(_listing uuid,_mime text)
RETURNS public.listing_photos LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $reserve$
DECLARE p public.listing_photos; ext text;
BEGIN
 IF _mime IS NULL OR _mime NOT IN ('image/jpeg','image/webp') THEN RAISE EXCEPTION 'Invalid photo format' USING ERRCODE='22023'; END IF;
 p:=public.reserve_listing_photo(_listing);
 ext:=CASE WHEN _mime='image/webp' THEN '.webp' ELSE '.jpg' END;
 UPDATE public.listing_photos SET mime_type=_mime,object_path=_listing::text||'/'||p.id::text||ext,thumbnail_path=_listing::text||'/'||p.id::text||'-thumb'||ext WHERE id=p.id RETURNING * INTO p;
 RETURN p;
END $reserve$;
REVOKE ALL ON FUNCTION public.reserve_listing_photo_format(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_listing_photo_format(uuid,text) TO authenticated;
