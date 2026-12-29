-- Candidate only. Install transactionally after isolated acceptance.
-- Roll back after disabling uploads and draining requests:
-- DROP FUNCTION public.listing_photo_service_v1(uuid,uuid,text,uuid);
CREATE FUNCTION public.listing_photo_service_v1(_owner uuid,_listing uuid,_mime text,_finish uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $photo$
DECLARE
  p public.listing_photos;
  slot integer;
  base text;
  ext text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='listing-photos'
     AND public IS FALSE AND file_size_limit=3145728
     AND allowed_mime_types @> ARRAY['image/jpeg','image/webp'])
  THEN RAISE EXCEPTION 'Private bucket required'; END IF;
  IF _mime IS NOT NULL THEN
    PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.property_listings l JOIN public.agent_applications a ON a.user_id=l.agent_id
    WHERE l.id=_listing AND l.agent_id=_owner AND l.status IN ('draft','unlisted')
      AND a.status='approved' AND public.is_active_member(_owner) AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_owner AND role='agent')
  ) THEN RAISE EXCEPTION 'Editable listing required' USING ERRCODE='42501'; END IF;
  IF _mime IS NULL AND _finish IS NULL THEN RETURN 'true'::jsonb; END IF;
  IF _mime IS NULL OR _mime NOT IN ('image/jpeg','image/webp') THEN
    RAISE EXCEPTION 'Invalid format' USING ERRCODE='22023';
  END IF;
  IF _finish IS NOT NULL THEN
    UPDATE public.listing_photos t SET ready=true
    WHERE t.id=_finish AND t.listing_id=_listing AND t.mime_type=_mime
      AND NOT t.ready AND t.recovery_token IS NULL
      AND EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='listing-photos' AND name=t.object_path)
      AND EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='listing-photos' AND name=t.thumbnail_path)
    RETURNING * INTO STRICT p;
    RETURN 'true'::jsonb;
  END IF;
  SELECT n INTO slot FROM generate_series(0,29) n WHERE NOT EXISTS(
    SELECT 1 FROM public.listing_photos WHERE listing_id=_listing AND position=n)
    ORDER BY n LIMIT 1;
  IF slot IS NULL THEN RAISE EXCEPTION 'Quota exceeded' USING ERRCODE='23514'; END IF;
  p.id:=gen_random_uuid();
  base:=_listing::text||'/'||p.id::text;
  ext:=CASE WHEN _mime='image/webp' THEN '.webp' ELSE '.jpg' END;
  INSERT INTO public.listing_photos(id,listing_id,object_path,thumbnail_path,position,mime_type)
    VALUES(p.id,_listing,base||ext,base||'-thumb'||ext,slot,_mime) RETURNING * INTO p;
  RETURN jsonb_build_object('id',p.id,'object_path',p.object_path,'thumbnail_path',p.thumbnail_path);
END $photo$;
REVOKE ALL ON FUNCTION public.listing_photo_service_v1(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.listing_photo_service_v1(uuid,uuid,text,uuid) TO service_role;
