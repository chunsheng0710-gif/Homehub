BEGIN;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
INSERT INTO auth.users(id,email) VALUES
('94000000-0000-4000-8000-000000000001','consumer@example.test'),
('94000000-0000-4000-8000-000000000002','agent@example.test'),
('94000000-0000-4000-8000-000000000003','other@example.test'),
('94000000-0000-4000-8000-000000000004','founder@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('94000000-0000-4000-8000-000000000004');
INSERT INTO public.user_roles(user_id,role) VALUES
('94000000-0000-4000-8000-000000000002','agent'),
('94000000-0000-4000-8000-000000000003','admin');
INSERT INTO public.agent_applications(user_id,status) VALUES('94000000-0000-4000-8000-000000000002','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES('94000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
VALUES('94000000-0000-4000-8000-000000000005','94000000-0000-4000-8000-000000000002','CI report','sale','apartment','台中市','西屯區','合成路',1000000,30);
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('94000000-0000-4000-8000-000000000005','synthetic private address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('94000000-0000-4000-8000-000000000005',true);
DO $test$ BEGIN
 BEGIN PERFORM public.create_listing_report(auth.uid(),'94000000-0000-4000-8000-000000000005','listing','other','synthetic self report'); RAISE EXCEPTION 'Self report accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE listing uuid:='94000000-0000-4000-8000-000000000005'; item uuid; BEGIN
 item:=public.create_listing_report(auth.uid(),listing,'listing','misleading','synthetic report detail');
 PERFORM set_config('test.report_id',item::text,true);
 BEGIN PERFORM public.create_listing_report(auth.uid(),listing,'listing','other','synthetic duplicate'); RAISE EXCEPTION 'Duplicate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF jsonb_array_length(public.my_listing_reports(auth.uid())->'reports')<>1 THEN RAISE EXCEPTION 'Reporter lookup failed'; END IF;
 BEGIN PERFORM public.review_listing_report(auth.uid(),item,'open','reviewing','forged review'); RAISE EXCEPTION 'Member review allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF jsonb_array_length(public.my_listing_reports(auth.uid())->'reports')<>0 THEN RAISE EXCEPTION 'Agent report leak'; END IF;
 BEGIN PERFORM detail FROM public.listing_reports; RAISE EXCEPTION 'Direct report read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000003',true);
DO $test$ BEGIN
 BEGIN PERFORM public.founder_listing_reports(auth.uid(),'open'); RAISE EXCEPTION 'Admin report queue leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000004',true);
DO $test$ DECLARE item uuid:=current_setting('test.report_id')::uuid; result jsonb; BEGIN
 result:=public.founder_listing_reports(auth.uid(),'open');
 IF jsonb_array_length(result->'reports')<>1 OR (result->'reports'->0) ? 'reporter_id' THEN RAISE EXCEPTION 'Report projection mismatch'; END IF;
 PERFORM public.review_listing_report(auth.uid(),item,'open','reviewing','synthetic review');
 BEGIN PERFORM public.review_listing_report(auth.uid(),item,'open','dismissed','stale'); RAISE EXCEPTION 'Stale review accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.review_listing_report(auth.uid(),item,'reviewing','resolved','synthetic resolution');
 result:=public.founder_listing_reports(auth.uid(),'resolved');
 IF jsonb_array_length(result->'reports'->0->'audit')<>2 THEN RAISE EXCEPTION 'Report audit mismatch'; END IF;
 IF NOT public.listing_is_visible('94000000-0000-4000-8000-000000000005') THEN RAISE EXCEPTION 'Automatic sanction'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000001',true);
DO $test$ BEGIN
 IF public.my_listing_reports(auth.uid())->'reports'->0->>'status' IS DISTINCT FROM 'resolved' THEN RAISE EXCEPTION 'Report status missing'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM public.my_listing_reports(NULL); RAISE EXCEPTION 'Anonymous report access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
DO $test$ BEGIN RAISE NOTICE 'PASS: reports owner isolation, founder review, audit and no automatic sanction'; END $test$;
ROLLBACK;
