BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('55000000-0000-0000-0000-000000000001','legal-one@example.test'),
 ('55000000-0000-0000-0000-000000000002','legal-two@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('55000000-0000-0000-0000-000000000001','agent');
INSERT INTO public.agent_applications(user_id,status,brokerage_name,contact_email,contact_phone)
 VALUES('55000000-0000-0000-0000-000000000001','approved','合成經紀有限公司','private@example.test','0912345678');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot)
 VALUES('55000000-0000-0000-0000-000000000001',1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000001',true);
INSERT INTO public.policy_acknowledgements(policy_version) VALUES('beta-draft-2026-12-20-v0.1');
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.policy_acknowledgements)<>1 THEN RAISE EXCEPTION 'receipt missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.policy_acknowledgements WHERE user_id=auth.uid() AND acknowledged_at IS NOT NULL AND document_revision='e52bca2832f35a2a9bb213d4bed1e27e0f71fca6') THEN RAISE EXCEPTION 'receipt provenance'; END IF;
 BEGIN INSERT INTO public.policy_acknowledgements(policy_version) VALUES('unknown'); RAISE EXCEPTION 'unknown version accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.policy_acknowledgements(user_id,policy_version) VALUES('55000000-0000-0000-0000-000000000002','beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'forged user'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.policy_acknowledgements(policy_version,acknowledged_at) VALUES('beta-draft-2026-12-20-v0.1','2000-01-01'); RAISE EXCEPTION 'forged time'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.policy_acknowledgements SET policy_version='other'; RAISE EXCEPTION 'update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.policy_acknowledgements; RAISE EXCEPTION 'delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.policy_acknowledgements(policy_version) VALUES('beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 RAISE NOTICE 'PASS: versioned owner receipt, server time, no forged or modified records';
END $test$;
SELECT public.save_listing_draft(NULL,'{"title":"Synthetic legal test","transaction_type":"sale","property_type":"apartment","city":"Taichung","district":"West","street_label":"Example road","price_twd":1000000,"area_ping":20,"bedrooms":0,"living_rooms":0,"bathrooms":0,"has_parking":false,"description":""}','Synthetic private address');
SELECT public.set_listing_publication((SELECT id FROM public.property_listings WHERE agent_id=auth.uid()),true);
SELECT set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.policy_acknowledgements) THEN RAISE EXCEPTION 'cross account receipt leak'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.public_beta_property_listings WHERE brokerage_name='合成經紀有限公司')<>1 THEN RAISE EXCEPTION 'name missing'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='public_beta_property_listings' AND column_name IN ('agent_id','exact_address','contact_email','contact_phone','credential_number','user_id')) THEN RAISE EXCEPTION 'private column exposed'; END IF;
 BEGIN PERFORM contact_email FROM public.agent_applications; RAISE EXCEPTION 'application leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM public.policy_acknowledgements; RAISE EXCEPTION 'anonymous receipt leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous legal brokerage projection, private fields and receipts denied';
END $test$;
RESET ROLE;
UPDATE public.agent_applications SET brokerage_name='private@example.test' WHERE user_id='55000000-0000-0000-0000-000000000001';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_beta_property_listings) THEN RAISE EXCEPTION 'unsafe name visible'; END IF;
END $test$;
RESET ROLE;
UPDATE public.agent_applications SET brokerage_name='合成經紀有限公司' WHERE user_id='55000000-0000-0000-0000-000000000001';
UPDATE public.profiles SET status='suspended' WHERE id='55000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000001',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.policy_acknowledgements) OR EXISTS(SELECT 1 FROM public.public_beta_property_listings) THEN RAISE EXCEPTION 'suspension visibility leak'; END IF;
 BEGIN INSERT INTO public.policy_acknowledgements(policy_version) VALUES('beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'suspended write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: unsafe brokerage and suspended listing hidden; suspended receipt access denied';
END $test$;
ROLLBACK;
