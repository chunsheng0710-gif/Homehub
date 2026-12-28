-- Assert the effective permissions of numbered migration 0028. Disposable CI only.
DO $check$
DECLARE name text; client text;
BEGIN
  FOREACH name IN ARRAY ARRAY['public.viewing_appointments','public.viewing_slot_reservations',
      'public.listing_rights_receipts'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=name::regclass) THEN
      RAISE EXCEPTION 'RLS missing on %',name;
    END IF;
    FOREACH client IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(client,name,'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        OR has_any_column_privilege(client,name,'SELECT, INSERT, UPDATE, REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected direct grant for % on %',client,name;
      END IF;
    END LOOP;
  END LOOP;
  FOREACH name IN ARRAY ARRAY[
      'public.set_listing_publication(uuid,boolean)',
      'public.publish_authorized_listing(uuid,uuid,timestamptz,text)',
      'public.create_viewing_request(uuid,uuid,date,integer,text)',
      'public.my_viewing_inquiries(uuid,text)',
      'public.change_viewing(uuid,uuid,integer,text,date,integer)',
      'public.founder_viewing_overview(uuid)'] LOOP
    IF has_function_privilege('anon',name,'EXECUTE') OR NOT has_function_privilege('authenticated',name,'EXECUTE') THEN
      RAISE EXCEPTION 'Incorrect client permissions on %',name;
    END IF;
  END LOOP;
  FOREACH client IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_function_privilege(client,'public.apply_listing_publication_private(uuid,boolean)','EXECUTE') THEN
      RAISE EXCEPTION 'Unchecked publication path for %',client;
    END IF;
  END LOOP;
END $check$;
