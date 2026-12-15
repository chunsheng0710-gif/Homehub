-- Phase 3.4 optimized variants; additive only.
ALTER TABLE public.listing_photos DROP CONSTRAINT listing_photos_position_check;
ALTER TABLE public.listing_photos ADD CHECK(position BETWEEN 0 AND 29);
ALTER TABLE public.listing_photos ADD COLUMN thumbnail_path text UNIQUE;
ALTER TABLE public.listing_photos ADD CHECK(thumbnail_path IS NULL OR thumbnail_path=listing_id::text||'/'||id::text||'-thumb.jpg');
UPDATE storage.buckets SET file_size_limit=3145728 WHERE id='listing-photos';
CREATE OR REPLACE FUNCTION public.reserve_listing_photo(_listing uuid)
RETURNS public.listing_photos LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $reserve$
DECLARE p public.listing_photos; slot integer;
BEGIN
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 IF NOT public.can_manage_listing_photos(_listing) OR NOT EXISTS(
 SELECT 1 FROM public.property_listings WHERE id=_listing AND status IN ('draft','unlisted'))
 THEN RAISE EXCEPTION 'Editable listing required' USING ERRCODE='42501'; END IF;
 SELECT n INTO slot FROM generate_series(0,29) n WHERE NOT EXISTS(
 SELECT 1 FROM public.listing_photos WHERE listing_id=_listing AND position=n) ORDER BY n LIMIT 1;
 IF slot IS NULL THEN RAISE EXCEPTION 'Photo quota exceeded' USING ERRCODE='23514'; END IF;
 p.id:=gen_random_uuid();
 INSERT INTO public.listing_photos(id,listing_id,object_path,thumbnail_path,position)
 VALUES(p.id,_listing,_listing::text||'/'||p.id::text||'.jpg',_listing::text||'/'||p.id::text||'-thumb.jpg',slot) RETURNING * INTO p;
 RETURN p;
END $reserve$;
CREATE OR REPLACE FUNCTION public.can_read_listing_photo_object(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $read$ SELECT EXISTS(SELECT 1 FROM public.listing_photos p WHERE (p.object_path=_path OR p.thumbnail_path=_path) AND p.ready AND public.can_manage_listing_photos(p.listing_id)) $read$;
-- Prevent publication while an upload or deletion is in progress.
CREATE FUNCTION public.guard_pending_listing_photos() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $guard$ BEGIN
 IF NEW.status='published' AND EXISTS(SELECT 1 FROM public.listing_photos WHERE listing_id=NEW.id AND NOT ready)
 THEN RAISE EXCEPTION 'Photo operation pending' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION public.guard_pending_listing_photos() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER listing_photo_pending_guard BEFORE UPDATE ON public.property_listings FOR EACH ROW EXECUTE FUNCTION public.guard_pending_listing_photos();
CREATE FUNCTION public.begin_listing_photo_delete(_listing uuid,_photo uuid)
RETURNS public.listing_photos LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $delete$
DECLARE p public.listing_photos;
BEGIN
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 IF NOT public.can_manage_listing_photos(_listing) OR NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=_listing AND status IN ('draft','unlisted'))
 THEN RAISE EXCEPTION 'Editable listing required' USING ERRCODE='42501'; END IF;
 UPDATE public.listing_photos SET ready=false WHERE id=_photo AND listing_id=_listing AND ready RETURNING * INTO p;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ready photo unavailable' USING ERRCODE='42501'; END IF;
 RETURN p;
END $delete$;
REVOKE ALL ON FUNCTION public.begin_listing_photo_delete(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.begin_listing_photo_delete(uuid,uuid) TO authenticated;
