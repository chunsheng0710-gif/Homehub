-- Isolated candidate only: no production release or automatic charges.
BEGIN;
-- Separate name validation from visibility to prevent recursion. Only listing IDs
-- are accepted by the callable helper; non-public listing names remain hidden.
CREATE FUNCTION legal_internal.approved_brokerage_name(_owner uuid,_address text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $name$
 SELECT btrim(a.brokerage_name)
 FROM public.agent_applications a
 WHERE a.user_id=_owner AND a.status='approved'
 AND char_length(btrim(a.brokerage_name)) BETWEEN 1 AND 100
 AND a.brokerage_name !~ '[@[:cntrl:]]'
 AND regexp_replace(translate(a.brokerage_name,'０１２３４５６７８９','0123456789'),'[[:space:][:punct:]]','','g') !~ '[0-9]{7,}'
 AND NOT public.listing_text_has_private_address(a.brokerage_name,_address)
$name$;
REVOKE ALL ON FUNCTION legal_internal.approved_brokerage_name(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.listing_is_visible(_listing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $visible$
 SELECT EXISTS (
 SELECT 1 FROM public.property_listings l
 JOIN public.property_listing_addresses a ON a.listing_id=l.id
 WHERE l.id=_listing AND l.status='published' AND public.listing_owner_eligible(l.agent_id)
 AND legal_internal.approved_brokerage_name(l.agent_id,a.exact_address) IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY[l.title,l.city,l.district,l.street_label,l.description]) f(value)
 WHERE public.listing_text_has_private_address(value,a.exact_address))
 AND NOT EXISTS (SELECT 1 FROM public.listing_moderation_blocks b WHERE b.listing_id=l.id)
 )
$visible$;
CREATE OR REPLACE FUNCTION legal_internal.visible_brokerage_name(_listing uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $name$
 SELECT legal_internal.approved_brokerage_name(l.agent_id,a.exact_address)
 FROM public.property_listings l JOIN public.property_listing_addresses a ON a.listing_id=l.id
 WHERE l.id=_listing AND public.listing_is_visible(l.id)
$name$;
-- Keep old view's original columns and append exactly one safe public field.
CREATE OR REPLACE VIEW public.public_property_listings WITH (security_invoker=true) AS
 SELECT id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,
 bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,published_at,updated_at,
 legal_internal.visible_brokerage_name(id) AS brokerage_name
 FROM public.property_listings WHERE status='published' AND public.listing_is_visible(id);
-- Ensure a new publication cannot consume quota while its name is missing.
CREATE FUNCTION legal_internal.guard_brokerage_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $guard$
BEGIN
 IF NEW.status='published' AND NOT EXISTS (
  SELECT 1 FROM public.property_listing_addresses a WHERE a.listing_id=NEW.id
  AND legal_internal.approved_brokerage_name(NEW.agent_id,a.exact_address) IS NOT NULL
 ) THEN RAISE EXCEPTION 'Approved brokerage name required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION legal_internal.guard_brokerage_publication() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_brokerage_publication BEFORE INSERT OR UPDATE ON public.property_listings
 FOR EACH ROW EXECUTE FUNCTION legal_internal.guard_brokerage_publication();

-- Bind the receipt to the expected session atomically; prohibit raw table insertion.
REVOKE INSERT(policy_version) ON public.policy_acknowledgements FROM authenticated;
CREATE FUNCTION legal_internal.acknowledge_draft(_expected uuid,_version text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $receipt$
DECLARE actor uuid:=auth.uid(); saved timestamptz;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active owner required' USING ERRCODE='42501'; END IF;
 IF _version IS DISTINCT FROM 'beta-draft-2026-12-20-v0.1' THEN
  RAISE EXCEPTION 'Unknown draft version' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT public.is_active_member(actor) THEN RAISE EXCEPTION 'Active owner required' USING ERRCODE='42501'; END IF;
 INSERT INTO public.policy_acknowledgements(user_id,policy_version) VALUES(actor,_version)
 ON CONFLICT(user_id,policy_version) DO NOTHING;
 SELECT acknowledged_at INTO saved FROM public.policy_acknowledgements WHERE user_id=actor AND policy_version=_version;
 RETURN saved;
END $receipt$;
REVOKE ALL ON FUNCTION legal_internal.acknowledge_draft(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION legal_internal.acknowledge_draft(uuid,text) TO authenticated;
CREATE FUNCTION public.acknowledge_beta_draft(_expected uuid,_version text)
RETURNS timestamptz LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT legal_internal.acknowledge_draft(_expected,_version) $$;
REVOKE ALL ON FUNCTION public.acknowledge_beta_draft(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.acknowledge_beta_draft(uuid,text) TO authenticated;

-- Support requests: private owner read, founder-only MFA handling, server timestamps.
CREATE TABLE public.support_tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('support','report','appeal','privacy')),
 listing_id uuid REFERENCES public.property_listings(id) ON DELETE SET NULL,
 message text NOT NULL CHECK(char_length(btrim(message)) BETWEEN 10 AND 1000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_review','resolved')),
 response text CHECK(response IS NULL OR char_length(btrim(response)) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(category='report' OR listing_id IS NULL)
);
CREATE INDEX support_tickets_owner_time ON public.support_tickets(user_id,created_at DESC);
CREATE INDEX support_tickets_status_time ON public.support_tickets(status,created_at DESC);
CREATE TABLE public.support_ticket_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL,
 previous_status text NOT NULL,
 next_status text NOT NULL,
 response text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets,public.support_ticket_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.support_tickets,public.support_ticket_audit TO authenticated;
CREATE POLICY support_owner_read ON public.support_tickets FOR SELECT TO authenticated
 USING(user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()));
CREATE POLICY support_founder_read ON public.support_tickets FOR SELECT TO authenticated
 USING((SELECT public.current_platform_founder()));
CREATE POLICY support_audit_founder_read ON public.support_ticket_audit FOR SELECT TO authenticated
 USING((SELECT public.current_platform_founder()));
CREATE FUNCTION legal_internal.create_support_ticket(_expected uuid,_category text,_listing uuid,_message text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $ticket$
DECLARE actor uuid:=auth.uid(); result uuid;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active owner required' USING ERRCODE='42501'; END IF;
 IF _category IS NULL OR _category NOT IN ('support','report','appeal','privacy')
 OR _message IS NULL OR char_length(btrim(_message)) NOT BETWEEN 10 AND 1000
 OR (_listing IS NOT NULL AND _category<>'report') THEN
  RAISE EXCEPTION 'Invalid support request' USING ERRCODE='22023'; END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Read committed required' USING ERRCODE='25000'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT public.is_active_member(actor) THEN RAISE EXCEPTION 'Active owner required' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.support_tickets WHERE user_id=actor AND created_at>now()-interval '1 hour')>=3
 OR (SELECT count(*) FROM public.support_tickets WHERE user_id=actor AND created_at>now()-interval '24 hours')>=5 THEN
  RAISE EXCEPTION 'Support rate limit' USING ERRCODE='54000'; END IF;
 IF _listing IS NOT NULL AND NOT public.listing_is_visible(_listing) THEN
  RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.support_tickets(user_id,category,listing_id,message)
 VALUES(actor,_category,_listing,btrim(_message)) RETURNING id INTO result;
 RETURN result;
END $ticket$;
CREATE FUNCTION legal_internal.resolve_support_ticket(_expected uuid,_ticket uuid,_from text,_to text,_response text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $resolve$
DECLARE actor uuid:=auth.uid(); item public.support_tickets;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.current_platform_founder() THEN
  RAISE EXCEPTION 'Founder MFA required' USING ERRCODE='42501'; END IF;
 IF _response IS NULL OR char_length(btrim(_response)) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Response required' USING ERRCODE='22023'; END IF;
 SELECT * INTO item FROM public.support_tickets WHERE id=_ticket FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ticket unavailable' USING ERRCODE='42501'; END IF;
 IF NOT public.current_platform_founder() THEN RAISE EXCEPTION 'Founder MFA required' USING ERRCODE='42501'; END IF;
 IF item.status IS DISTINCT FROM _from THEN RAISE EXCEPTION 'Ticket changed' USING ERRCODE='40001'; END IF;
 IF _to IS NULL OR NOT ((item.status='open' AND _to IN ('in_review','resolved')) OR (item.status='in_review' AND _to='resolved')) THEN
  RAISE EXCEPTION 'Invalid status transition' USING ERRCODE='22023'; END IF;
 UPDATE public.support_tickets SET status=_to,response=btrim(_response),updated_at=now() WHERE id=_ticket;
 INSERT INTO public.support_ticket_audit(ticket_id,actor_id,previous_status,next_status,response)
 VALUES(_ticket,actor,item.status,_to,btrim(_response));
 RETURN true;
END $resolve$;
REVOKE ALL ON FUNCTION legal_internal.create_support_ticket(uuid,text,uuid,text),
 legal_internal.resolve_support_ticket(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION legal_internal.create_support_ticket(uuid,text,uuid,text),
 legal_internal.resolve_support_ticket(uuid,uuid,text,text,text) TO authenticated;
CREATE FUNCTION public.create_beta_support_ticket(_expected uuid,_category text,_listing uuid,_message text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT legal_internal.create_support_ticket(_expected,_category,_listing,_message) $$;
CREATE FUNCTION public.resolve_beta_support_ticket(_expected uuid,_ticket uuid,_from text,_to text,_response text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT legal_internal.resolve_support_ticket(_expected,_ticket,_from,_to,_response) $$;
REVOKE ALL ON FUNCTION public.create_beta_support_ticket(uuid,text,uuid,text),
 public.resolve_beta_support_ticket(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_beta_support_ticket(uuid,text,uuid,text),
 public.resolve_beta_support_ticket(uuid,uuid,text,text,text) TO authenticated;
COMMIT;
