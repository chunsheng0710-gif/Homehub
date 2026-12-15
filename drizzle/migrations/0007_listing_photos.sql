-- Phase 3.4: private photo storage. Never apply to production before integration verification.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('listing-photos','listing-photos',false,10485760,ARRAY['image/jpeg','image/png','image/webp']);

CREATE TABLE public.listing_photos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE RESTRICT,
 object_path text NOT NULL UNIQUE,
 position integer NOT NULL CHECK(position BETWEEN 0 AND 19),
 ready boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(listing_id,position) DEFERRABLE INITIALLY DEFERRED,
 CHECK(object_path=listing_id::text||'/'||id::text||'.jpg')
);
ALTER TABLE public.listing_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_photos FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.listing_photos TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.listing_photos TO service_role;

CREATE FUNCTION public.can_manage_listing_photos(_listing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $owner$
 SELECT EXISTS(SELECT 1 FROM public.property_listings l
 JOIN public.agent_applications a ON a.user_id=l.agent_id AND a.status='approved'
 WHERE l.id=_listing AND l.agent_id=auth.uid() AND public.has_role(auth.uid(),'agent'))
$owner$;
REVOKE ALL ON FUNCTION public.can_manage_listing_photos(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_listing_photos(uuid) TO authenticated;
CREATE POLICY photo_owner_read ON public.listing_photos FOR SELECT TO authenticated
 USING(public.can_manage_listing_photos(listing_id));
-- Restrictive policies prevent other permissive storage policies from opening this bucket.
CREATE POLICY listing_photo_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(bucket_id<>'listing-photos' OR EXISTS(
 SELECT 1 FROM public.listing_photos p WHERE p.object_path=name AND p.ready
 AND public.can_manage_listing_photos(p.listing_id)));
CREATE POLICY listing_photo_owner_read ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='listing-photos' AND EXISTS(
 SELECT 1 FROM public.listing_photos p WHERE p.object_path=name AND p.ready
 AND public.can_manage_listing_photos(p.listing_id)));
CREATE POLICY listing_photo_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(bucket_id<>'listing-photos');
CREATE POLICY listing_photo_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(bucket_id<>'listing-photos') WITH CHECK(bucket_id<>'listing-photos');
CREATE POLICY listing_photo_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(bucket_id<>'listing-photos');

-- Reserve a slot as authenticated owner. Only service_role can mark ready.
CREATE FUNCTION public.reserve_listing_photo(_listing uuid)
RETURNS public.listing_photos LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $reserve$
DECLARE p public.listing_photos; slot integer;
BEGIN
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 IF NOT public.can_manage_listing_photos(_listing) OR NOT EXISTS(
 SELECT 1 FROM public.property_listings WHERE id=_listing AND status IN ('draft','unlisted'))
 THEN RAISE EXCEPTION 'Editable listing required' USING ERRCODE='42501'; END IF;
 SELECT n INTO slot FROM generate_series(0,19) n WHERE NOT EXISTS(
 SELECT 1 FROM public.listing_photos WHERE listing_id=_listing AND position=n) ORDER BY n LIMIT 1;
 IF slot IS NULL THEN RAISE EXCEPTION 'Photo quota exceeded' USING ERRCODE='23514'; END IF;
 p.id:=gen_random_uuid();
 INSERT INTO public.listing_photos(id,listing_id,object_path,position)
 VALUES(p.id,_listing,_listing::text||'/'||p.id::text||'.jpg',slot) RETURNING * INTO p;
 RETURN p;
END $reserve$;
REVOKE ALL ON FUNCTION public.reserve_listing_photo(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_listing_photo(uuid) TO authenticated;

CREATE FUNCTION public.reorder_listing_photos(_listing uuid,_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $reorder$
BEGIN
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 IF NOT public.can_manage_listing_photos(_listing) OR NOT EXISTS(
 SELECT 1 FROM public.property_listings WHERE id=_listing AND status IN ('draft','unlisted'))
 THEN RAISE EXCEPTION 'Editable listing required' USING ERRCODE='42501'; END IF;
 IF _ids IS NULL OR cardinality(_ids)<>(SELECT count(*) FROM public.listing_photos WHERE listing_id=_listing)
 OR cardinality(_ids)<>(SELECT count(DISTINCT x) FROM unnest(_ids) x)
 OR EXISTS(SELECT 1 FROM unnest(_ids) x WHERE NOT EXISTS(
 SELECT 1 FROM public.listing_photos WHERE id=x AND listing_id=_listing AND ready))
 THEN RAISE EXCEPTION 'Invalid photo order' USING ERRCODE='22023'; END IF;
 UPDATE public.listing_photos p SET position=(x.ordinality-1)::integer
 FROM unnest(_ids) WITH ORDINALITY x(id,ordinality) WHERE p.id=x.id AND p.listing_id=_listing;
END $reorder$;
REVOKE ALL ON FUNCTION public.reorder_listing_photos(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reorder_listing_photos(uuid,uuid[]) TO authenticated;
-- Anonymous reads remain disabled until a server-controlled public image delivery endpoint is implemented.
