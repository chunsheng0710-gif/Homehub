-- Disposable PostgreSQL only, after photo-service-candidate.sql.
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('82000000-0000-4000-8000-000000000001','photo-negative@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('82000000-0000-4000-8000-000000000001','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES ('82000000-0000-4000-8000-000000000001','approved');
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping) VALUES ('51000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','Photo test','sale','apartment','台中市','西區','Example road',1000000,20);
SET LOCAL ROLE service_role;
DO $test$
DECLARE
  u uuid:='82000000-0000-4000-8000-000000000001';
  l uuid:='51000000-0000-4000-8000-000000000001';
  r text;
  p jsonb;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_function_privilege(r,'public.listing_photo_service_v1(uuid,uuid,text,uuid)','EXECUTE')
      OR has_function_privilege(r,'public.reserve_listing_photo_format(uuid,text)','EXECUTE')
      OR has_function_privilege(r,'public.reserve_listing_photo(uuid)','EXECUTE')
     THEN RAISE EXCEPTION 'Client grant'; END IF;
 END LOOP;
 BEGIN
  PERFORM public.listing_photo_service_v1(gen_random_uuid(),l,'image/jpeg',null);
  RAISE EXCEPTION 'Wrong agent accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.listing_photo_service_v1(u,l,'image/heic',null);
  RAISE EXCEPTION 'Bad MIME accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 FOR i IN 1..30 LOOP
   p:=public.listing_photo_service_v1(u,l,'image/webp',null);
 END LOOP;
 BEGIN
  PERFORM public.listing_photo_service_v1(u,l,'image/webp',(p->>'id')::uuid);
  RAISE EXCEPTION 'Missing bytes accepted';
 EXCEPTION WHEN no_data_found THEN NULL; END;
 BEGIN
  PERFORM public.listing_photo_service_v1(u,l,'image/jpeg',null);
  RAISE EXCEPTION 'Quota bypass';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $test$;
ROLLBACK;
