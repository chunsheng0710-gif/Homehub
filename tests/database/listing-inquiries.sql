BEGIN;
INSERT INTO auth.users(id,email) VALUES
('93000000-0000-4000-8000-000000000001','consumer@example.test'),
('93000000-0000-4000-8000-000000000002','agent@example.test'),
('93000000-0000-4000-8000-000000000003','other@example.test'),
('93000000-0000-4000-8000-000000000004','otheragent@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('93000000-0000-4000-8000-000000000002','agent'),
('93000000-0000-4000-8000-000000000004','agent');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
('93000000-0000-4000-8000-000000000002', 'approved','CI Synthetic Brokerage'),
('93000000-0000-4000-8000-000000000004', 'approved','CI Synthetic Brokerage');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES
('93000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,status)
VALUES('93000000-0000-4000-8000-000000000005','93000000-0000-4000-8000-000000000002','CI inquiry','sale','apartment','台中市','西屯區','合成路',1000000,30,'draft');
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('93000000-0000-4000-8000-000000000005','synthetic private address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('93000000-0000-4000-8000-000000000005',true);
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE listing uuid:='93000000-0000-4000-8000-000000000005'; item uuid; result jsonb; BEGIN
 BEGIN PERFORM public.create_listing_inquiry(auth.uid(),listing,'CI message',NULL); RAISE EXCEPTION 'No consent accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 item:=public.create_listing_inquiry(auth.uid(),listing,'CI message','inquiry-v1');
 PERFORM set_config('test.inquiry_id',item::text,true);
 BEGIN PERFORM public.create_listing_inquiry(auth.uid(),listing,'CI duplicate','inquiry-v1'); RAISE EXCEPTION 'Duplicate open inquiry'; EXCEPTION WHEN unique_violation THEN NULL; END;
 result:=public.my_listing_inquiries(auth.uid(),'consumer');
 IF jsonb_array_length(result->'inquiries')<>1 THEN RAISE EXCEPTION 'Consumer lookup failed'; END IF;
 IF (result->'inquiries'->0) ?| ARRAY['consumer_id','agent_id','email','phone'] THEN RAISE EXCEPTION 'Contact data leak'; END IF;
 BEGIN PERFORM public.update_listing_inquiry(auth.uid(),item,'new','read'); RAISE EXCEPTION 'Consumer marked read'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM message FROM public.listing_inquiries; RAISE EXCEPTION 'Direct inquiry read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000003',true);
DO $test$ DECLARE item uuid:=current_setting('test.inquiry_id')::uuid; BEGIN
 IF jsonb_array_length(public.my_listing_inquiries(auth.uid(),'consumer')->'inquiries')<>0 THEN RAISE EXCEPTION 'Foreign consumer leak'; END IF;
 BEGIN PERFORM public.update_listing_inquiry(auth.uid(),item,'new','withdrawn'); RAISE EXCEPTION 'Foreign update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000004',true);
DO $test$ BEGIN
 IF jsonb_array_length(public.my_listing_inquiries(auth.uid(),'agent')->'inquiries')<>0 THEN RAISE EXCEPTION 'Foreign agent leak'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
DO $test$ DECLARE item uuid:=current_setting('test.inquiry_id')::uuid; BEGIN
 IF public.my_listing_inquiries(auth.uid(),'agent')->'inquiries'->0->>'message' IS DISTINCT FROM 'CI message' THEN RAISE EXCEPTION 'Assigned agent lookup failed'; END IF;
 PERFORM public.update_listing_inquiry(auth.uid(),item,'new','read');
 BEGIN PERFORM public.update_listing_inquiry(auth.uid(),item,'new','closed'); RAISE EXCEPTION 'Stale update'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.update_listing_inquiry(auth.uid(),item,'read','closed');
END $test$;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE item uuid:=current_setting('test.inquiry_id')::uuid; listing uuid:='93000000-0000-4000-8000-000000000005'; BEGIN
 PERFORM public.update_listing_inquiry(auth.uid(),item,'closed','withdrawn');
 FOR n IN 1..4 LOOP
  item:=public.create_listing_inquiry(auth.uid(),listing,'CI repeated request','inquiry-v1');
  PERFORM public.update_listing_inquiry(auth.uid(),item,'new','withdrawn');
 END LOOP;
 BEGIN PERFORM public.create_listing_inquiry(auth.uid(),listing,'CI rate limit','inquiry-v1'); RAISE EXCEPTION 'Rate bypass'; EXCEPTION WHEN program_limit_exceeded THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.my_listing_inquiries(auth.uid(),'agent')->'inquiries') e WHERE e->>'message' IS NOT NULL) THEN RAISE EXCEPTION 'Withdrawn message disclosed'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM public.my_listing_inquiries(NULL,'consumer'); RAISE EXCEPTION 'Anonymous inquiry access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
DO $test$ BEGIN RAISE NOTICE 'PASS: inquiry consent, rate limit, isolation, state changes and withdrawal'; END $test$;
ROLLBACK;
