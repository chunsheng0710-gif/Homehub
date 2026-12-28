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
ROLLBACK;
