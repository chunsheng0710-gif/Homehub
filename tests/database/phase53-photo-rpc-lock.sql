-- Disposable PostgreSQL only. Original pre-candidate suite still runs unchanged.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('63000000-0000-0000-0000-000000000001','phase53-owner@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
 ('63000000-0000-0000-0000-000000000001','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES
 ('63000000-0000-0000-0000-000000000001','approved');
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
 VALUES ('63000000-0000-0000-0000-000000000002','63000000-0000-0000-0000-000000000001','Photo lock','sale','apartment','Taichung','West','Example road',1000000,20);
DO $test$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(r,'public.reserve_listing_photo(uuid)','EXECUTE')
  OR has_function_privilege(r,'public.reserve_listing_photo_format(uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Reservation RPC still executable by %',r; END IF;
 END LOOP;
END $test$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','63000000-0000-0000-0000-000000000001',true);
DO $test$ BEGIN
 IF NOT public.can_manage_listing_photos('63000000-0000-0000-0000-000000000002') THEN
  RAISE EXCEPTION 'Invalid owner positive control';
 END IF;
 BEGIN
  PERFORM public.reserve_listing_photo('63000000-0000-0000-0000-000000000002');
  RAISE EXCEPTION 'Direct reservation bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.reserve_listing_photo_format('63000000-0000-0000-0000-000000000002','image/webp');
  RAISE EXCEPTION 'Format reservation bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.finish_listing_photo_recovery(gen_random_uuid(),gen_random_uuid());
  RAISE EXCEPTION 'Owner can finalize recovery';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.listing_photos) THEN RAISE EXCEPTION 'Unexpected reservation'; END IF;
 RAISE NOTICE 'PASS: approved owner cannot bypass either locked photo reservation RPC';
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.listing_photos) THEN RAISE EXCEPTION 'Hidden reservation created'; END IF;
END $test$;
-- Seed only synthetic pending and ready rows to exercise existing recovery code.
INSERT INTO public.listing_photos(id,listing_id,object_path,thumbnail_path,position,ready,created_at)
SELECT x,'63000000-0000-0000-0000-000000000002',
 '63000000-0000-0000-0000-000000000002/'||x||'.jpg',
 '63000000-0000-0000-0000-000000000002/'||x||'-thumb.jpg',
 n,n=1,CASE WHEN n=2 THEN now() ELSE now()-interval '48 hours' END
FROM (VALUES ('63000000-0000-0000-0000-000000000003'::uuid,0),
 ('63000000-0000-0000-0000-000000000004'::uuid,1),
 ('63000000-0000-0000-0000-000000000005'::uuid,2),
 ('63000000-0000-0000-0000-000000000006'::uuid,3)) v(x,n);
INSERT INTO storage.objects(bucket_id,name)
 SELECT 'listing-photos',object_path FROM public.listing_photos WHERE position=0
 UNION ALL
 SELECT 'listing-photos',thumbnail_path FROM public.listing_photos WHERE position=0;
SET LOCAL ROLE service_role;
DO $test$ DECLARE p public.listing_photos; q public.listing_photos; BEGIN
 p:=public.claim_stale_listing_photo('63000000-0000-0000-0000-000000000004');
 IF p.id IS NOT NULL THEN RAISE EXCEPTION 'Ready photo claimed'; END IF;
 p:=public.claim_stale_listing_photo('63000000-0000-0000-0000-000000000005');
 IF p.id IS NOT NULL THEN RAISE EXCEPTION 'Fresh pending photo claimed'; END IF;
 p:=public.claim_stale_listing_photo('63000000-0000-0000-0000-000000000003');
 IF p.recovery_token IS NULL THEN RAISE EXCEPTION 'Missing claim'; END IF;
 q:=public.claim_stale_listing_photo(p.id);
 IF q.id IS NOT NULL THEN RAISE EXCEPTION 'Concurrent claim allowed'; END IF;
 IF public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Quota released while both objects exist'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.listing_photos WHERE id=p.id) THEN
  RAISE EXCEPTION 'Pending record lost'; END IF;
 -- CI storage metadata simulation only; production bytes must be removed via Storage API.
 DELETE FROM storage.objects WHERE bucket_id='listing-photos' AND name=p.object_path;
 IF public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Quota released while thumbnail exists'; END IF;
 DELETE FROM storage.objects WHERE bucket_id='listing-photos' AND name=p.thumbnail_path;
 IF public.finish_listing_photo_recovery(p.id,gen_random_uuid()) THEN
  RAISE EXCEPTION 'Wrong token accepted'; END IF;
 IF NOT public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Safe recovery failed'; END IF;
 IF public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Repeat finalization accepted'; END IF;
 p:=public.claim_stale_listing_photo('63000000-0000-0000-0000-000000000006');
 IF p.recovery_token IS NULL THEN RAISE EXCEPTION 'Missing second claim'; END IF;
 UPDATE public.listing_photos SET recovery_claimed_at=clock_timestamp()-interval '2 hours' WHERE id=p.id;
 IF public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Expired claim finalized'; END IF;
 q:=public.claim_stale_listing_photo(p.id);
 IF q.recovery_token IS NULL OR q.recovery_token=p.recovery_token THEN
  RAISE EXCEPTION 'Claim not renewed'; END IF;
 IF public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN
  RAISE EXCEPTION 'Old token accepted'; END IF;
 IF NOT public.finish_listing_photo_recovery(q.id,q.recovery_token) THEN
  RAISE EXCEPTION 'Renewed claim could not finish'; END IF;
 RAISE NOTICE 'PASS: recovery requires absent main and thumbnail, current token, exclusive claim and preserved ready/fresh rows';
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.listing_photos)<>2 THEN RAISE EXCEPTION 'Wrong remaining inventory'; END IF;
END $test$;
ROLLBACK;
