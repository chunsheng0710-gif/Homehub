BEGIN;
INSERT INTO auth.users(id,email) VALUES ('50000000-0000-0000-0000-000000000001','photo-owner@example.test'),('50000000-0000-0000-0000-000000000002','photo-other@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('50000000-0000-0000-0000-000000000001','agent'),('50000000-0000-0000-0000-000000000002','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES ('50000000-0000-0000-0000-000000000001','approved'),('50000000-0000-0000-0000-000000000002','approved');
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping) VALUES ('51000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','Photo test','sale','apartment','Taichung','West','Example road',1000000,20);
-- After the release lock, only the disposable test administrator seeds inventory.
-- No grant is restored, and both owner-facing RPCs must fail closed.
INSERT INTO public.listing_photos(id,listing_id,object_path,thumbnail_path,position,mime_type)
SELECT x,'51000000-0000-0000-0000-000000000001',
 '51000000-0000-0000-0000-000000000001/'||x||ext,
 '51000000-0000-0000-0000-000000000001/'||x||'-thumb'||ext,n,
 CASE WHEN n%2=0 THEN 'image/webp' ELSE 'image/jpeg' END
FROM (SELECT gen_random_uuid() AS x,n,CASE WHEN n%2=0 THEN '.webp' ELSE '.jpg' END AS ext FROM generate_series(0,29) n) s;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','50000000-0000-0000-0000-000000000001',true);
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.listing_photos)<>30 THEN RAISE EXCEPTION 'Owner inventory mismatch'; END IF;
 IF (SELECT count(*) FROM public.listing_photos WHERE mime_type='image/webp' AND object_path LIKE '%.webp' AND thumbnail_path LIKE '%.webp')<>15 THEN RAISE EXCEPTION 'format paths wrong'; END IF;
 BEGIN PERFORM public.reserve_listing_photo_format('51000000-0000-0000-0000-000000000001','image/jpeg'); RAISE EXCEPTION 'format reservation bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.reserve_listing_photo('51000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'reservation bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.listing_photos SET ready=true; RAISE EXCEPTION 'ready bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO storage.objects(bucket_id,name) VALUES('listing-photos','forged.jpg'); RAISE EXCEPTION 'direct upload allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: locked photo RPCs, owner inventory and direct write restrictions after migration';
END $test$;
RESET ROLE;
UPDATE public.listing_photos SET ready=true;
INSERT INTO storage.objects(bucket_id,name) SELECT 'listing-photos',object_path FROM public.listing_photos UNION ALL SELECT 'listing-photos',thumbnail_path FROM public.listing_photos;
SELECT set_config('homehub.test.photo_ids',(SELECT array_agg(id ORDER BY position)::text FROM public.listing_photos),true);
SET LOCAL ROLE authenticated;
DO $test$ DECLARE ids uuid[]; BEGIN
 SELECT array_agg(id ORDER BY position DESC) INTO ids FROM public.listing_photos;
 PERFORM public.reorder_listing_photos('51000000-0000-0000-0000-000000000001',ids);
 IF NOT EXISTS(SELECT 1 FROM public.listing_photos WHERE id=ids[1] AND position=0) THEN RAISE EXCEPTION 'cover failed'; END IF;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='listing-photos')<>60 THEN RAISE EXCEPTION 'owner read failed'; END IF;
 PERFORM public.begin_listing_photo_delete('51000000-0000-0000-0000-000000000001',ids[1]);
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='listing-photos')<>58 THEN RAISE EXCEPTION 'pending delete visible'; END IF;
 RAISE NOTICE 'PASS: owner read, dual variants, cover reorder and pending delete privacy';
END $test$;
SELECT set_config('request.jwt.claim.sub','50000000-0000-0000-0000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.listing_photos) OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='listing-photos') THEN RAISE EXCEPTION 'photo leak'; END IF;
 BEGIN PERFORM public.reserve_listing_photo('51000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'foreign upload allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.reorder_listing_photos('51000000-0000-0000-0000-000000000001',current_setting('homehub.test.photo_ids')::uuid[]); RAISE EXCEPTION 'foreign reorder allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.begin_listing_photo_delete('51000000-0000-0000-0000-000000000001',(current_setting('homehub.test.photo_ids')::uuid[])[1]); RAISE EXCEPTION 'foreign delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: cross-owner photo privacy, reorder and delete restrictions';
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.listing_photos)<>30 OR (SELECT count(*) FROM storage.objects WHERE bucket_id='listing-photos')<>60 THEN RAISE EXCEPTION 'foreign mutation changed photo inventory'; END IF;
END $test$;
SET LOCAL ROLE anon;
-- A restrictive guard must remain closed even with a broad permissive policy.
RESET ROLE;
CREATE POLICY test_broad_read ON storage.objects FOR SELECT TO anon USING(true);
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='listing-photos') THEN RAISE EXCEPTION 'anonymous photo leak'; END IF;
END $test$;
ROLLBACK;
