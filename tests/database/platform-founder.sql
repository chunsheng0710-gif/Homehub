BEGIN;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
INSERT INTO auth.users(id,email) VALUES
('80000000-0000-4000-8000-000000000001','founder@example.test'),
('80000000-0000-4000-8000-000000000002','admin@example.test'),
('80000000-0000-4000-8000-000000000003','member@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES('80000000-0000-4000-8000-000000000002','admin');
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.platform_founder) THEN RAISE EXCEPTION 'Unexpected automatic founder'; END IF;
END $test$;
INSERT INTO public.platform_founder(user_id) VALUES('80000000-0000-4000-8000-000000000001');
INSERT INTO public.agent_applications(user_id,brokerage_name,contact_email,contact_phone)
VALUES('80000000-0000-4000-8000-000000000003','CI Brokerage','private@example.test','0900000000');
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
VALUES('89000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000003','CI Operations','sale','apartment','台中市','西屯區','合成路',1000000,30);
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('89000000-0000-4000-8000-000000000001','synthetic private address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $test$ DECLARE target uuid:='80000000-0000-4000-8000-000000000003'; item uuid:='89000000-0000-4000-8000-000000000001'; BEGIN
 IF public.current_platform_founder() OR NOT public.founder_requires_mfa() THEN RAISE EXCEPTION 'AAL1 founder gate failed'; END IF;
 BEGIN PERFORM public.platform_founder_overview(auth.uid()); RAISE EXCEPTION 'AAL1 overview allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_members(auth.uid(),'CI'); RAISE EXCEPTION 'AAL1 directory allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_operations(auth.uid(),'CI'); RAISE EXCEPTION 'AAL1 operations allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.manage_platform_admin(auth.uid(),target,true,'test'); RAISE EXCEPTION 'AAL1 admin grant allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.set_founder_member_status(auth.uid(),target,'active','suspended','test'); RAISE EXCEPTION 'AAL1 suspension allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.set_founder_listing_block(auth.uid(),item,true,'test'); RAISE EXCEPTION 'AAL1 moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.founder_listing_reports(auth.uid(),'open'); RAISE EXCEPTION 'AAL1 report read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.review_listing_report(auth.uid(),item,'open','reviewing','test'); RAISE EXCEPTION 'AAL1 report review allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_listing_plan(auth.uid(),'ci-mfa','CI plan','test'); RAISE EXCEPTION 'AAL1 billing allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.listing_plans) THEN RAISE EXCEPTION 'AAL1 billing read allowed'; END IF;
END $test$;
SELECT set_config('request.jwt.claims','{}',true);
DO $test$ BEGIN
 IF public.current_platform_founder() OR NOT public.founder_requires_mfa() THEN RAISE EXCEPTION 'Missing AAL claim bypass'; END IF;
END $test$;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $test$ BEGIN
 IF NOT public.current_platform_founder() OR public.founder_requires_mfa() THEN RAISE EXCEPTION 'AAL2 founder rejected'; END IF;
 RAISE NOTICE 'PASS: founder AAL1 and missing claim denied; AAL2 required for privileged operations';
END $test$;
SELECT set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF public.current_platform_founder() THEN RAISE EXCEPTION 'Admin became founder'; END IF;
 BEGIN PERFORM public.manage_platform_admin(auth.uid(),'80000000-0000-4000-8000-000000000003',true,'test'); RAISE EXCEPTION 'Admin escalation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.platform_founder_overview(auth.uid()); RAISE EXCEPTION 'Admin overview leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.platform_founder(user_id) VALUES(auth.uid()); RAISE EXCEPTION 'Direct founder assignment'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_members(auth.uid(),'member'); RAISE EXCEPTION 'Admin member directory leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_members('80000000-0000-4000-8000-000000000001','member'); RAISE EXCEPTION 'Forged directory owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.set_founder_member_status(auth.uid(),'80000000-0000-4000-8000-000000000003','active','suspended','test'); RAISE EXCEPTION 'Admin suspended member'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_operations(auth.uid(),'CI'); RAISE EXCEPTION 'Admin operations leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_operations('80000000-0000-4000-8000-000000000001','CI'); RAISE EXCEPTION 'Forged operations owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: ordinary admin cannot obtain founder authority';
END $test$;
SELECT set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE target uuid:='80000000-0000-4000-8000-000000000003'; summary jsonb; BEGIN
 IF NOT public.current_platform_founder() THEN RAISE EXCEPTION 'Founder not recognized'; END IF;
 summary:=public.search_founder_operations(auth.uid(),target::text);
 IF jsonb_array_length(summary->'agents')<>1 OR jsonb_array_length(summary->'listings')<>1 THEN RAISE EXCEPTION 'Operations lookup failed'; END IF;
 IF summary->'agents'->0->>'qualification' IS DISTINCT FROM 'pending' OR summary->'listings'->0->>'visible' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Operations state mismatch'; END IF;
 IF (summary->'agents'->0) ?| ARRAY['email','contact_email','contact_phone','credential_number'] OR (summary->'listings'->0) ?| ARRAY['exact_address','street_label','description'] THEN RAISE EXCEPTION 'Operations privacy leak'; END IF;
 BEGIN PERFORM public.search_founder_operations(auth.uid(),' '); RAISE EXCEPTION 'Empty operations search'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF NOT public.manage_platform_admin(auth.uid(),target,true,'synthetic grant') THEN RAISE EXCEPTION 'Grant failed'; END IF;
 IF public.manage_platform_admin(auth.uid(),target,true,'duplicate') THEN RAISE EXCEPTION 'Duplicate grant'; END IF;
 IF NOT public.manage_platform_admin(auth.uid(),target,false,'synthetic revoke') THEN RAISE EXCEPTION 'Revoke failed'; END IF;
 summary:=public.search_founder_members(auth.uid(),target::text);
 IF jsonb_array_length(summary->'members')<>1 OR summary->'members'->0->>'id' IS DISTINCT FROM target::text THEN RAISE EXCEPTION 'Member lookup failed'; END IF;
 IF (summary->'members'->0) ? 'email' THEN RAISE EXCEPTION 'Directory email leak'; END IF;
 BEGIN PERFORM public.search_founder_members(auth.uid(),' '); RAISE EXCEPTION 'Empty search'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 summary:=public.platform_founder_overview(auth.uid());
 IF jsonb_array_length(summary->'audit')<>2 THEN RAISE EXCEPTION 'Missing audit'; END IF;
 BEGIN PERFORM public.manage_platform_admin(target,target,true,'forged'); RAISE EXCEPTION 'Forged actor'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.manage_platform_admin(auth.uid(),auth.uid(),false,'self'); RAISE EXCEPTION 'Self change'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN DELETE FROM public.platform_admin_audit; RAISE EXCEPTION 'Audit deletion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT public.set_founder_member_status(auth.uid(),target,'active','suspended','synthetic suspension') THEN RAISE EXCEPTION 'Suspension failed'; END IF;
 summary:=public.search_founder_members(auth.uid(),target::text);
 IF summary->'members'->0->>'status' IS DISTINCT FROM 'suspended' THEN RAISE EXCEPTION 'Status not updated'; END IF;
 BEGIN PERFORM public.set_founder_member_status(auth.uid(),target,'active','suspended','stale'); RAISE EXCEPTION 'Stale change accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM public.set_founder_member_status(auth.uid(),auth.uid(),'active','suspended','self'); RAISE EXCEPTION 'Founder self suspension'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF NOT public.set_founder_member_status(auth.uid(),target,'suspended','active','synthetic restoration') THEN RAISE EXCEPTION 'Restoration failed'; END IF;
 summary:=public.platform_founder_overview(auth.uid());
 IF jsonb_array_length(summary->'audit')<>4 THEN RAISE EXCEPTION 'Status audit mismatch'; END IF;
 RAISE NOTICE 'PASS: founder grant/revoke, audit, identity binding and self protection';
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='80000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $test$ BEGIN
 IF public.current_platform_founder() THEN RAISE EXCEPTION 'Suspended founder active'; END IF;
 BEGIN PERFORM public.platform_founder_overview(auth.uid()); RAISE EXCEPTION 'Suspended overview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_members(auth.uid(),'member'); RAISE EXCEPTION 'Suspended directory leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_operations(auth.uid(),'CI'); RAISE EXCEPTION 'Suspended operations leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended founder denied';
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM public.current_platform_founder(); RAISE EXCEPTION 'Anonymous founder access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous founder denied';
END $test$;
ROLLBACK;
