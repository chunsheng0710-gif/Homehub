-- Independent adversarial fixtures; no real identities or credentials.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
('10000000-0000-0000-0000-000000000001','a@example.test'),
('10000000-0000-0000-0000-000000000002','b@example.test'),
('10000000-0000-0000-0000-000000000003','admin@example.test'),
('10000000-0000-0000-0000-000000000004','suspended@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('10000000-0000-0000-0000-000000000003','admin'),
('10000000-0000-0000-0000-000000000004','admin');
INSERT INTO public.agent_applications(id,user_id,status) VALUES
('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','needs_revision'),
('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','pending'),
('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','pending'),
('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','needs_revision');
UPDATE public.profiles SET status='suspended' WHERE id='10000000-0000-0000-0000-000000000004';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.agent_applications) <> 1 THEN RAISE EXCEPTION 'cross-user application leak'; END IF;
 IF public.has_role('10000000-0000-0000-0000-000000000003','admin') THEN RAISE EXCEPTION 'cross-user role leak'; END IF;
 BEGIN PERFORM public.is_active_member('10000000-0000-0000-0000-000000000003'); RAISE EXCEPTION 'private helper exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.user_roles(user_id,role) VALUES(auth.uid(),'admin'); RAISE EXCEPTION 'self promotion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.profiles SET status='active'; RAISE EXCEPTION 'profile write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.agent_applications(user_id) VALUES('10000000-0000-0000-0000-000000000002'); RAISE EXCEPTION 'foreign insertion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.resubmit_agent_application(' ','Branch','L','agent','C','a@example.test','000'); RAISE EXCEPTION 'blank details accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.resubmit_agent_application(NULL,'Branch','L','agent','C','a@example.test','000'); RAISE EXCEPTION 'null details accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.resubmit_agent_application('Broker','Branch','L','agent','C','a@example.test','000');
 BEGIN PERFORM public.resubmit_agent_application('Broker','Branch','L','agent','C','a@example.test','000'); RAISE EXCEPTION 'pending resubmit accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: cross-member access, privilege escalation, invalid and repeated resubmission';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status='suspended') THEN RAISE EXCEPTION 'own suspension status missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles) OR EXISTS(SELECT 1 FROM public.agent_applications) OR EXISTS(SELECT 1 FROM public.agent_application_reviews) OR EXISTS(SELECT 1 FROM public.founding_agent_benefits) THEN RAISE EXCEPTION 'suspended data access'; END IF;
 BEGIN PERFORM public.resubmit_agent_application('Broker','Branch','L','agent','C','a@example.test','000'); RAISE EXCEPTION 'suspended resubmit accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000001','approved',NULL); RAISE EXCEPTION 'suspended admin approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended member and admin restrictions';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
DO $$ BEGIN
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000003','rejected','self'); RAISE EXCEPTION 'self review allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000002','approved',NULL); RAISE EXCEPTION 'incomplete approval allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000002','rejected',' '); RAISE EXCEPTION 'blank rejection note accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000001',NULL,NULL); RAISE EXCEPTION 'null status accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000001','approved',NULL);
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000001','approved',NULL); RAISE EXCEPTION 'duplicate approval accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.agent_application_reviews WHERE application_id='20000000-0000-0000-0000-000000000001') <> 1 THEN RAISE EXCEPTION 'duplicate review record'; END IF;
 IF (SELECT count(*) FROM public.founding_agent_benefits WHERE user_id='10000000-0000-0000-0000-000000000001') <> 1 THEN RAISE EXCEPTION 'benefit allocation incorrect'; END IF;
 RAISE NOTICE 'PASS: self review, invalid approval, duplicate review and benefit allocation';
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN
 BEGIN PERFORM public.current_member_active(); RAISE EXCEPTION 'anonymous RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM id FROM public.profiles; RAISE EXCEPTION 'anonymous profile access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous restrictions';
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
DO $privacy$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_application_reviews) THEN RAISE EXCEPTION 'foreign review leak'; END IF;
 IF EXISTS(SELECT 1 FROM public.founding_agent_benefits) THEN RAISE EXCEPTION 'foreign benefit leak'; END IF;
 BEGIN PERFORM public.review_agent_application('20000000-0000-0000-0000-000000000002','rejected','self'); RAISE EXCEPTION 'non-admin review accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: member review history and benefit privacy';
END $privacy$;
ROLLBACK;
