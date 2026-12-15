BEGIN;
INSERT INTO auth.users(id,email) VALUES ('60000000-0000-0000-0000-000000000001','recovery@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('60000000-0000-0000-0000-000000000001','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES ('60000000-0000-0000-0000-000000000001','approved');
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping) VALUES ('61000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','Recovery','sale','apartment','Taichung','West','Example road',1000000,20);
INSERT INTO public.listing_photos(id,listing_id,object_path,position,ready,created_at) SELECT x,'61000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001/'||x||'.jpg',n,n=1,CASE WHEN n=2 THEN now() ELSE now()-interval '48 hours' END FROM (VALUES ('62000000-0000-0000-0000-000000000001'::uuid,0),('62000000-0000-0000-0000-000000000002'::uuid,1),('62000000-0000-0000-0000-000000000003'::uuid,2)) v(x,n);
SET LOCAL ROLE authenticated;
DO $test$ BEGIN
 BEGIN PERFORM public.claim_stale_listing_photo('62000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'Unauthorized recovery'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $test$ DECLARE p public.listing_photos; BEGIN
 p:=public.claim_stale_listing_photo('62000000-0000-0000-0000-000000000002'); IF p.id IS NOT NULL THEN RAISE EXCEPTION 'Ready photo claimed'; END IF;
 p:=public.claim_stale_listing_photo('62000000-0000-0000-0000-000000000003'); IF p.id IS NOT NULL THEN RAISE EXCEPTION 'Fresh photo claimed'; END IF;
 p:=public.claim_stale_listing_photo('62000000-0000-0000-0000-000000000001'); IF p.recovery_token IS NULL THEN RAISE EXCEPTION 'No claim'; END IF;
 IF public.finish_listing_photo_recovery(p.id,gen_random_uuid()) THEN RAISE EXCEPTION 'Wrong token accepted'; END IF;
 BEGIN UPDATE public.listing_photos SET ready=true WHERE id=p.id; RAISE EXCEPTION 'Late finish accepted'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 IF NOT public.finish_listing_photo_recovery(p.id,p.recovery_token) THEN RAISE EXCEPTION 'Recovery failed'; END IF;
 RAISE NOTICE 'PASS: stale pending recovery, ready and fresh protection, token validation';
END $test$;
ROLLBACK;
