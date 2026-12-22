BEGIN;
\i drizzle/candidates/nationwide_area_guard.sql
\i drizzle/candidates/agent_pro.sql
INSERT INTO auth.users(id,email) VALUES
('48000000-0000-4000-8000-000000000001','pro-owner@example.test'),
('48000000-0000-4000-8000-000000000002','pro-other@example.test'),
('48000000-0000-4000-8000-000000000003','pro-admin@example.test'),
('48000000-0000-4000-8000-000000000004','pro-founder@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('48000000-0000-4000-8000-000000000004');
INSERT INTO public.user_roles(user_id,role) VALUES
('48000000-0000-4000-8000-000000000001','agent'),
('48000000-0000-4000-8000-000000000002','agent'),
('48000000-0000-4000-8000-000000000003','admin');
INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
('48000000-0000-4000-8000-000000000001','approved','Synthetic brokerage'),
('48000000-0000-4000-8000-000000000002','approved','Synthetic other brokerage');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot)
 VALUES('48000000-0000-4000-8000-000000000001',1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000001',true);
INSERT INTO public.agent_pro_cards(public_name,bio) VALUES('Synthetic agent','Synthetic bio');
SELECT set_config('test.card_id',card_id::text,true) FROM public.agent_pro_cards;
DO $test$ BEGIN
 IF public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL
 THEN RAISE EXCEPTION 'card visible without consent'; END IF;
 UPDATE public.agent_pro_cards SET opted_in=true,show_listings=true;
 IF public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL
 THEN RAISE EXCEPTION 'card visible without independent qualification'; END IF;
 BEGIN
  INSERT INTO agent_pro_private.verified_qualifications(owner_id,valid_until)
   VALUES(auth.uid(),now()+interval '1 year');
  RAISE EXCEPTION 'self verified';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.agent_pro_clients(client_label,needs,consent_confirmed)
  VALUES('Synthetic client','Synthetic needs',true);
 UPDATE public.agent_pro_clients SET stage='contacted',follow_up_on=current_date+1;
 BEGIN
  INSERT INTO public.agent_pro_clients(client_label,consent_confirmed) VALUES('No consent',false);
  RAISE EXCEPTION 'CRM without consent';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.agent_pro_clients SET owner_id='48000000-0000-4000-8000-000000000002';
  RAISE EXCEPTION 'CRM owner transfer';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM public.agent_pro_clients WHERE stage='contacted')<>1
 THEN RAISE EXCEPTION 'CRM update missing'; END IF;
END $test$;
DO $test$
DECLARE f jsonb := '{"title":"Synthetic listing","transaction_type":"sale","property_type":"apartment","city":"台中市","district":"西屯區","street_label":"Example road","price_twd":1000000,"area_ping":20,"bedrooms":0,"living_rooms":0,"bathrooms":0,"has_parking":false,"description":""}'; l uuid;
BEGIN
 l:=public.save_listing_draft(NULL,f,'Synthetic private address');
 PERFORM public.set_listing_publication(l,true);
 PERFORM set_config('test.public_listing',l::text,true);
 PERFORM public.save_listing_draft(NULL,f||'{"title":"Unpublished synthetic"}','Synthetic private address');
END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
DO $test$ BEGIN
 BEGIN
  PERFORM public.set_agent_pro_qualification(auth.uid(),'48000000-0000-4000-8000-000000000001',now()+interval '1 day','Synthetic proof');
  RAISE EXCEPTION 'ordinary admin verified a card';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000004',true);
SELECT set_config('request.jwt.claims','{"aal":"aal1"}',true);
DO $test$ BEGIN
 BEGIN
  PERFORM public.set_agent_pro_qualification(auth.uid(),'48000000-0000-4000-8000-000000000001',now()+interval '1 day','Synthetic proof');
  RAISE EXCEPTION 'password-only founder verified a card';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
SELECT public.set_agent_pro_qualification(auth.uid(),'48000000-0000-4000-8000-000000000001',now()+interval '1 day','Synthetic proof');
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM agent_pro_private.qualification_audit)<>1 THEN RAISE EXCEPTION 'verification audit missing'; END IF;
END $test$;
SET LOCAL ROLE anon;
DO $test$
DECLARE card jsonb:=public.get_agent_pro_card(current_setting('test.card_id')::uuid);
BEGIN
 IF card IS NULL OR card->>'publicName'<>'Synthetic agent' OR card->>'brokerageName'<>'Synthetic brokerage'
 OR jsonb_array_length(card->'listings')<>1
 OR card->'listings'->0->>'id'<>current_setting('test.public_listing')
 OR card ?| ARRAY['owner_id','ownerId','email','contact_phone','credential_number']
 THEN RAISE EXCEPTION 'bad public card projection'; END IF;
 BEGIN PERFORM 1 FROM public.agent_pro_clients; RAISE EXCEPTION 'anonymous CRM read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.agent_pro_cards; RAISE EXCEPTION 'anonymous raw card read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_pro_clients) OR EXISTS(SELECT 1 FROM public.agent_pro_cards)
 THEN RAISE EXCEPTION 'cross-owner read'; END IF;
 UPDATE public.agent_pro_clients SET notes='foreign edit';
 IF FOUND THEN RAISE EXCEPTION 'cross-owner write'; END IF;
 DELETE FROM public.agent_pro_clients;
 IF FOUND THEN RAISE EXCEPTION 'cross-owner deletion'; END IF;
END $test$;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000003',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_pro_clients) OR EXISTS(SELECT 1 FROM public.agent_pro_cards)
 THEN RAISE EXCEPTION 'ordinary admin privacy bypass'; END IF;
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='48000000-0000-4000-8000-000000000001';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'suspended card visible'; END IF;
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='active' WHERE id='48000000-0000-4000-8000-000000000001';
UPDATE agent_pro_private.verified_qualifications SET valid_until=now()-interval '1 second';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'expired card visible'; END IF;
END $test$;
RESET ROLE;
UPDATE agent_pro_private.verified_qualifications SET valid_until=now()+interval '1 day';
UPDATE public.agent_applications SET updated_at=now() WHERE user_id='48000000-0000-4000-8000-000000000001';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'changed application retained verification'; END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000001',true);
UPDATE public.agent_pro_cards SET opted_in=false;
DELETE FROM public.agent_pro_clients;
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_pro_clients) OR public.get_agent_pro_card(current_setting('test.card_id')::uuid) IS NOT NULL
 THEN RAISE EXCEPTION 'consent revocation or deletion failed'; END IF;
END $test$;
RESET ROLE;
ROLLBACK;
\echo PASS: Agent Pro candidate opt-in card, independent qualification expiry, visibility, CRM consent and owner-only access
