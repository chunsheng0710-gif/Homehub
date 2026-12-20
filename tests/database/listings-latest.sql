BEGIN;
INSERT INTO auth.users(id,email) VALUES
('30000000-0000-0000-0000-000000000001','owner@example.test'),
('30000000-0000-0000-0000-000000000002','other@example.test'),
('30000000-0000-0000-0000-000000000003','consumer@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('30000000-0000-0000-0000-000000000001','agent'),
('30000000-0000-0000-0000-000000000002','agent');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
('30000000-0000-0000-0000-000000000001', 'approved','CI Synthetic Brokerage'),
('30000000-0000-0000-0000-000000000002', 'approved','CI Synthetic Brokerage');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES
('30000000-0000-0000-0000-000000000001',1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',true);
SELECT public.save_listing_draft(NULL,jsonb_build_object('title','Synthetic '||n,'transaction_type','sale','property_type','apartment','city','Taichung','district','West','street_label','Example road','price_twd',1000000,'area_ping',20,'bedrooms',0,'living_rooms',0,'bathrooms',0,'has_parking',false,'description',''),'Synthetic private address') FROM generate_series(1,16) n;
DO $test$ DECLARE item record; n integer:=0; BEGIN
 FOR item IN SELECT id FROM public.property_listings ORDER BY title LOOP
  n:=n+1;
  IF n<=15 THEN PERFORM public.set_listing_publication(item.id,true);
  ELSE
   BEGIN PERFORM public.set_listing_publication(item.id,true); RAISE EXCEPTION 'quota bypass'; EXCEPTION WHEN check_violation THEN NULL; END;
  END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.property_listings WHERE status='published')<>15 THEN RAISE EXCEPTION 'wrong quota'; END IF;
 BEGIN UPDATE public.property_listings SET status='published'; RAISE EXCEPTION 'direct publish allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.property_listings SET agent_id='30000000-0000-0000-0000-000000000002'; RAISE EXCEPTION 'owner change allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 SELECT id INTO item FROM public.property_listings WHERE status='published' LIMIT 1;
 PERFORM public.set_listing_publication(item.id,false);
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=item.id) THEN RAISE EXCEPTION 'unlisted detail visible'; END IF;
 RAISE NOTICE 'PASS: unlisted detail hidden even from owner';
 PERFORM public.set_listing_publication((SELECT id FROM public.property_listings WHERE status='draft' LIMIT 1),true);
 IF (SELECT count(*) FROM public.property_listings WHERE status='published')<>15 THEN RAISE EXCEPTION 'slot reuse failed'; END IF;
 IF (SELECT count(*) FROM public.public_property_listings)<>15 THEN RAISE EXCEPTION 'owner sees private rows via public view'; END IF;
 RAISE NOTICE 'PASS: public projection excludes owner private rows'; 
 RAISE NOTICE 'PASS: quota 15, direct publication denied, immutable owner and slot reuse';
END $test$;
SELECT set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000002',true);
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.property_listings)<>15 THEN RAISE EXCEPTION 'private listing leak'; END IF;
 IF EXISTS(SELECT 1 FROM public.property_listing_addresses) THEN RAISE EXCEPTION 'private address leak'; END IF;
 BEGIN PERFORM public.set_listing_publication((SELECT id FROM public.property_listings LIMIT 1),false); RAISE EXCEPTION 'foreign unpublish allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.save_listing_draft(NULL,'{"title":"Other draft","transaction_type":"rent","property_type":"studio","city":"Taichung","district":"West","street_label":"Example road","price_twd":10000,"area_ping":10,"bedrooms":0,"living_rooms":0,"bathrooms":0,"has_parking":false,"description":""}','Other private address');
 BEGIN PERFORM public.set_listing_publication((SELECT id FROM public.property_listings WHERE agent_id=auth.uid()),true); RAISE EXCEPTION 'no entitlement publication allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: cross-owner isolation and missing entitlement';
END $test$;
SELECT set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000003',true);
DO $test$ BEGIN
 BEGIN INSERT INTO public.property_listings(agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
 VALUES(auth.uid(),'Forbidden','sale','apartment','Taichung','West','Example road',1,1); RAISE EXCEPTION 'consumer insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.property_listings)<>15 THEN RAISE EXCEPTION 'public visibility incorrect'; END IF;
 BEGIN PERFORM exact_address FROM public.property_listing_addresses; RAISE EXCEPTION 'anonymous address allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM public.public_property_listings)<>15 THEN RAISE EXCEPTION 'public projection count'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='public_property_listings' AND column_name IN ('agent_id','exact_address','status')) THEN RAISE EXCEPTION 'private projection column'; END IF;
 RAISE NOTICE 'PASS: anonymous public projection and field allowlist';
 RAISE NOTICE 'PASS: anonymous public listings only';
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='30000000-0000-0000-0000-000000000001';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.property_listings) THEN RAISE EXCEPTION 'suspended agent public listing leak'; END IF;
 IF EXISTS(SELECT 1 FROM public.public_property_listings) THEN RAISE EXCEPTION 'suspended listing in projection'; END IF;
 RAISE NOTICE 'PASS: suspended owner listings hidden';
END $test$;
ROLLBACK;
