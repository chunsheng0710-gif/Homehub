BEGIN;
-- Catalog-level regression: exposed tables must retain RLS and sensitive tables
-- must not acquire direct client write privileges.
DO $catalog_guard$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity)
 THEN RAISE EXCEPTION 'public table without RLS'; END IF;
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname IN ('user_roles','platform_founder','profiles',
   'listing_inquiries','platform_admin_audit','property_listing_addresses')
  AND (has_table_privilege('authenticated',c.oid,'INSERT')
   OR has_table_privilege('authenticated',c.oid,'UPDATE')
   OR has_table_privilege('authenticated',c.oid,'DELETE')))
 THEN RAISE EXCEPTION 'sensitive table direct write grant'; END IF;
 IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prosecdef
   AND has_function_privilege('anon',p.oid,'EXECUTE')
   AND p.proname NOT IN ('listing_is_visible','can_read_listing_photo_object'))
 THEN RAISE EXCEPTION 'unexpected anonymous privileged RPC'; END IF;
END $catalog_guard$;
INSERT INTO auth.users(id,email) VALUES
('00000000-0000-0000-0000-000000000001','member@example.test'),
('00000000-0000-0000-0000-000000000002','admin@example.test'),
('00000000-0000-0000-0000-000000000003','suspended@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('00000000-0000-0000-0000-000000000002','admin'),('00000000-0000-0000-0000-000000000003','admin');
UPDATE public.profiles SET status='suspended' WHERE id='00000000-0000-0000-0000-000000000003';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
INSERT INTO public.agent_applications(user_id) VALUES(auth.uid());
DO $$ BEGIN
 IF public.has_role('00000000-0000-0000-0000-000000000002','admin') THEN RAISE EXCEPTION 'cross-user role leak'; END IF;
 IF (SELECT count(*) FROM public.profiles) <> 1 THEN RAISE EXCEPTION 'profile leak'; END IF;
 BEGIN PERFORM public.platform_founder_overview(auth.uid()); RAISE EXCEPTION 'member founder overview allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.manage_platform_admin(auth.uid(),'00000000-0000-0000-0000-000000000002',true,'synthetic'); RAISE EXCEPTION 'member admin grant allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.my_listing_inquiries('00000000-0000-0000-0000-000000000002','consumer'); RAISE EXCEPTION 'cross-account inquiry read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.search_founder_members(auth.uid(),'member'); RAISE EXCEPTION 'member founder search allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.agent_applications SET status='approved'; RAISE EXCEPTION 'direct approval allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.review_agent_application((SELECT id FROM public.agent_applications),'approved',NULL); RAISE EXCEPTION 'member approval allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
DO $$ BEGIN
 IF public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'suspended admin retained role'; END IF;
 IF EXISTS(SELECT 1 FROM public.agent_applications) THEN RAISE EXCEPTION 'suspended account read applications'; END IF;
 BEGIN INSERT INTO public.agent_applications(user_id) VALUES(auth.uid()); RAISE EXCEPTION 'suspended insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT public.review_agent_application((SELECT id FROM public.agent_applications),'needs_revision','Please complete details');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.agent_application_reviews WHERE from_status='pending' AND to_status='needs_revision') THEN RAISE EXCEPTION 'incorrect review history'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT public.resubmit_agent_application('Example brokerage','Example branch','TEST-1','agent','TEST-2','member@example.test','000');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.agent_applications WHERE status='pending') THEN RAISE EXCEPTION 'resubmit failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT public.review_agent_application((SELECT id FROM public.agent_applications),'approved',NULL);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.agent_application_reviews WHERE from_status='pending' AND to_status='approved') THEN RAISE EXCEPTION 'approval history incorrect'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id='00000000-0000-0000-0000-000000000001' AND role='agent') THEN RAISE EXCEPTION 'agent role missing'; END IF;
END $$;
-- Phase 5.2: follow the same newly approved account through public listing lifecycle.
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $lifecycle$ DECLARE sale_id uuid; rent_id uuid; payload jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.founding_agent_benefits WHERE user_id=auth.uid()
   AND founding_slot=1 AND ends_at BETWEEN now()+interval '89 days' AND now()+interval '91 days')
 THEN RAISE EXCEPTION 'new agent missing 90-day founding benefit'; END IF;
 payload:='{"title":"Synthetic sale","transaction_type":"sale","property_type":"apartment","city":"台中市","district":"西屯區","street_label":"Example road","price_twd":1000000,"area_ping":20,"bedrooms":2,"living_rooms":1,"bathrooms":1,"has_parking":false,"description":""}';
 sale_id:=public.save_listing_draft(NULL,payload,'Synthetic private address A');
 rent_id:=public.save_listing_draft(NULL,payload||'{"title":"Synthetic rent","transaction_type":"rent","price_twd":20000}','Synthetic private address B');
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id IN (sale_id,rent_id)) THEN RAISE EXCEPTION 'draft public'; END IF;
 PERFORM public.set_listing_publication(sale_id,true);
 PERFORM public.set_listing_publication(rent_id,true);
 PERFORM set_config('test.sale_id',sale_id::text,true);
 PERFORM set_config('test.rent_id',rent_id::text,true);
END $lifecycle$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $lifecycle$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=current_setting('test.sale_id')::uuid AND transaction_type='sale' AND price_twd=1000000)
 OR NOT EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=current_setting('test.rent_id')::uuid AND transaction_type='rent' AND price_twd=20000)
 THEN RAISE EXCEPTION 'new agent public listings missing'; END IF;
 BEGIN PERFORM exact_address FROM public.property_listing_addresses; RAISE EXCEPTION 'anonymous private address'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $lifecycle$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT public.set_listing_publication(current_setting('test.sale_id')::uuid,false);
RESET ROLE;
SET LOCAL ROLE anon;
DO $lifecycle$ BEGIN
 IF EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=current_setting('test.sale_id')::uuid)
 OR NOT EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=current_setting('test.rent_id')::uuid)
 THEN RAISE EXCEPTION 'unpublish lifecycle mismatch'; END IF;
 RAISE NOTICE 'PASS: new agent approval, founding benefit, sale and rent publication, privacy and unpublish';
END $lifecycle$;
RESET ROLE;
-- Fill the remaining founding slots through the actual approval RPC.
INSERT INTO auth.users(id,email)
SELECT ('51000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'capacity-'||n||'@example.test' FROM generate_series(1,30) n;
INSERT INTO public.agent_applications(user_id,brokerage_name,branch_name,brokerage_license_number,credential_type,credential_number,contact_email,contact_phone)
SELECT id,'Synthetic brokerage','Synthetic branch','TEST-'||id::text,'agent','C-'||id::text,email,'0900000000' FROM auth.users WHERE email LIKE 'capacity-%@example.test';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
DO $capacity$ DECLARE item record; BEGIN
 FOR item IN SELECT id FROM public.agent_applications WHERE contact_email LIKE 'capacity-%@example.test' ORDER BY contact_email LOOP
  PERFORM public.review_agent_application(item.id,'approved',NULL);
 END LOOP;
END $capacity$;
RESET ROLE;
DO $capacity$ BEGIN
 IF (SELECT count(*) FROM public.founding_agent_benefits)<>30 OR
    (SELECT count(DISTINCT founding_slot) FROM public.founding_agent_benefits)<>30 OR
    (SELECT max(founding_slot) FROM public.founding_agent_benefits)<>30
 THEN RAISE EXCEPTION 'founding capacity mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM public.founding_agent_benefits WHERE max_concurrent_listings<>15 OR ends_at-starts_at<>interval '90 days')
 THEN RAISE EXCEPTION 'founding term or quota mismatch'; END IF;
 IF (SELECT count(*) FROM public.agent_applications WHERE status='approved')<>31 THEN RAISE EXCEPTION '31st qualification denied'; END IF;
 RAISE NOTICE 'PASS: 31 approvals, exactly 30 founding benefits, 90 days and 15 slots';
END $capacity$;
UPDATE public.founding_agent_benefits SET starts_at=now()-interval '90 days',ends_at=now() WHERE user_id='00000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
DO $expiry$ BEGIN
 BEGIN PERFORM public.set_listing_publication(current_setting('test.sale_id')::uuid,true); RAISE EXCEPTION 'expired benefit allowed publication'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.set_listing_publication(current_setting('test.rent_id')::uuid,false);
 RAISE NOTICE 'PASS: expired benefit denies new publication but permits unpublish';
END $expiry$;
RESET ROLE;
ROLLBACK;
