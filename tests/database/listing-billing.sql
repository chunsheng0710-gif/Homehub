BEGIN;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
INSERT INTO auth.users(id,email) VALUES
('90000000-0000-4000-8000-000000000001','billing-founder@example.test'),
('90000000-0000-4000-8000-000000000002','billing-admin@example.test'),
('90000000-0000-4000-8000-000000000003','billing-agent@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('90000000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles(user_id,role) VALUES
('90000000-0000-4000-8000-000000000002','admin'),
('90000000-0000-4000-8000-000000000003','agent');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE p uuid; v1 uuid; v2 uuid; BEGIN
 p:=public.create_listing_plan(auth.uid(),'synthetic','Synthetic plan','test create');
 v1:=public.append_listing_plan_price(auth.uid(),p,299,15,30,now()+interval '1 day','first');
 v2:=public.append_listing_plan_price(auth.uid(),p,399,20,30,now()+interval '2 days','second');
 IF (SELECT price_twd FROM public.listing_plan_prices WHERE id=v1)<>299 OR
    (SELECT version FROM public.listing_plan_prices WHERE id=v2)<>2 THEN RAISE EXCEPTION 'Price history broken'; END IF;
 IF (SELECT count(*) FROM public.billing_audit_logs)<>3 THEN RAISE EXCEPTION 'Audit missing'; END IF;
 BEGIN PERFORM public.append_listing_plan_price(auth.uid(),p,1,1,30,now(),'backdate'); RAISE EXCEPTION 'Backdate accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.append_listing_plan_price(auth.uid(),p,-1,1,30,now()+interval '3 days','invalid'); RAISE EXCEPTION 'Negative price'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.listing_plan_prices SET price_twd=0 WHERE id=v1; RAISE EXCEPTION 'Direct price update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.billing_audit_logs; RAISE EXCEPTION 'Direct audit delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_listing_plan('90000000-0000-4000-8000-000000000002','forged','Forged','test'); RAISE EXCEPTION 'Forged founder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT public.archive_listing_plan(auth.uid(),p,'archive') THEN RAISE EXCEPTION 'Archive failed'; END IF;
 BEGIN PERFORM public.append_listing_plan_price(auth.uid(),p,1,1,30,now()+interval '4 days','archived'); RAISE EXCEPTION 'Archived edit'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.billing_audit_logs)<>4 THEN RAISE EXCEPTION 'Archive audit missing'; END IF;
 RAISE NOTICE 'PASS: billing founder draft catalog, immutable price versions, validation and audit';
END $test$;
RESET ROLE;
INSERT INTO public.agent_subscriptions(agent_id,price_id,starts_at,ends_at)
SELECT '90000000-0000-4000-8000-000000000003',id,now(),now()+interval '30 days' FROM public.listing_plan_prices WHERE version=1;
DO $test$ BEGIN
 BEGIN UPDATE public.agent_subscriptions SET status='active'; RAISE EXCEPTION 'Active subscriptions allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.agent_subscriptions SET ends_at=starts_at; RAISE EXCEPTION 'Invalid expiry'; EXCEPTION WHEN check_violation THEN NULL; END;
 RAISE NOTICE 'PASS: subscription expiry validation and no active billing';
END $test$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.listing_plans) OR EXISTS(SELECT 1 FROM public.billing_audit_logs) OR EXISTS(SELECT 1 FROM public.agent_subscriptions) THEN RAISE EXCEPTION 'Admin billing leak'; END IF;
 BEGIN PERFORM public.create_listing_plan(auth.uid(),'admin','Admin','test'); RAISE EXCEPTION 'Admin billing escalation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: ordinary admin billing isolation';
END $test$;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000003',true);
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.agent_subscriptions)<>1 THEN RAISE EXCEPTION 'Own subscription missing'; END IF;
 BEGIN UPDATE public.agent_subscriptions SET ends_at=now()+interval '1 year'; RAISE EXCEPTION 'Agent expiry change'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_listing_plan(auth.uid(),'agent','Agent','test'); RAISE EXCEPTION 'Agent billing escalation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: agent own draft read and no self-assigned billing rights';
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='90000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM public.listing_plans) THEN RAISE EXCEPTION 'Suspended founder read'; END IF;
 BEGIN PERFORM public.create_listing_plan(auth.uid(),'blocked','Blocked','test'); RAISE EXCEPTION 'Suspended founder write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended founder billing denied';
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM 1 FROM public.listing_plans; RAISE EXCEPTION 'Anonymous catalog read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_listing_plan(NULL,'anon','Anon','test'); RAISE EXCEPTION 'Anonymous billing write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous billing denied';
END $test$;
ROLLBACK;
