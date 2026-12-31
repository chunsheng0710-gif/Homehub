\set ON_ERROR_STOP on
BEGIN;
\ir plan-candidate.sql
INSERT INTO auth.users(id,email) VALUES
('70000000-0000-4000-8000-000000000001','buyer-a@example.test'),
('70000000-0000-4000-8000-000000000002','buyer-b@example.test'),
('70000000-0000-4000-8000-000000000003','buyer-admin@example.test'),
('70000000-0000-4000-8000-000000000004','buyer-agent@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('70000000-0000-4000-8000-000000000003','admin'),
('70000000-0000-4000-8000-000000000004','agent');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
INSERT INTO public.buyer_plan_documents(user_id,payload) VALUES (auth.uid(),'{"note":"private"}');
DO $test$
DECLARE v uuid;
BEGIN
 SELECT id INTO v FROM public.buyer_plan_documents;
 IF v IS NULL THEN RAISE EXCEPTION 'owner cannot read'; END IF;
 UPDATE public.buyer_plan_documents SET payload='{"note":""}',version=2 WHERE id=v AND version=1;
 IF NOT FOUND OR (SELECT payload->>'note' FROM public.buyer_plan_documents WHERE id=v) <> '' THEN RAISE EXCEPTION 'note deletion failed'; END IF;
 UPDATE public.buyer_plan_documents SET payload='{"note":"stale"}',version=2 WHERE id=v AND version=1;
 IF FOUND THEN RAISE EXCEPTION 'stale version write accepted'; END IF;
 BEGIN
   UPDATE public.buyer_plan_documents SET user_id='70000000-0000-4000-8000-000000000002' WHERE id=v;
   RAISE EXCEPTION 'ownership change allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   INSERT INTO public.buyer_plan_documents(user_id,payload) VALUES('70000000-0000-4000-8000-000000000002','{}');
   RAISE EXCEPTION 'other member insert accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.buyer_plan_documents) THEN RAISE EXCEPTION 'other user leak'; END IF;
 UPDATE public.buyer_plan_documents SET payload='{}',version=3;
 IF FOUND THEN RAISE EXCEPTION 'other write accepted'; END IF;
 DELETE FROM public.buyer_plan_documents;
 IF FOUND THEN RAISE EXCEPTION 'other delete accepted'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);
DO $test$ BEGIN IF EXISTS(SELECT 1 FROM public.buyer_plan_documents) THEN RAISE EXCEPTION 'admin leak'; END IF; END $test$;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000004',true);
DO $test$ BEGIN IF EXISTS(SELECT 1 FROM public.buyer_plan_documents) THEN RAISE EXCEPTION 'agent leak'; END IF; END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM 1 FROM public.buyer_plan_documents; RAISE EXCEPTION 'anon leak';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='70000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.buyer_plan_documents) THEN RAISE EXCEPTION 'suspended read accepted'; END IF;
 BEGIN INSERT INTO public.buyer_plan_documents(user_id,payload) VALUES(auth.uid(),'{}'); RAISE EXCEPTION 'suspended write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='active' WHERE id='70000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
DO $test$ BEGIN
 DELETE FROM public.buyer_plan_documents;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.buyer_plan_documents) THEN RAISE EXCEPTION 'owner deletion failed'; END IF;
 FOR i IN 1..20 LOOP
   INSERT INTO public.buyer_plan_documents(user_id,payload) VALUES(auth.uid(),'{}');
 END LOOP;
 BEGIN INSERT INTO public.buyer_plan_documents(user_id,payload) VALUES(auth.uid(),'{}');
 RAISE EXCEPTION 'quota failed'; EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'plan limit reached' THEN RAISE; END IF;
 END;
END $test$;
RESET ROLE;
ROLLBACK;
\echo PASS: isolated buyer owner, agent, admin, anon, suspended account, stale write, deletion and quota
