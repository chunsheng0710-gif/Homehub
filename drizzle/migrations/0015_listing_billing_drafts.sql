-- Phase 3.8.1: draft catalog only. No payment, activation or publication entitlement.
CREATE TABLE public.listing_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_-]{1,39}$'),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','archived')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.listing_plan_prices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plan_id uuid NOT NULL REFERENCES public.listing_plans(id) ON DELETE RESTRICT,
 version integer NOT NULL CHECK (version>0),
 price_twd integer NOT NULL CHECK (price_twd BETWEEN 0 AND 1000000),
 listing_quota integer NOT NULL CHECK (listing_quota BETWEEN 1 AND 10000),
 duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 366),
 effective_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(plan_id,version), UNIQUE(plan_id,effective_at)
);
CREATE TABLE public.agent_subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 price_id uuid NOT NULL REFERENCES public.listing_plan_prices(id) ON DELETE RESTRICT,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK (ends_at>starts_at),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.billing_audit_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 plan_id uuid NOT NULL REFERENCES public.listing_plans(id) ON DELETE RESTRICT,
 price_id uuid REFERENCES public.listing_plan_prices(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK (action IN ('create_plan','append_price','archive_plan')),
 reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.listing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_plan_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_plans,public.listing_plan_prices,public.agent_subscriptions,public.billing_audit_logs FROM PUBLIC,anon,authenticated,service_role;
-- Explicit read policies; no direct writes by any API role.
GRANT SELECT ON public.listing_plans,public.listing_plan_prices,public.agent_subscriptions,public.billing_audit_logs TO authenticated;
CREATE POLICY founder_plan_read ON public.listing_plans FOR SELECT TO authenticated USING ((SELECT public.current_platform_founder()));
CREATE POLICY founder_price_read ON public.listing_plan_prices FOR SELECT TO authenticated USING ((SELECT public.current_platform_founder()));
CREATE POLICY own_subscription_read ON public.agent_subscriptions FOR SELECT TO authenticated USING (agent_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()));
CREATE POLICY founder_subscription_read ON public.agent_subscriptions FOR SELECT TO authenticated USING ((SELECT public.current_platform_founder()));
CREATE POLICY founder_billing_audit_read ON public.billing_audit_logs FOR SELECT TO authenticated USING ((SELECT public.current_platform_founder()));

CREATE FUNCTION public.lock_billing_founder(_expected uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE founder uuid;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR auth.uid() IS DISTINCT FROM founder THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=founder AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active founder required' USING ERRCODE='42501'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.lock_billing_founder(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_listing_plan(_expected uuid,_code text,_name text,_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE plan uuid;
BEGIN
 PERFORM public.lock_billing_founder(_expected);
 INSERT INTO public.listing_plans(code,name) VALUES(_code,btrim(_name)) RETURNING id INTO plan;
 INSERT INTO public.billing_audit_logs(actor_id,plan_id,action,reason) VALUES(auth.uid(),plan,'create_plan',btrim(_reason));
 RETURN plan;
END $fn$;
REVOKE ALL ON FUNCTION public.create_listing_plan(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_listing_plan(uuid,text,text,text) TO authenticated;

CREATE FUNCTION public.append_listing_plan_price(_expected uuid,_plan uuid,_price integer,_quota integer,_days integer,_effective timestamptz,_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE next_version integer; previous_effective timestamptz; price uuid;
BEGIN
 PERFORM public.lock_billing_founder(_expected);
 PERFORM 1 FROM public.listing_plans WHERE id=_plan AND status='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Draft plan required' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(MAX(version),0)+1,MAX(effective_at) INTO next_version,previous_effective FROM public.listing_plan_prices WHERE plan_id=_plan;
 IF _effective IS NULL OR NOT isfinite(_effective) OR _effective<transaction_timestamp() OR (previous_effective IS NOT NULL AND _effective<=previous_effective) THEN
  RAISE EXCEPTION 'Price effective time must advance' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.listing_plan_prices(plan_id,version,price_twd,listing_quota,duration_days,effective_at)
 VALUES(_plan,next_version,_price,_quota,_days,_effective) RETURNING id INTO price;
 INSERT INTO public.billing_audit_logs(actor_id,plan_id,price_id,action,reason) VALUES(auth.uid(),_plan,price,'append_price',btrim(_reason));
 RETURN price;
END $fn$;
REVOKE ALL ON FUNCTION public.append_listing_plan_price(uuid,uuid,integer,integer,integer,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.append_listing_plan_price(uuid,uuid,integer,integer,integer,timestamptz,text) TO authenticated;

CREATE FUNCTION public.archive_listing_plan(_expected uuid,_plan uuid,_reason text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 PERFORM public.lock_billing_founder(_expected);
 UPDATE public.listing_plans SET status='archived' WHERE id=_plan AND status='draft';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.billing_audit_logs(actor_id,plan_id,action,reason) VALUES(auth.uid(),_plan,'archive_plan',btrim(_reason));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.archive_listing_plan(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.archive_listing_plan(uuid,uuid,text) TO authenticated;
-- No subscription creation RPC, checkout, active status, or changes to existing listing eligibility.
