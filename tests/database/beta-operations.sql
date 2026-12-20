BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('56000000-0000-4000-8000-000000000001','beta-member@example.test'),
 ('56000000-0000-4000-8000-000000000002','beta-agent@example.test'),
 ('56000000-0000-4000-8000-000000000003','beta-founder@example.test'),
 ('56000000-0000-4000-8000-000000000004','beta-admin@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
 ('56000000-0000-4000-8000-000000000002','agent'),('56000000-0000-4000-8000-000000000004','admin');
INSERT INTO public.platform_founder(user_id) VALUES('56000000-0000-4000-8000-000000000003');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES('56000000-0000-4000-8000-000000000002','approved','合成經紀有限公司');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES('56000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
 VALUES('56000000-0000-4000-8000-000000000005','56000000-0000-4000-8000-000000000002','Synthetic listing','sale','apartment','Taichung','West','Test road',1000000,20);
INSERT INTO public.property_listing_addresses(listing_id,exact_address) VALUES('56000000-0000-4000-8000-000000000005','Private fixture address');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('56000000-0000-4000-8000-000000000005',true);
RESET ROLE;
SET LOCAL ROLE anon;
DO $t$ BEGIN
 IF (SELECT brokerage_name FROM public.public_property_listings WHERE id='56000000-0000-4000-8000-000000000005') IS DISTINCT FROM '合成經紀有限公司' OR
 (SELECT brokerage_name FROM public.public_beta_property_listings WHERE id='56000000-0000-4000-8000-000000000005') IS DISTINCT FROM '合成經紀有限公司'
 THEN RAISE EXCEPTION 'missing safe name'; END IF;
 BEGIN PERFORM * FROM public.support_tickets; RAISE EXCEPTION 'anonymous ticket access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_beta_support_ticket(NULL,'support',NULL,'anonymous request'); RAISE EXCEPTION 'anonymous write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
DO $t$ DECLARE saved timestamptz; ticket uuid; BEGIN
 saved:=public.acknowledge_beta_draft(auth.uid(),'beta-draft-2026-12-20-v0.1');
 IF saved IS NULL OR saved IS DISTINCT FROM public.acknowledge_beta_draft(auth.uid(),'beta-draft-2026-12-20-v0.1') THEN RAISE EXCEPTION 'receipt not idempotent'; END IF;
 BEGIN PERFORM public.acknowledge_beta_draft('56000000-0000-4000-8000-000000000002','beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'stale owner accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.policy_acknowledgements(policy_version) VALUES('beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'raw receipt insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.acknowledge_beta_draft(auth.uid(),'unknown'); RAISE EXCEPTION 'unknown version'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 ticket:=public.create_beta_support_ticket(auth.uid(),'report','56000000-0000-4000-8000-000000000005','Synthetic listing report');
 PERFORM set_config('test.support_id',ticket::text,true);
 IF NOT EXISTS(SELECT 1 FROM public.support_tickets WHERE id=ticket AND status='open') THEN RAISE EXCEPTION 'ticket missing'; END IF;
 BEGIN PERFORM public.create_beta_support_ticket('56000000-0000-4000-8000-000000000002','support',NULL,'Stale session attempt'); RAISE EXCEPTION 'forged ticket owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.support_tickets SET status='resolved'; RAISE EXCEPTION 'member direct update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.create_beta_support_ticket(auth.uid(),'appeal',NULL,'Synthetic appeal details');
 PERFORM public.create_beta_support_ticket(auth.uid(),'privacy',NULL,'Synthetic privacy request');
 BEGIN PERFORM public.create_beta_support_ticket(auth.uid(),'support',NULL,'Synthetic fourth request'); RAISE EXCEPTION 'rate limit bypass'; EXCEPTION WHEN program_limit_exceeded THEN NULL; END;
 RAISE NOTICE 'PASS: session-bound versioned receipt and private ticket creation, rate limit, direct write denial';
END $t$;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000004',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.support_tickets) OR EXISTS(SELECT 1 FROM public.policy_acknowledgements) THEN RAISE EXCEPTION 'admin private leak'; END IF;
 BEGIN PERFORM public.resolve_beta_support_ticket(auth.uid(),current_setting('test.support_id')::uuid,'open','resolved','Unauthorized response'); RAISE EXCEPTION 'ordinary admin resolve'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.support_tickets) THEN RAISE EXCEPTION 'password-only founder leak'; END IF;
 BEGIN PERFORM public.resolve_beta_support_ticket(auth.uid(),current_setting('test.support_id')::uuid,'open','resolved','No MFA response'); RAISE EXCEPTION 'password-only founder resolve'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $t$ BEGIN
 IF (SELECT count(*) FROM public.support_tickets)<>3 THEN RAISE EXCEPTION 'founder ticket read failed'; END IF;
 PERFORM public.resolve_beta_support_ticket(auth.uid(),current_setting('test.support_id')::uuid,'open','in_review','Synthetic review');
 BEGIN PERFORM public.resolve_beta_support_ticket(auth.uid(),current_setting('test.support_id')::uuid,'open','resolved','Stale response'); RAISE EXCEPTION 'stale ticket update'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.resolve_beta_support_ticket(auth.uid(),current_setting('test.support_id')::uuid,'in_review','resolved','Synthetic resolution');
 IF (SELECT count(*) FROM public.support_ticket_audit)<>2 THEN RAISE EXCEPTION 'audit missing'; END IF;
 RAISE NOTICE 'PASS: founder MFA-only support handling, stale-state protection and audit';
END $t$;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.support_tickets WHERE id=current_setting('test.support_id')::uuid AND status='resolved' AND response='Synthetic resolution') THEN RAISE EXCEPTION 'member response missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.support_ticket_audit) THEN RAISE EXCEPTION 'audit leak'; END IF;
END $t$;
RESET ROLE;
UPDATE public.agent_applications SET brokerage_name='０９１２-３４５-６７８' WHERE user_id='56000000-0000-4000-8000-000000000002';
SET LOCAL ROLE anon;
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_property_listings) OR EXISTS(SELECT 1 FROM public.public_beta_property_listings)
 OR EXISTS(SELECT 1 FROM public.property_listings) OR public.listing_is_visible('56000000-0000-4000-8000-000000000005')
 OR legal_internal.visible_brokerage_name('56000000-0000-4000-8000-000000000005') IS NOT NULL THEN RAISE EXCEPTION 'legacy public path bypass'; END IF;
 RAISE NOTICE 'PASS: unsafe name hidden across legacy and candidate views, anonymous base RLS and visibility predicate';
END $t$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('56000000-0000-4000-8000-000000000005',false);
DO $t$ BEGIN
 BEGIN PERFORM public.set_listing_publication('56000000-0000-4000-8000-000000000005',true); RAISE EXCEPTION 'unsafe publication accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='56000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.support_tickets) THEN RAISE EXCEPTION 'suspended read'; END IF;
 BEGIN PERFORM public.create_beta_support_ticket(auth.uid(),'support',NULL,'Suspended request'); RAISE EXCEPTION 'suspended write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: publication gate and suspended support restrictions';
END $t$;
ROLLBACK;
