-- Phase 5.5 candidate only; do not deploy to hosted Supabase.
BEGIN;
CREATE TABLE public.policy_acknowledgements (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
 policy_version text NOT NULL CHECK (policy_version = 'beta-draft-2026-12-20-v0.1'),
 document_revision text NOT NULL DEFAULT 'e52bca2832f35a2a9bb213d4bed1e27e0f71fca6',
 acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (user_id,policy_version)
);
ALTER TABLE public.policy_acknowledgements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.policy_acknowledgements FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.policy_acknowledgements TO authenticated;
GRANT INSERT(policy_version) ON public.policy_acknowledgements TO authenticated;
CREATE POLICY acknowledgement_read ON public.policy_acknowledgements FOR SELECT TO authenticated
 USING (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()));
CREATE POLICY acknowledgement_insert ON public.policy_acknowledgements FOR INSERT TO authenticated
 WITH CHECK (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()));
-- Only the authenticated owner can record this draft receipt. No authorization or marketing consent.
CREATE SCHEMA legal_internal;
REVOKE ALL ON SCHEMA legal_internal FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA legal_internal TO anon,authenticated;
CREATE FUNCTION legal_internal.visible_brokerage_name(_listing uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $name$
 SELECT btrim(a.brokerage_name)
 FROM public.property_listings l
 JOIN public.agent_applications a ON a.user_id=l.agent_id AND a.status='approved'
 JOIN public.property_listing_addresses p ON p.listing_id=l.id
 WHERE l.id=_listing AND public.listing_is_visible(l.id)
 AND char_length(btrim(a.brokerage_name)) BETWEEN 1 AND 100
 AND a.brokerage_name !~ '[@[:cntrl:]]'
 AND translate(a.brokerage_name,'０１２３４５６７８９','0123456789') !~ '[0-9]{7,}'
 AND NOT public.listing_text_has_private_address(a.brokerage_name,p.exact_address)
$name$;
REVOKE ALL ON FUNCTION legal_internal.visible_brokerage_name(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION legal_internal.visible_brokerage_name(uuid) TO anon,authenticated;
-- Strict candidate projection; legacy API remains unchanged until coordinated release.
CREATE VIEW public.public_beta_property_listings WITH (security_invoker=true) AS
 SELECT p.*, legal_internal.visible_brokerage_name(p.id) AS brokerage_name
 FROM public.public_property_listings p
 WHERE legal_internal.visible_brokerage_name(p.id) IS NOT NULL;
REVOKE ALL ON public.public_beta_property_listings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.public_beta_property_listings TO anon,authenticated;
COMMIT;
