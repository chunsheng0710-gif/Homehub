BEGIN;
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
INSERT INTO auth.users(id,email) VALUES
('91000000-0000-4000-8000-000000000001','draft-founder@example.test'),
('91000000-0000-4000-8000-000000000002','draft-agent@example.test'),
('91000000-0000-4000-8000-000000000003','draft-admin@example.test'),
('91000000-0000-4000-8000-000000000004','draft-other@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('91000000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles(user_id,role) VALUES
('91000000-0000-4000-8000-000000000002','agent'),
('91000000-0000-4000-8000-000000000003','admin');
INSERT INTO public.agent_applications(user_id,status) VALUES('91000000-0000-4000-8000-000000000002','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES('91000000-0000-4000-8000-000000000002',1);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
DO $test$
DECLARE agent uuid:='91000000-0000-4000-8000-000000000002'; p uuid; v uuid; v2 uuid; s uuid; q jsonb;
BEGIN
 p:=public.create_listing_plan(auth.uid(),'drafttest','Draft test','create');
 v:=public.append_listing_plan_price(auth.uid(),p,299,50,30,now()+interval '1 day','v1');
 s:=public.create_agent_subscription_draft(auth.uid(),agent,v,now()+interval '2 days','draft');
 q:=public.preview_agent_subscription_quota(auth.uid(),s);
 IF (q->>'draftQuota')::int<>50 OR (q->>'actualQuota')::int<>15 OR (q->>'grantsEntitlement')::boolean
 OR (q->>'draftRemaining')::int<>50 THEN RAISE EXCEPTION 'Draft quota changed actual rights'; END IF;
 IF (SELECT ends_at-starts_at FROM public.agent_subscriptions WHERE id=s)<>interval '720 hours' THEN RAISE EXCEPTION 'Incorrect duration'; END IF;
 v2:=public.append_listing_plan_price(auth.uid(),p,399,75,60,now()+interval '3 days','v2');
 q:=public.preview_agent_subscription_quota(auth.uid(),s);
 IF (q->>'priceTwd')::int<>299 OR (q->>'priceVersion')::int<>1 THEN RAISE EXCEPTION 'Historical contract changed'; END IF;
 BEGIN PERFORM public.create_agent_subscription_draft(auth.uid(),agent,v,now()+interval '2 days','duplicate'); RAISE EXCEPTION 'Duplicate draft'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN PERFORM public.create_agent_subscription_draft(auth.uid(),'91000000-0000-4000-8000-000000000004',v,now()+interval '2 days','not agent'); RAISE EXCEPTION 'Unapproved agent'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_agent_subscription_draft(auth.uid(),agent,v,now()+interval '4 days','stale price'); RAISE EXCEPTION 'Superseded price'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('test.draft_id',s::text,true);
 RAISE NOTICE 'PASS: draft eligibility, immutable price, automatic term and independent quota';
END $test$;
SELECT set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000003',true);
DO $test$ DECLARE s uuid:=current_setting('test.draft_id')::uuid; BEGIN
 IF EXISTS(SELECT 1 FROM public.agent_subscriptions) OR EXISTS(SELECT 1 FROM public.subscription_draft_audit) THEN RAISE EXCEPTION 'Admin leak'; END IF;
 BEGIN PERFORM public.preview_agent_subscription_quota(auth.uid(),s); RAISE EXCEPTION 'Admin preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cancel_agent_subscription_draft(auth.uid(),s,'admin'); RAISE EXCEPTION 'Admin cancel'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: ordinary admin subscription denied';
END $test$;
SELECT set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
DO $test$ DECLARE s uuid:=current_setting('test.draft_id')::uuid; BEGIN
 IF (SELECT count(*) FROM public.agent_subscriptions)<>1 OR (public.preview_agent_subscription_quota(auth.uid(),s)->>'actualQuota')::int<>15 THEN RAISE EXCEPTION 'Agent own preview'; END IF;
 BEGIN UPDATE public.agent_subscriptions SET status='cancelled'; RAISE EXCEPTION 'Direct write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cancel_agent_subscription_draft(auth.uid(),s,'self cancel'); RAISE EXCEPTION 'Agent cancel'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: agent own quota preview and no self modification';
END $test$;
SELECT set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
DO $test$ DECLARE s uuid:=current_setting('test.draft_id')::uuid; BEGIN
 IF NOT public.cancel_agent_subscription_draft(auth.uid(),s,'cancel') OR public.cancel_agent_subscription_draft(auth.uid(),s,'repeat') THEN RAISE EXCEPTION 'Cancel idempotence'; END IF;
 IF (SELECT count(*) FROM public.subscription_draft_audit)<>2 THEN RAISE EXCEPTION 'Audit missing'; END IF;
 IF (public.preview_agent_subscription_quota(auth.uid(),s)->>'actualQuota')::int<>15 THEN RAISE EXCEPTION 'Founding quota changed'; END IF;
 BEGIN DELETE FROM public.subscription_draft_audit; RAISE EXCEPTION 'Audit delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: cancellation audit, idempotence and founding benefit preservation';
END $test$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='91000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $test$ BEGIN
 BEGIN PERFORM public.cancel_agent_subscription_draft(auth.uid(),current_setting('test.draft_id')::uuid,'blocked'); RAISE EXCEPTION 'Suspended write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended founder subscription denied';
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM public.preview_agent_subscription_quota(NULL,current_setting('test.draft_id')::uuid); RAISE EXCEPTION 'Anonymous preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous subscription denied';
END $test$;
ROLLBACK;
