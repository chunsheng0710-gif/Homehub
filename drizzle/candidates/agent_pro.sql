-- Candidate only; tested inside a rolled-back disposable database transaction.
-- Never expose private profile ownership, application contact fields or CRM information.
CREATE SCHEMA agent_pro_private;
REVOKE ALL ON SCHEMA agent_pro_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA agent_pro_private TO anon,authenticated;

CREATE TABLE public.agent_pro_cards (
 owner_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
 card_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 public_name text NOT NULL CHECK(char_length(btrim(public_name)) BETWEEN 1 AND 50),
 bio text NOT NULL DEFAULT '' CHECK(char_length(bio)<=500),
 opted_in boolean NOT NULL DEFAULT false,
 show_listings boolean NOT NULL DEFAULT false,
 consent_at timestamptz,
 CHECK(NOT opted_in OR consent_at IS NOT NULL)
);
CREATE TABLE agent_pro_private.verified_qualifications (
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 valid_until timestamptz NOT NULL
);
ALTER TABLE agent_pro_private.verified_qualifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agent_pro_private.verified_qualifications FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION agent_pro_private.stamp_card_consent() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 NEW.consent_at := CASE WHEN NEW.opted_in THEN now() ELSE NULL END;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION agent_pro_private.stamp_card_consent() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER agent_pro_card_consent BEFORE INSERT OR UPDATE ON public.agent_pro_cards
 FOR EACH ROW EXECUTE FUNCTION agent_pro_private.stamp_card_consent();

CREATE TABLE public.agent_pro_clients (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
 client_label text NOT NULL CHECK(char_length(btrim(client_label)) BETWEEN 1 AND 80),
 needs text NOT NULL DEFAULT '' CHECK(char_length(needs)<=2000),
 stage text NOT NULL DEFAULT 'new' CHECK(stage IN ('new','contacted','viewing','negotiating','closed')),
 follow_up_on date,
 notes text NOT NULL DEFAULT '' CHECK(char_length(notes)<=2000),
 consent_confirmed boolean NOT NULL CHECK(consent_confirmed),
 consent_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_pro_clients_owner_followup ON public.agent_pro_clients(owner_id,follow_up_on,id);

-- Owner-only RLS, including against ordinary admins. No public or service grants.
DO $policies$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['agent_pro_cards','agent_pro_clients'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT,DELETE ON public.%I TO authenticated',t);
  EXECUTE format('CREATE POLICY own_agent_only ON public.%I FOR ALL TO authenticated
   USING (owner_id=(SELECT auth.uid()) AND public.has_role((SELECT auth.uid()),''agent'')
    AND EXISTS(SELECT 1 FROM public.agent_applications a WHERE a.user_id=(SELECT auth.uid()) AND a.status=''approved''))
   WITH CHECK (owner_id=(SELECT auth.uid()) AND public.has_role((SELECT auth.uid()),''agent'')
    AND EXISTS(SELECT 1 FROM public.agent_applications a WHERE a.user_id=(SELECT auth.uid()) AND a.status=''approved''))',t);
 END LOOP;
END $policies$;
GRANT INSERT(public_name,bio,opted_in,show_listings),UPDATE(public_name,bio,opted_in,show_listings)
 ON public.agent_pro_cards TO authenticated;
GRANT INSERT(client_label,needs,stage,follow_up_on,notes,consent_confirmed),
 UPDATE(client_label,needs,stage,follow_up_on,notes) ON public.agent_pro_clients TO authenticated;

-- Intentionally public read of an explicitly consented card by opaque UUID.
-- The privileged implementation lives outside the exposed API schema.
-- Live eligibility checks prevent stale approval, suspension, or expiry from leaking a card.
CREATE FUNCTION agent_pro_private.read_card(_card uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object(
  'cardId', c.card_id, 'publicName', c.public_name, 'bio', c.bio,
  'brokerageName', a.brokerage_name,
  'listings', CASE WHEN c.show_listings THEN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',q.id,'title',q.title) ORDER BY q.published_at DESC NULLS LAST,q.id)
    FROM (SELECT l.id,l.title,l.published_at FROM public.property_listings l
      WHERE l.agent_id=c.owner_id AND public.listing_is_visible(l.id)
      ORDER BY l.published_at DESC NULLS LAST,l.id LIMIT 50) q
  ),'[]'::jsonb) ELSE '[]'::jsonb END
 )
 FROM public.agent_pro_cards c
 JOIN public.profiles p ON p.id=c.owner_id AND p.status='active'
 JOIN public.agent_applications a ON a.user_id=c.owner_id AND a.status='approved'
 JOIN public.user_roles r ON r.user_id=c.owner_id AND r.role='agent'
 JOIN agent_pro_private.verified_qualifications v ON v.owner_id=c.owner_id AND v.valid_until>now()
 WHERE c.card_id=_card AND c.opted_in AND c.consent_at IS NOT NULL
 AND nullif(btrim(a.brokerage_name),'') IS NOT NULL
$fn$;
REVOKE ALL ON FUNCTION agent_pro_private.read_card(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION agent_pro_private.read_card(uuid) TO anon,authenticated;
CREATE FUNCTION public.get_agent_pro_card(_card uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT agent_pro_private.read_card(_card)
$fn$;
REVOKE ALL ON FUNCTION public.get_agent_pro_card(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_agent_pro_card(uuid) TO anon,authenticated;
