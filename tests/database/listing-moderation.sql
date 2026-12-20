BEGIN;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
INSERT INTO auth.users(id,email) VALUES
('92000000-0000-4000-8000-000000000001','founder@example.test'),
('92000000-0000-4000-8000-000000000002','agent@example.test'),
('92000000-0000-4000-8000-000000000003','admin@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('92000000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles(user_id,role) VALUES
('92000000-0000-4000-8000-000000000002','agent'),
('92000000-0000-4000-8000-000000000003','admin');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
('92000000-0000-4000-8000-000000000002', 'approved','CI Synthetic Brokerage');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot)
VALUES('92000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
VALUES('92000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000002','CI Moderation','sale','apartment','台中市','西屯區','合成路',1000000,30);
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('92000000-0000-4000-8000-000000000004','synthetic private address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('92000000-0000-4000-8000-000000000004',true);
DO $test$ DECLARE item uuid:='92000000-0000-4000-8000-000000000004'; BEGIN
 BEGIN PERFORM public.set_founder_listing_block(auth.uid(),item,true,'agent'); RAISE EXCEPTION 'Agent moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000003',true);
DO $test$ DECLARE item uuid:='92000000-0000-4000-8000-000000000004'; BEGIN
 BEGIN PERFORM public.set_founder_listing_block(auth.uid(),item,true,'admin'); RAISE EXCEPTION 'Admin moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.set_founder_listing_block('92000000-0000-4000-8000-000000000001',item,true,'spoof'); RAISE EXCEPTION 'Spoof allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE item uuid:='92000000-0000-4000-8000-000000000004'; BEGIN
 IF NOT public.set_founder_listing_block(auth.uid(),item,true,'synthetic violation') THEN RAISE EXCEPTION 'Block failed'; END IF;
 IF public.set_founder_listing_block(auth.uid(),item,true,'duplicate') THEN RAISE EXCEPTION 'Duplicate block'; END IF;
 IF public.listing_is_visible(item) THEN RAISE EXCEPTION 'Blocked listing visible'; END IF;
 IF public.search_founder_operations(auth.uid(),item::text)->'listings'->0->>'blocked' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Block state absent from founder directory'; END IF;
 IF jsonb_array_length(public.search_founder_operations(auth.uid(),item::text)->'listings'->0->'moderation_audit') IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Block audit absent'; END IF;
 BEGIN DELETE FROM public.listing_moderation_blocks; RAISE EXCEPTION 'Direct release allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000002',true);
DO $test$ DECLARE item uuid:='92000000-0000-4000-8000-000000000004'; BEGIN
 BEGIN PERFORM public.set_listing_publication(item,true); RAISE EXCEPTION 'Blocked publication allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT status FROM public.property_listings WHERE id=item) IS DISTINCT FROM 'unlisted'::public.listing_status THEN RAISE EXCEPTION 'Incorrect blocked status'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id='92000000-0000-4000-8000-000000000004') THEN RAISE EXCEPTION 'Public listing leak'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE item uuid:='92000000-0000-4000-8000-000000000004'; BEGIN
 IF NOT public.set_founder_listing_block(auth.uid(),item,false,'synthetic review') THEN RAISE EXCEPTION 'Release failed'; END IF;
 IF public.listing_is_visible(item) THEN RAISE EXCEPTION 'Release auto-published'; END IF;
 IF public.search_founder_operations(auth.uid(),item::text)->'listings'->0->>'blocked' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Release state absent'; END IF;
 IF jsonb_array_length(public.search_founder_operations(auth.uid(),item::text)->'listings'->0->'moderation_audit') IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Release audit absent'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('92000000-0000-4000-8000-000000000004',true);
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.listing_moderation_audit)<>2 THEN RAISE EXCEPTION 'Moderation audit mismatch'; END IF;
 IF NOT public.listing_is_visible('92000000-0000-4000-8000-000000000004') THEN RAISE EXCEPTION 'Eligible republication failed'; END IF;
 RAISE NOTICE 'PASS: founder-only moderation, blocked republication, public isolation, release and audit';
END $test$;
ROLLBACK;
