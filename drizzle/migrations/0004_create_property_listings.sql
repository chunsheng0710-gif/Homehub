-- Phase 3.1: additive migration. No production execution authorized.
CREATE TYPE public.listing_transaction AS ENUM ('sale','rent');
CREATE TYPE public.listing_property_type AS ENUM ('apartment','elevator_building','townhouse','walkup','studio');
CREATE TYPE public.listing_status AS ENUM ('draft','published','unlisted');
CREATE TABLE public.property_listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
 transaction_type public.listing_transaction NOT NULL,
 property_type public.listing_property_type NOT NULL,
 city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 1 AND 50),
 district text NOT NULL CHECK (char_length(btrim(district)) BETWEEN 1 AND 50),
 street_label text NOT NULL CHECK (char_length(btrim(street_label)) BETWEEN 1 AND 120),
 price_twd bigint NOT NULL CHECK (price_twd BETWEEN 1 AND 100000000000),
 area_ping numeric(10,2) NOT NULL CHECK (area_ping > 0 AND area_ping <= 100000),
 bedrooms smallint NOT NULL DEFAULT 0 CHECK (bedrooms BETWEEN 0 AND 100),
 living_rooms smallint NOT NULL DEFAULT 0 CHECK (living_rooms BETWEEN 0 AND 100),
 bathrooms smallint NOT NULL DEFAULT 0 CHECK (bathrooms BETWEEN 0 AND 100),
 floor smallint CHECK (floor BETWEEN -20 AND 200),
 total_floors smallint CHECK (total_floors BETWEEN 1 AND 200),
 building_age_years smallint CHECK (building_age_years BETWEEN 0 AND 300),
 has_parking boolean NOT NULL DEFAULT false,
 description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 10000),
 status public.listing_status NOT NULL DEFAULT 'draft',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 published_at timestamptz,
 CHECK (floor IS NULL OR total_floors IS NULL OR floor <= total_floors)
);
COMMENT ON COLUMN public.property_listings.price_twd IS 'Total TWD for sale; monthly TWD for rent';
COMMENT ON COLUMN public.property_listings.street_label IS 'Public street-level address only; no unit or private contact information';
CREATE INDEX property_listings_owner_status_idx ON public.property_listings(agent_id,status);
CREATE INDEX property_listings_search_idx ON public.property_listings(transaction_type,city,district,price_twd) WHERE status='published';
CREATE INDEX property_listings_recent_idx ON public.property_listings(published_at DESC) WHERE status='published';

-- Private exact address, isolated from public listing rows.
CREATE TABLE public.property_listing_addresses (
 listing_id uuid PRIMARY KEY REFERENCES public.property_listings(id) ON DELETE CASCADE,
 exact_address text NOT NULL CHECK (char_length(btrim(exact_address)) BETWEEN 1 AND 300)
);
ALTER TABLE public.property_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_listing_addresses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_listings, public.property_listing_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.property_listings TO anon, authenticated;
GRANT SELECT ON public.property_listing_addresses TO authenticated;
GRANT INSERT (agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description) ON public.property_listings TO authenticated;
GRANT UPDATE (title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description) ON public.property_listings TO authenticated;
GRANT INSERT (listing_id,exact_address), UPDATE (exact_address) ON public.property_listing_addresses TO authenticated;

CREATE FUNCTION public.listing_owner_eligible(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $eligible$
 SELECT EXISTS (
 SELECT 1 FROM public.profiles p
 JOIN public.user_roles r ON r.user_id=p.id AND r.role='agent'
 JOIN public.agent_applications a ON a.user_id=p.id AND a.status='approved'
 JOIN public.founding_agent_benefits b ON b.user_id=p.id
 WHERE p.id=_owner AND p.status='active' AND b.starts_at<=now() AND b.ends_at>now()
 )
$eligible$;
REVOKE ALL ON FUNCTION public.listing_owner_eligible(uuid) FROM PUBLIC, anon, authenticated, service_role;
-- Public predicate accepts listing ID, not a member ID, and only discloses visibility.
CREATE FUNCTION public.listing_is_visible(_listing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $visible$
 SELECT EXISTS (SELECT 1 FROM public.property_listings l WHERE l.id=_listing AND l.status='published' AND public.listing_owner_eligible(l.agent_id))
$visible$;
REVOKE ALL ON FUNCTION public.listing_is_visible(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.listing_is_visible(uuid) TO anon, authenticated;
CREATE POLICY listing_public_read ON public.property_listings FOR SELECT TO anon,authenticated
 USING (status='published' AND public.listing_is_visible(id));
CREATE POLICY listing_owner_read ON public.property_listings FOR SELECT TO authenticated
 USING (agent_id=(SELECT auth.uid()) AND public.has_role((SELECT auth.uid()),'agent'));
CREATE POLICY listing_admin_read ON public.property_listings FOR SELECT TO authenticated
 USING (public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY listing_owner_insert ON public.property_listings FOR INSERT TO authenticated
 WITH CHECK (agent_id=(SELECT auth.uid()) AND status='draft' AND public.has_role((SELECT auth.uid()),'agent'));
CREATE POLICY listing_owner_edit ON public.property_listings FOR UPDATE TO authenticated
 USING (agent_id=(SELECT auth.uid()) AND status IN ('draft','unlisted') AND public.has_role((SELECT auth.uid()),'agent'))
 WITH CHECK (agent_id=(SELECT auth.uid()) AND status IN ('draft','unlisted') AND public.has_role((SELECT auth.uid()),'agent'));
CREATE POLICY listing_private_address_read ON public.property_listing_addresses FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.property_listings l WHERE l.id=listing_id AND l.agent_id=(SELECT auth.uid()) AND public.has_role((SELECT auth.uid()),'agent')) OR public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY listing_private_address_insert ON public.property_listing_addresses FOR INSERT TO authenticated
 WITH CHECK (EXISTS (SELECT 1 FROM public.property_listings l WHERE l.id=listing_id AND l.agent_id=(SELECT auth.uid()) AND l.status IN ('draft','unlisted') AND public.has_role((SELECT auth.uid()),'agent')));
CREATE POLICY listing_private_address_update ON public.property_listing_addresses FOR UPDATE TO authenticated
 USING (EXISTS (SELECT 1 FROM public.property_listings l WHERE l.id=listing_id AND l.agent_id=(SELECT auth.uid()) AND l.status IN ('draft','unlisted') AND public.has_role((SELECT auth.uid()),'agent')))
 WITH CHECK (EXISTS (SELECT 1 FROM public.property_listings l WHERE l.id=listing_id AND l.agent_id=(SELECT auth.uid()) AND l.status IN ('draft','unlisted') AND public.has_role((SELECT auth.uid()),'agent')));

CREATE FUNCTION public.touch_property_listing() RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $touch$ BEGIN NEW.updated_at=now(); RETURN NEW; END $touch$;
CREATE TRIGGER property_listing_touch BEFORE UPDATE ON public.property_listings FOR EACH ROW EXECUTE FUNCTION public.touch_property_listing();

-- Publishing is RPC-only. Lock a per-owner profile row before counting.
-- READ COMMITTED is required so a waiter sees the preceding committed publication.
CREATE FUNCTION public.set_listing_publication(_listing_id uuid,_publish boolean)
RETURNS public.property_listings LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $publish$
DECLARE
 _owner uuid := auth.uid();
 _listing public.property_listings;
 _limit integer;
BEGIN
 IF _owner IS NULL OR _publish IS NULL OR NOT public.has_role(_owner,'agent') THEN
  RAISE EXCEPTION 'Active agent required' USING ERRCODE='42501';
 END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Publication requires read committed' USING ERRCODE='25000';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=_owner FOR UPDATE;
 IF NOT public.has_role(_owner,'agent') THEN RAISE EXCEPTION 'Active agent required' USING ERRCODE='42501'; END IF;
 SELECT * INTO _listing FROM public.property_listings WHERE id=_listing_id AND agent_id=_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501'; END IF;
 IF NOT _publish THEN
  UPDATE public.property_listings SET status='unlisted' WHERE id=_listing_id RETURNING * INTO _listing;
  RETURN _listing;
 END IF;
 IF NOT public.listing_owner_eligible(_owner) THEN
  RAISE EXCEPTION 'No active publishing entitlement' USING ERRCODE='42501';
 END IF;
 SELECT max_concurrent_listings INTO _limit FROM public.founding_agent_benefits WHERE user_id=_owner;
 IF _listing.status='published' THEN RETURN _listing; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.property_listing_addresses WHERE listing_id=_listing_id) THEN
  RAISE EXCEPTION 'Exact address required' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(*) FROM public.property_listings WHERE agent_id=_owner AND status='published') >= _limit THEN
  RAISE EXCEPTION 'Published listing quota exceeded' USING ERRCODE='23514';
 END IF;
 UPDATE public.property_listings SET status='published',published_at=now() WHERE id=_listing_id RETURNING * INTO _listing;
 RETURN _listing;
END $publish$;
REVOKE ALL ON FUNCTION public.set_listing_publication(uuid,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_listing_publication(uuid,boolean) TO authenticated;
