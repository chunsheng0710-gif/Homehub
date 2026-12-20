-- Extra candidate boundary tests; no production connection.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('57000000-0000-4000-8000-000000000001','one@example.test'),
 ('57000000-0000-4000-8000-000000000002','two@example.test');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
DO $t$ DECLARE t timestamptz; BEGIN
 t:=public.acknowledge_beta_draft(auth.uid(),'beta-draft-2026-12-20-v0.1');
 IF NOT EXISTS(SELECT 1 FROM public.policy_acknowledgements WHERE user_id=auth.uid()
  AND policy_version='beta-draft-2026-12-20-v0.1' AND acknowledged_at=t
  AND document_revision='e52bca2832f35a2a9bb213d4bed1e27e0f71fca6') THEN RAISE EXCEPTION 'receipt provenance missing'; END IF;
 BEGIN UPDATE public.policy_acknowledgements SET acknowledged_at=now(); RAISE EXCEPTION 'receipt update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.policy_acknowledgements; RAISE EXCEPTION 'receipt delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.create_beta_support_ticket(auth.uid(),'support',NULL,'Synthetic support request');
END $t$;
SELECT set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000002',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.policy_acknowledgements) OR EXISTS(SELECT 1 FROM public.support_tickets)
 THEN RAISE EXCEPTION 'cross-member data leak'; END IF;
 BEGIN PERFORM public.create_beta_support_ticket(auth.uid(),'report','57000000-0000-4000-8000-000000000003','Synthetic missing listing'); RAISE EXCEPTION 'unknown listing accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.create_beta_support_ticket(auth.uid(),'appeal',NULL,'x'); RAISE EXCEPTION 'invalid message accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $t$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $t$ BEGIN
 BEGIN PERFORM public.acknowledge_beta_draft(NULL,'beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'anonymous receipt write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM legal_internal.approved_brokerage_name('57000000-0000-4000-8000-000000000001',NULL); RAISE EXCEPTION 'private name helper exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
UPDATE public.profiles SET status='suspended' WHERE id='57000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.policy_acknowledgements) OR EXISTS(SELECT 1 FROM public.support_tickets) THEN RAISE EXCEPTION 'suspended read leak'; END IF;
 BEGIN PERFORM public.acknowledge_beta_draft(auth.uid(),'beta-draft-2026-12-20-v0.1'); RAISE EXCEPTION 'suspended receipt write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: 0026 receipt provenance, immutability, anonymous and cross-member access, suspended restriction';
END $t$;
ROLLBACK;
