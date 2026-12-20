BEGIN;
INSERT INTO auth.users(id,email) VALUES
('70000000-0000-0000-0000-000000000001','workspace-owner@example.test'),
('70000000-0000-0000-0000-000000000002','workspace-other@example.test'),
('70000000-0000-0000-0000-000000000003','workspace-admin@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('70000000-0000-0000-0000-000000000001','agent'),
('70000000-0000-0000-0000-000000000003','admin');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
('70000000-0000-0000-0000-000000000001', 'approved','CI Synthetic Brokerage');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES
('70000000-0000-0000-0000-000000000001',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,status)
VALUES('71000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','Synthetic workspace','sale','apartment','Test city','Test district','Test road',1000000,20,'draft');
INSERT INTO public.property_listing_addresses(listing_id,exact_address) VALUES('71000000-0000-0000-0000-000000000001','Synthetic private address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-0000-0000-000000000001',true);
SELECT public.set_listing_publication('71000000-0000-0000-0000-000000000001',true);
DO $test$
DECLARE u uuid:=auth.uid(); l uuid:='71000000-0000-0000-0000-000000000001';
BEGIN
 PERFORM public.set_member_favorite(u,l,true);
 PERFORM public.set_member_favorite(u,l,true);
 PERFORM public.record_member_view(u,l);
 PERFORM public.record_member_view(u,l);
 PERFORM public.save_member_search(u,'Synthetic search','sale','{"city":"Test city","minPrice":100,"maxPrice":200}');
 IF (SELECT count(*) FROM public.member_favorites)<>1 OR (SELECT count(*) FROM public.member_recent_views)<>1 OR (SELECT count(*) FROM public.member_saved_searches)<>1 THEN RAISE EXCEPTION 'workspace deduplication failed'; END IF;
 BEGIN PERFORM public.save_member_search(u,'Invalid','sale','{"owner_id":"other"}'); RAISE EXCEPTION 'unknown filter accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.save_member_search(u,'Invalid','sale','{"minPrice":200,"maxPrice":100}'); RAISE EXCEPTION 'reversed range accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.set_member_favorite('70000000-0000-0000-0000-000000000002',l,true); RAISE EXCEPTION 'wrong session accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.member_favorites(user_id,listing_id) VALUES(u,l); RAISE EXCEPTION 'direct write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: workspace deduplication, search validation, session binding and direct write denial';
END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-0000-0000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.member_favorites) OR EXISTS(SELECT 1 FROM public.member_recent_views) OR EXISTS(SELECT 1 FROM public.member_saved_searches) THEN RAISE EXCEPTION 'foreign workspace leak'; END IF;
 DELETE FROM public.member_favorites;
 IF FOUND THEN RAISE EXCEPTION 'foreign deletion allowed'; END IF;
 RAISE NOTICE 'PASS: member workspace cross-owner isolation';
END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-0000-0000-000000000003',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.member_favorites) OR EXISTS(SELECT 1 FROM public.member_recent_views) OR EXISTS(SELECT 1 FROM public.member_saved_searches) THEN RAISE EXCEPTION 'admin workspace leak'; END IF;
 RAISE NOTICE 'PASS: administrator cannot read another member workspace';
END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-0000-0000-000000000001',true);
SELECT public.set_listing_publication('71000000-0000-0000-0000-000000000001',false);
DO $test$ DECLARE u uuid:=auth.uid(); l uuid:='71000000-0000-0000-0000-000000000001'; BEGIN
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=l) THEN RAISE EXCEPTION 'unlisted workspace projection visible'; END IF;
 BEGIN PERFORM public.record_member_view(u,l); RAISE EXCEPTION 'hidden view accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.set_member_favorite(u,l,true); RAISE EXCEPTION 'hidden favorite accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.set_member_favorite(u,l,false);
 IF EXISTS(SELECT 1 FROM public.member_favorites) THEN RAISE EXCEPTION 'favorite removal failed'; END IF;
 DELETE FROM public.member_recent_views;
 DELETE FROM public.member_saved_searches;
 RAISE NOTICE 'PASS: hidden listing rejection and private removal';
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM 1 FROM public.member_favorites; RAISE EXCEPTION 'anonymous read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.record_member_view(NULL,NULL); RAISE EXCEPTION 'anonymous RPC accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous workspace denied';
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='70000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-0000-0000-000000000001',true);
DO $test$ BEGIN
 BEGIN PERFORM public.save_member_search(auth.uid(),'Suspended','sale','{}'); RAISE EXCEPTION 'suspended write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended member workspace denied';
END $test$;
ROLLBACK;
