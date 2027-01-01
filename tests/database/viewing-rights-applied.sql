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

-- Exercise the next application migration against the locked baseline. Never persist fixtures.
BEGIN;
\ir ../../scripts/release/arelvoni54.sql
INSERT INTO auth.users(id,email) VALUES ('82000000-0000-4000-8000-000000000001','photo-owner@example.test'),('82000000-0000-4000-8000-000000000002','photo-other@example.test');
INSERT INTO public.user_roles(user_id,role) VALUES ('82000000-0000-4000-8000-000000000001','agent'),('82000000-0000-4000-8000-000000000002','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES ('82000000-0000-4000-8000-000000000001','approved'),('82000000-0000-4000-8000-000000000002','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES('82000000-0000-4000-8000-000000000001',1) ON CONFLICT DO NOTHING;
insert into auth.users(id,email) values('80000000-0000-4000-8000-000000000001','founder@example.test'); insert into public.platform_founder(user_id) values('80000000-0000-4000-8000-000000000001');
\ir arelvoni54.sql
\ir ../../scripts/release/arelvoni55.sql
\ir arelvoni55.sql
\ir ../../scripts/release/listing-revisions.sql
\ir listing-revisions.sql
\ir ../../scripts/release/ad-credit.sql
\ir ad-credit.sql
\ir ../../supabase/migrations/20261229150000_carina_review.sql
\ir ../../supabase/migrations/20261229152500_agent_registry_checks.sql
\ir ../../scripts/release/agent-reopen.sql
\ir agent-reopen.sql
\ir ../../scripts/release/ad-proof.sql
\ir ../../scripts/release/permit.sql
\ir ad-proof.sql
\ir ../../scripts/release/trust.sql
\ir trust.sql
\ir ../../scripts/release/private-plans.sql
\ir private-plans.sql
\ir ../../scripts/release/private-plans-rollback.sql
\ir ../../scripts/release/trust-rollback.sql
\ir ../../scripts/release/permit-rollback.sql
\ir ../../scripts/release/ad-proof-rollback.sql
\ir ../../scripts/release/agent-reopen-rollback.sql
\ir ../../scripts/release/ad-credit-rollback.sql
\ir ../../scripts/release/listing-revisions-rollback.sql
do $$begin if has_function_privilege('authenticated','public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text)','execute') then raise exception 'rollback'; end if; end $$;
\ir ../../scripts/release/arelvoni55-rollback.sql
do $$begin if to_regprocedure('public.av55_report(uuid)') is not null or has_schema_privilege('authenticated','av55','usage') then raise exception 'av55 rollback'; end if;end $$;
\ir ../../scripts/release/arelvoni54-rollback.sql
DO $$ BEGIN
 IF to_regprocedure('public.av54_drops()') IS NOT NULL
  OR has_schema_privilege('authenticated','av54','usage')
  OR has_function_privilege('anon','av54.drops()','execute') THEN
  RAISE EXCEPTION 'Rollback left application access';
 END IF;
END $$;
ROLLBACK;
DO $$ BEGIN
 IF to_regnamespace('av54') IS NOT NULL THEN RAISE EXCEPTION 'Residual schema'; END IF;
 RAISE NOTICE 'PASS: 5.4 price visibility, consent, metrics, owner isolation, MFA and rollback';
END $$;
