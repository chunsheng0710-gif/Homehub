BEGIN;
INSERT INTO auth.users(id,email) VALUES
('97000000-0000-4000-8000-000000000001','founder-review@example.test'),
('97000000-0000-4000-8000-000000000002','applicant-review@example.test'),
('97000000-0000-4000-8000-000000000003','other-review@example.test'),
('97000000-0000-4000-8000-000000000004','incomplete-review@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('97000000-0000-4000-8000-000000000001');
INSERT INTO public.agent_applications(id,user_id,brokerage_name,branch_name,brokerage_license_number,credential_type,credential_number,contact_email,contact_phone)
VALUES
('97100000-0000-4000-8000-000000000001','97000000-0000-4000-8000-000000000002','CI Broker','Branch','CI-L','agent','CI-C','synthetic@example.test','000'),
('97100000-0000-4000-8000-000000000002','97000000-0000-4000-8000-000000000001','CI Self','Branch','CI-L','agent','CI-C','self@example.test','000'),
('97100000-0000-4000-8000-000000000003','97000000-0000-4000-8000-000000000004',NULL,NULL,NULL,NULL,NULL,NULL,NULL);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','97000000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_applications) THEN RAISE EXCEPTION 'Other user review queue leak'; END IF;
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000001','approved',NULL); RAISE EXCEPTION 'Other user approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','97000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.agent_applications) <> 1 THEN RAISE EXCEPTION 'AAL1 founder queue leak'; END IF;
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000001','approved',NULL); RAISE EXCEPTION 'AAL1 founder approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $test$ BEGIN
 IF public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Founder obtained admin role'; END IF;
 IF (SELECT count(*) FROM public.agent_applications) <> 3 THEN RAISE EXCEPTION 'Founder cannot read review queue'; END IF;
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000002','approved',NULL); RAISE EXCEPTION 'Self review allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000003','approved',NULL); RAISE EXCEPTION 'Incomplete review allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000003','needs_revision',''); RAISE EXCEPTION 'Blank note allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000003','needs_revision','CI missing details');
 PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000001','approved','CI verified');
 BEGIN PERFORM public.review_agent_application('97100000-0000-4000-8000-000000000001','approved',NULL); RAISE EXCEPTION 'Duplicate review allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.agent_application_reviews WHERE reviewer_id=auth.uid()) <> 2 THEN RAISE EXCEPTION 'Missing or duplicate audit'; END IF;
 IF (SELECT count(*) FROM public.founding_agent_benefits WHERE user_id='97000000-0000-4000-8000-000000000002') <> 1 THEN RAISE EXCEPTION 'Missing benefit'; END IF;
 BEGIN UPDATE public.agent_applications SET status='approved' WHERE id='97100000-0000-4000-8000-000000000002'; RAISE EXCEPTION 'Direct update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_application_reviews) OR EXISTS(SELECT 1 FROM public.founding_agent_benefits) THEN RAISE EXCEPTION 'AAL1 stale review or benefit leak'; END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.user_roles WHERE role='agent' AND user_id='97000000-0000-4000-8000-000000000002') <> 1 THEN RAISE EXCEPTION 'Approved role missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE role='admin') THEN RAISE EXCEPTION 'Admin role added'; END IF;
 IF has_function_privilege('anon','public.review_agent_application(uuid,public.agent_application_status,text)','EXECUTE') OR has_function_privilege('service_role','public.review_agent_application(uuid,public.agent_application_status,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected review RPC grant'; END IF;
 RAISE NOTICE 'PASS: AAL2 founder review, AAL1 and other user denial, self review denial, atomic approval, audit and benefit, no admin grant';
END $test$;
ROLLBACK;
