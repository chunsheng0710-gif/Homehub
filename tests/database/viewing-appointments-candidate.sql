BEGIN;
\i drizzle/candidates/phase53-viewing-appointments.sql
INSERT INTO auth.users(id,email) VALUES
('93000000-0000-4000-8000-000000000001','consumer@example.test'),
('93000000-0000-4000-8000-000000000002','agent@example.test'),
('93000000-0000-4000-8000-000000000003','other@example.test'),
('93000000-0000-4000-8000-000000000004','otheragent@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES
('93000000-0000-4000-8000-000000000002','agent'),
('93000000-0000-4000-8000-000000000004','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES
('93000000-0000-4000-8000-000000000002','approved'),
('93000000-0000-4000-8000-000000000004','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES
('93000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,status)
VALUES('93000000-0000-4000-8000-000000000005','93000000-0000-4000-8000-000000000002','CI inquiry','sale','apartment','台中市','西屯區','合成路',1000000,30,'draft');
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('93000000-0000-4000-8000-000000000005','synthetic private address');

SAVEPOINT before_examples;
-- Privileged synthetic setup only; the candidate intentionally exposes no booking RPC yet.
INSERT INTO public.listing_inquiries(id,listing_id,consumer_id,agent_id,message,consent_version)
VALUES
('93000000-0000-4000-8000-000000000010','93000000-0000-4000-8000-000000000005','93000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000002','CI viewing one','inquiry-v1'),
('93000000-0000-4000-8000-000000000011','93000000-0000-4000-8000-000000000005','93000000-0000-4000-8000-000000000003','93000000-0000-4000-8000-000000000002','CI viewing two','inquiry-v1');
DO $test$ DECLARE
 a uuid:='93000000-0000-4000-8000-000000000010';
 b uuid:='93000000-0000-4000-8000-000000000011';
 day date:=current_date+1;
BEGIN
 INSERT INTO public.viewing_appointments(inquiry_id,consumer_id,agent_id,viewing_date,slot)
 SELECT id,consumer_id,agent_id,day,0 FROM public.listing_inquiries WHERE id IN(a,b);
 IF EXISTS(SELECT 1 FROM public.viewing_slot_reservations) THEN RAISE EXCEPTION 'Pending appointment reserves slot'; END IF;
 UPDATE public.viewing_appointments SET status='confirmed' WHERE inquiry_id=a;
 IF (SELECT count(*) FROM public.viewing_slot_reservations WHERE inquiry_id=a)<>2 THEN
  RAISE EXCEPTION 'Missing participant reservation'; END IF;
 BEGIN
  UPDATE public.viewing_appointments SET status='confirmed' WHERE inquiry_id=b;
  RAISE EXCEPTION 'Double booking accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF (SELECT status FROM public.viewing_appointments WHERE inquiry_id=b)<>'requested'
 OR (SELECT count(*) FROM public.viewing_slot_reservations)<>2 THEN
  RAISE EXCEPTION 'Failed confirmation was not atomic'; END IF;
 UPDATE public.viewing_appointments SET slot=1,status='proposed' WHERE inquiry_id=a;
 IF EXISTS(SELECT 1 FROM public.viewing_slot_reservations WHERE inquiry_id=a) THEN
  RAISE EXCEPTION 'Reschedule did not release slot'; END IF;
 UPDATE public.viewing_appointments SET status='confirmed' WHERE inquiry_id=b;
 UPDATE public.viewing_appointments SET status='confirmed' WHERE inquiry_id=a;
 IF (SELECT count(*) FROM public.viewing_slot_reservations)<>4 THEN RAISE EXCEPTION 'Distinct slots should work'; END IF;
 UPDATE public.viewing_appointments SET status='cancelled' WHERE inquiry_id=a;
 IF (SELECT count(*) FROM public.viewing_slot_reservations)<>2 THEN RAISE EXCEPTION 'Cancellation did not release slot'; END IF;
 BEGIN
  UPDATE public.viewing_appointments SET consumer_id='93000000-0000-4000-8000-000000000003' WHERE inquiry_id=a;
  RAISE EXCEPTION 'Participant reassignment accepted';
 EXCEPTION WHEN invalid_parameter_value OR foreign_key_violation THEN NULL; END;
END $test$;
DO $test$ DECLARE r text; t text; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH t IN ARRAY ARRAY['public.viewing_appointments','public.viewing_slot_reservations'] LOOP
   IF has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'Direct table privilege: % %',r,t; END IF;
  END LOOP;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('public.viewing_appointments'::regclass,'public.viewing_slot_reservations'::regclass) AND relrowsecurity)<>2 THEN
  RAISE EXCEPTION 'Missing RLS'; END IF;
 RAISE NOTICE 'PASS: viewing slot atomic conflict, release, participant integrity and closed access';
END $test$;
ROLLBACK TO before_examples;
\i tests/database/viewing-workflow.sql
\i tests/database/listing-rights-candidate.sql
-- A new photo invalidates the accepted revision before going public.
DO $test$
DECLARE k uuid:='93000000-0000-4000-8000-000000000005'; p uuid:=gen_random_uuid(); old_version timestamptz;
BEGIN
 SELECT updated_at INTO old_version FROM public.property_listings WHERE id=k;
 INSERT INTO public.listing_photos(id,listing_id,object_path,position,ready)
 VALUES(p,k,k::text||'/'||p::text||'.jpg',0,false);
 UPDATE public.listing_photos SET ready=true WHERE id=p;
 IF (SELECT updated_at FROM public.property_listings WHERE id=k) IS NOT DISTINCT FROM old_version
 THEN RAISE EXCEPTION 'Changed photo left stale consent active'; END IF;
 PERFORM set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
 BEGIN
  PERFORM public.publish_authorized_listing(k,auth.uid(),old_version,'listing-rights-v1');
  RAISE EXCEPTION 'Stale photo accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;
DO $test$
DECLARE k uuid:='93000000-0000-4000-8000-000000000005'; host text; v timestamptz;
BEGIN
 FOREACH host IN ARRAY ARRAY['591.com.tw','rakuya.com.tw','housefun.com.tw','sinyi.com.tw','yungching.com.tw','25.01234,121.51234'] LOOP
  UPDATE public.property_listings SET description=host WHERE id=k RETURNING updated_at INTO v;
  BEGIN PERFORM public.publish_authorized_listing(k,auth.uid(),v,'listing-rights-v1');
  RAISE EXCEPTION 'Unreviewed reference accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 UPDATE public.property_listings SET description='CI' WHERE id=k;
END $test$;
SELECT set_config('test.version',(SELECT updated_at::text FROM public.property_listings LIMIT 1),true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
DO $test$ DECLARE k uuid:='93000000-0000-4000-8000-000000000005'; v timestamptz:=current_setting('test.version')::timestamptz;
BEGIN
 BEGIN PERFORM public.set_listing_publication(k,true); RAISE EXCEPTION 'Bypassed declaration'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.apply_listing_publication_private(k,true); RAISE EXCEPTION 'Private access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.publish_authorized_listing(k,auth.uid(),v,NULL); RAISE EXCEPTION 'Missing rights'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.publish_authorized_listing(k,auth.uid(),v-interval '1 day','listing-rights-v1'); RAISE EXCEPTION 'Stale version'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.publish_authorized_listing(k,auth.uid(),v,'listing-rights-v1');
END $test$;
RESET ROLE;
DO $test$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.listing_rights_receipts r JOIN public.listing_photos p ON r.photo_ids=ARRAY[p.id] AND r.listing_id=p.listing_id AND p.ready)
 THEN RAISE EXCEPTION 'Photo receipt missing'; END IF;
 BEGIN UPDATE public.listing_photos SET ready=false;
 RAISE EXCEPTION 'Ready changed while published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.listing_photos;
 RAISE EXCEPTION 'Photo removed while published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
 member_id uuid:='93000000-0000-4000-8000-000000000001';
 broker uuid:=auth.uid();
 stranger uuid:='93000000-0000-4000-8000-000000000003';
 listing uuid:='93000000-0000-4000-8000-000000000005';
 k uuid; info jsonb; d date:=(now() AT TIME ZONE 'Asia/Taipei')::date+2;
BEGIN
 PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
 BEGIN
 PERFORM public.create_viewing_request(member_id,listing,d+32,0,'inquiry-v1');
 RAISE EXCEPTION 'Accepted invalid date'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 k:=public.create_viewing_request(member_id,listing,d,1,'inquiry-v1');
 BEGIN PERFORM public.change_viewing(member_id,k,0,'confirm',NULL,NULL);
 RAISE EXCEPTION 'Self confirmation'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',stranger::text,true);
 BEGIN PERFORM public.change_viewing(stranger,k,0,'cancel',NULL,NULL);
 RAISE EXCEPTION 'Foreign cancellation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',broker::text,true);
 PERFORM public.change_viewing(broker,k,0,'confirm',NULL,NULL);
 BEGIN PERFORM public.change_viewing(broker,k,0,'cancel',NULL,NULL);
 RAISE EXCEPTION 'Stale cancellation'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.change_viewing(broker,k,1,'propose',d+1,2);
 PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
 info:=public.my_viewing_inquiries(member_id,'consumer')#>'{inquiries,0,booking}';
 IF info->>'status' IS DISTINCT FROM 'confirmed' OR (info->>'day')::date IS DISTINCT FROM d THEN RAISE EXCEPTION 'Lost original'; END IF;
 PERFORM public.change_viewing(member_id,k,2,'accept',NULL,NULL);
 PERFORM public.update_listing_inquiry(member_id,k,'new','withdrawn');
 PERFORM set_config('request.jwt.claim.sub',broker::text,true);
 IF (public.my_viewing_inquiries(broker,'agent')#>'{inquiries,0}') ? 'booking' THEN RAISE EXCEPTION 'Withdrawn booking visible'; END IF;
 PERFORM set_config('request.jwt.claim.sub',stranger::text,true);
 k:=public.create_viewing_request(stranger,listing,d,1,'inquiry-v1');
 PERFORM set_config('request.jwt.claim.sub',broker::text,true);
 PERFORM public.change_viewing(broker,k,0,'decline',NULL,NULL);
 PERFORM set_config('request.jwt.claim.sub',stranger::text,true);
 k:=public.create_viewing_request(stranger,listing,d,1,'inquiry-v1');
 PERFORM set_config('request.jwt.claim.sub',broker::text,true);
 PERFORM public.change_viewing(broker,k,0,'confirm',NULL,NULL);
 PERFORM public.set_listing_publication(listing,false);
END $test$;
RESET ROLE;
DO $test$ BEGIN IF (SELECT count(*) FROM public.listing_rights_receipts)<>1 THEN RAISE EXCEPTION 'Missing receipt'; END IF; IF EXISTS(SELECT 1 FROM public.viewing_slot_reservations) THEN RAISE EXCEPTION 'Leaked slot'; END IF; END $test$;
INSERT INTO public.platform_founder(user_id) VALUES ('93000000-0000-4000-8000-000000000004');
SET LOCAL ROLE authenticated;
DO $test$ DECLARE f uuid:='93000000-0000-4000-8000-000000000004'; stats jsonb;
BEGIN
 PERFORM set_config('request.jwt.claims','{"aal":"aal2"}',true);
 BEGIN PERFORM public.founder_viewing_overview(auth.uid()); RAISE EXCEPTION 'Agent gained founder data'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',f::text,true);
 PERFORM set_config('request.jwt.claims','{"aal":"aal1"}',true);
 BEGIN PERFORM public.founder_viewing_overview(f); RAISE EXCEPTION 'MFA missing'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims','{"aal":"aal2"}',true);
 stats:=public.founder_viewing_overview(f)->'viewing';
 IF stats IS DISTINCT FROM '{"inquiries":2,"requested":2,"confirmed":0}'::jsonb THEN RAISE EXCEPTION 'Incorrect funnel %',stats; END IF;
END $test$;
RESET ROLE;
ROLLBACK;
\i tests/database/release-rehearsal.sql
