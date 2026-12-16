BEGIN;
INSERT INTO auth.users(id,email) VALUES
('40000000-0000-0000-0000-000000000001','draft-owner@example.test'),
('40000000-0000-0000-0000-000000000002','draft-other@example.test'),
('40000000-0000-0000-0000-000000000003','draft-consumer@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('40000000-0000-0000-0000-000000000001','agent'),
('40000000-0000-0000-0000-000000000002','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES
('40000000-0000-0000-0000-000000000001','approved'),
('40000000-0000-0000-0000-000000000002','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES
('40000000-0000-0000-0000-000000000001',1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-0000-0000-000000000001',true);
DO $test$
DECLARE
 f jsonb := '{"title":"Synthetic","transaction_type":"sale","property_type":"apartment","city":"Taichung","district":"West","street_label":"Example road","price_twd":1000000,"area_ping":20,"bedrooms":2,"living_rooms":1,"bathrooms":1,"has_parking":false,"description":""}';
 id_saved uuid;
 field_name text;
BEGIN
 id_saved:=public.save_listing_draft(NULL,f,'Synthetic private address');
 IF NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=id_saved AND status='draft' AND agent_id=auth.uid()) THEN RAISE EXCEPTION 'draft missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.property_listing_addresses WHERE listing_id=id_saved AND exact_address='Synthetic private address') THEN RAISE EXCEPTION 'address missing'; END IF;
 BEGIN PERFORM public.save_listing_draft(NULL,f||'{"status":"published"}','Private'); RAISE EXCEPTION 'status injection'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.save_listing_draft(NULL,f||'{"agent_id":"40000000-0000-0000-0000-000000000002"}','Private'); RAISE EXCEPTION 'owner injection'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.save_listing_draft(NULL,f,''); RAISE EXCEPTION 'empty address accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.save_listing_draft(NULL,f||'{"price_twd":-1}','Private'); RAISE EXCEPTION 'invalid price accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM public.save_listing_draft(NULL,f||'{"street_label":"Example 12號"}','Private'); RAISE EXCEPTION 'address leak accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 FOREACH field_name IN ARRAY ARRAY['title','city','district','description','street_label'] LOOP
 BEGIN PERFORM public.save_listing_draft(NULL,f||jsonb_build_object(field_name,'Synthetic １２ 號'),'Private'); RAISE EXCEPTION 'public address leaked'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 IF (SELECT count(*) FROM public.property_listings)<>1 THEN RAISE EXCEPTION 'invalid draft persisted'; END IF;
 BEGIN UPDATE public.property_listings SET title='Bypass'; RAISE EXCEPTION 'direct update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.save_listing_draft(id_saved,f||'{"transaction_type":"rent","price_twd":20000}','Updated private address');
 IF NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=id_saved AND transaction_type='rent' AND price_twd=20000) THEN RAISE EXCEPTION 'edit failed'; END IF;
 BEGIN PERFORM public.save_listing_draft(id_saved,f||'{"description":"Private exact address"}','Private exact address'); RAISE EXCEPTION 'leaking edit allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=id_saved AND transaction_type='rent' AND price_twd=20000) OR NOT EXISTS(SELECT 1 FROM public.property_listing_addresses WHERE listing_id=id_saved AND exact_address='Updated private address') THEN RAISE EXCEPTION 'failed edit changed data'; END IF;
 PERFORM public.save_listing_draft(id_saved,f||'{"transaction_type":"rent","main_area_ping":12.5,"management_fee_monthly":0,"deposit_months":2,"minimum_lease_months":12,"pets_allowed":false}','Updated private address');
 IF NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=id_saved AND main_area_ping=12.5 AND management_fee_monthly=0 AND deposit_months=2 AND minimum_lease_months=12 AND pets_allowed=false) THEN RAISE EXCEPTION 'Structured details missing'; END IF;
 BEGIN PERFORM public.save_listing_draft(id_saved,f||'{"transaction_type":"rent","deposit_months":3}','Updated private address'); RAISE EXCEPTION 'Invalid deposit accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM public.save_listing_draft(id_saved,f,'Updated private address');
 IF NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=id_saved AND transaction_type='sale' AND deposit_months IS NULL AND pets_allowed IS NULL AND management_fee_monthly=0) THEN RAISE EXCEPTION 'Sale conversion or legacy update failed'; END IF;
 PERFORM set_config('test.listing_id',id_saved::text,true);
 PERFORM public.set_listing_publication(id_saved,true);
 IF NOT EXISTS(SELECT 1 FROM public.public_property_listings WHERE id=id_saved AND main_area_ping=12.5 AND management_fee_monthly=0) THEN RAISE EXCEPTION 'Public details missing'; END IF;
 BEGIN PERFORM public.save_listing_draft(id_saved,f,'Private'); RAISE EXCEPTION 'published edit allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: atomic create/edit, input validation, direct write denial and published edit denial';
END $test$;
SELECT set_config('request.jwt.claim.sub','40000000-0000-0000-0000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.property_listing_addresses) THEN RAISE EXCEPTION 'address leaked'; END IF;
 BEGIN PERFORM public.save_listing_draft(current_setting('test.listing_id')::uuid,'{}','Private'); RAISE EXCEPTION 'foreign edit accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: foreign owner cannot edit or read private address';
END $test$;
SELECT set_config('request.jwt.claim.sub','40000000-0000-0000-0000-000000000003',true);
DO $test$ BEGIN
 BEGIN PERFORM public.save_listing_draft(NULL,'{}','Private'); RAISE EXCEPTION 'consumer draft allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='40000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-0000-0000-000000000001',true);
DO $test$ BEGIN
 BEGIN PERFORM public.save_listing_draft(NULL,'{}','Private'); RAISE EXCEPTION 'suspended draft allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: consumer and suspended account restrictions';
END $test$;
ROLLBACK;
