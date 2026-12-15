CREATE FUNCTION public.can_read_listing_photo_object(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $read$ SELECT EXISTS(SELECT 1 FROM public.listing_photos p WHERE p.object_path=_path AND p.ready AND public.can_manage_listing_photos(p.listing_id)) $read$;
REVOKE ALL ON FUNCTION public.can_read_listing_photo_object(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_read_listing_photo_object(text) TO anon,authenticated;
DROP POLICY listing_photo_read_guard ON storage.objects;
DROP POLICY listing_photo_owner_read ON storage.objects;
CREATE POLICY listing_photo_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(bucket_id<>'listing-photos' OR public.can_read_listing_photo_object(name));
CREATE POLICY listing_photo_owner_read ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='listing-photos' AND public.can_read_listing_photo_object(name));
