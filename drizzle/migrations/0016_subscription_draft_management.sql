-- Draft contracts only. Never consulted by publication eligibility or payment.
CREATE TABLE public.subscription_draft_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subscription_id uuid NOT NULL REFERENCES public.agent_subscriptions(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('create_draft','cancel_draft')),
 reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.subscription_draft_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_draft_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.subscription_draft_audit TO authenticated;
CREATE POLICY founder_subscription_audit_read ON public.subscription_draft_audit
 FOR SELECT TO authenticated USING ((SELECT public.current_platform_founder()));
CREATE UNIQUE INDEX subscription_one_draft_per_agent ON public.agent_subscriptions(agent_id) WHERE status='draft';

CREATE FUNCTION public.create_agent_subscription_draft(_expected uuid,_agent uuid,_price uuid,_starts timestamptz,_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE p public.listing_plan_prices; result uuid;
BEGIN
 PERFORM public.lock_billing_founder(_expected);
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Draft creation requires read committed' USING ERRCODE='25000';
 END IF;
 IF _agent IS NULL OR _price IS NULL OR _starts IS NULL OR NOT isfinite(_starts)
 OR _starts < transaction_timestamp() OR _starts > transaction_timestamp()+interval '366 days'
 OR _reason IS NULL OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid draft input' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=_agent AND status='active' FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_agent AND role='agent')
 OR NOT EXISTS (SELECT 1 FROM public.agent_applications WHERE user_id=_agent AND status='approved') THEN
  RAISE EXCEPTION 'Approved active agent required' USING ERRCODE='42501';
 END IF;
 SELECT v.* INTO p FROM public.listing_plan_prices v JOIN public.listing_plans l ON l.id=v.plan_id
 WHERE v.id=_price AND l.status='draft' AND v.effective_at<=_starts
 AND NOT EXISTS (SELECT 1 FROM public.listing_plan_prices newer WHERE newer.plan_id=v.plan_id
  AND newer.effective_at<=_starts AND newer.effective_at>v.effective_at);
 IF NOT FOUND THEN RAISE EXCEPTION 'Applicable draft price required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.agent_subscriptions(agent_id,price_id,starts_at,ends_at)
 VALUES(_agent,p.id,_starts,_starts+make_interval(hours=>p.duration_days*24)) RETURNING id INTO result;
 INSERT INTO public.subscription_draft_audit(subscription_id,actor_id,action,reason)
 VALUES(result,auth.uid(),'create_draft',btrim(_reason));
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.create_agent_subscription_draft(uuid,uuid,uuid,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_agent_subscription_draft(uuid,uuid,uuid,timestamptz,text) TO authenticated;

CREATE FUNCTION public.cancel_agent_subscription_draft(_expected uuid,_subscription uuid,_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 PERFORM public.lock_billing_founder(_expected);
 IF _reason IS NULL OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Reason required' USING ERRCODE='22023';
 END IF;
 UPDATE public.agent_subscriptions SET status='cancelled' WHERE id=_subscription AND status='draft';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.subscription_draft_audit(subscription_id,actor_id,action,reason)
 VALUES(_subscription,auth.uid(),'cancel_draft',btrim(_reason));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.cancel_agent_subscription_draft(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_agent_subscription_draft(uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.preview_agent_subscription_quota(_expected uuid,_subscription uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE s public.agent_subscriptions; p public.listing_plan_prices; used bigint; actual_limit integer:=0;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR NOT public.current_member_active() THEN
  RAISE EXCEPTION 'Active session required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO s FROM public.agent_subscriptions WHERE id=_subscription
 AND (agent_id=auth.uid() OR public.current_platform_founder());
 IF NOT FOUND THEN RAISE EXCEPTION 'Draft unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.listing_plan_prices WHERE id=s.price_id;
 SELECT count(*) INTO used FROM public.property_listings WHERE agent_id=s.agent_id AND status='published';
 IF public.listing_owner_eligible(s.agent_id) THEN
  SELECT max_concurrent_listings INTO actual_limit FROM public.founding_agent_benefits WHERE user_id=s.agent_id;
 END IF;
 RETURN jsonb_build_object('ownerId',auth.uid(),'subscriptionId',s.id,'status',s.status,
 'priceTwd',p.price_twd,'priceVersion',p.version,'durationDays',p.duration_days,
 'startsAt',s.starts_at,'endsAt',s.ends_at,'publishedCount',used,
 'draftQuota',p.listing_quota,'draftRemaining',greatest(0,p.listing_quota-used),
 'actualQuota',actual_limit,'actualRemaining',greatest(0,actual_limit-used),'grantsEntitlement',false);
END $fn$;
REVOKE ALL ON FUNCTION public.preview_agent_subscription_quota(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.preview_agent_subscription_quota(uuid,uuid) TO authenticated;
