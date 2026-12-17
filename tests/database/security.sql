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
ROLLBACK;
