-- Optional structured public facts; preserve old rows and existing draft authorization.
ALTER TABLE public.property_listings
 ADD COLUMN main_area_ping numeric(10,2) CHECK (main_area_ping BETWEEN 0 AND 100000),
 ADD COLUMN ancillary_area_ping numeric(10,2) CHECK (ancillary_area_ping BETWEEN 0 AND 100000),
 ADD COLUMN shared_area_ping numeric(10,2) CHECK (shared_area_ping BETWEEN 0 AND 100000),
 ADD COLUMN parking_area_ping numeric(10,2) CHECK (parking_area_ping BETWEEN 0 AND 100000),
 ADD COLUMN management_fee_monthly integer CHECK (management_fee_monthly BETWEEN 0 AND 1000000),
 ADD COLUMN deposit_months numeric(3,1) CHECK (deposit_months BETWEEN 0 AND 2),
 ADD COLUMN minimum_lease_months integer CHECK (minimum_lease_months BETWEEN 1 AND 120),
 ADD COLUMN pets_allowed boolean,
 ADD COLUMN smoking_allowed boolean,
 ADD CONSTRAINT listing_rental_details_only CHECK (transaction_type='rent' OR (deposit_months IS NULL AND minimum_lease_months IS NULL AND pets_allowed IS NULL AND smoking_allowed IS NULL));
CREATE OR REPLACE FUNCTION public.save_listing_draft(_listing_id uuid, _fields jsonb, _exact_address text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $draft$
DECLARE
 _owner uuid := auth.uid();
 _row public.property_listings;
 _id uuid;
BEGIN
 IF _owner IS NULL OR NOT public.has_role(_owner,'agent') THEN
  RAISE EXCEPTION 'Active agent required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=_owner FOR UPDATE;
 IF NOT public.has_role(_owner,'agent') OR NOT EXISTS (
  SELECT 1 FROM public.agent_applications WHERE user_id=_owner AND status='approved'
 ) THEN RAISE EXCEPTION 'Approved agent required' USING ERRCODE='42501'; END IF;
 IF _fields IS NULL OR jsonb_typeof(_fields)<>'object' OR EXISTS (
  SELECT 1 FROM jsonb_object_keys(_fields) k WHERE k NOT IN (
   'title','transaction_type','property_type','city','district','street_label','price_twd','area_ping',
   'bedrooms','living_rooms','bathrooms','floor','total_floors','building_age_years','has_parking','description',
   'main_area_ping','ancillary_area_ping','shared_area_ping','parking_area_ping','management_fee_monthly','deposit_months','minimum_lease_months','pets_allowed','smoking_allowed'
  )
 ) THEN RAISE EXCEPTION 'Invalid listing fields' USING ERRCODE='22023'; END IF;
 IF _exact_address IS NULL OR char_length(btrim(_exact_address)) NOT BETWEEN 1 AND 300 THEN
  RAISE EXCEPTION 'Exact address required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO _row FROM jsonb_populate_record(NULL::public.property_listings,_fields);
 IF EXISTS (
  SELECT 1 FROM unnest(ARRAY[_row.title,_row.city,_row.district,_row.street_label,_row.description]) AS f(value)
  WHERE public.listing_text_has_private_address(value,_exact_address)
 ) THEN RAISE EXCEPTION 'Private address in public fields' USING ERRCODE='22023'; END IF;
 IF _listing_id IS NULL THEN
  INSERT INTO public.property_listings(agent_id,title,transaction_type,property_type,city,district,street_label,
   price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,
   main_area_ping,ancillary_area_ping,shared_area_ping,parking_area_ping,management_fee_monthly,deposit_months,minimum_lease_months,pets_allowed,smoking_allowed)
  VALUES(_owner,_row.title,_row.transaction_type,_row.property_type,_row.city,_row.district,_row.street_label,
   _row.price_twd,_row.area_ping,_row.bedrooms,_row.living_rooms,_row.bathrooms,_row.floor,_row.total_floors,
   _row.building_age_years,_row.has_parking,_row.description,
   _row.main_area_ping,_row.ancillary_area_ping,_row.shared_area_ping,_row.parking_area_ping,_row.management_fee_monthly,_row.deposit_months,_row.minimum_lease_months,_row.pets_allowed,_row.smoking_allowed) RETURNING id INTO _id;
 ELSE
  UPDATE public.property_listings SET title=_row.title,transaction_type=_row.transaction_type,
   property_type=_row.property_type,city=_row.city,district=_row.district,street_label=_row.street_label,
   price_twd=_row.price_twd,area_ping=_row.area_ping,bedrooms=_row.bedrooms,living_rooms=_row.living_rooms,
   bathrooms=_row.bathrooms,floor=_row.floor,total_floors=_row.total_floors,building_age_years=_row.building_age_years,
   has_parking=_row.has_parking,description=_row.description,
   main_area_ping=CASE WHEN _fields ? 'main_area_ping' THEN _row.main_area_ping ELSE main_area_ping END,
   ancillary_area_ping=CASE WHEN _fields ? 'ancillary_area_ping' THEN _row.ancillary_area_ping ELSE ancillary_area_ping END,
   shared_area_ping=CASE WHEN _fields ? 'shared_area_ping' THEN _row.shared_area_ping ELSE shared_area_ping END,
   parking_area_ping=CASE WHEN _fields ? 'parking_area_ping' THEN _row.parking_area_ping ELSE parking_area_ping END,
   management_fee_monthly=CASE WHEN _fields ? 'management_fee_monthly' THEN _row.management_fee_monthly ELSE management_fee_monthly END,
   deposit_months=CASE WHEN _row.transaction_type='sale' THEN NULL WHEN _fields ? 'deposit_months' THEN _row.deposit_months ELSE deposit_months END,
   minimum_lease_months=CASE WHEN _row.transaction_type='sale' THEN NULL WHEN _fields ? 'minimum_lease_months' THEN _row.minimum_lease_months ELSE minimum_lease_months END,
   pets_allowed=CASE WHEN _row.transaction_type='sale' THEN NULL WHEN _fields ? 'pets_allowed' THEN _row.pets_allowed ELSE pets_allowed END,
   smoking_allowed=CASE WHEN _row.transaction_type='sale' THEN NULL WHEN _fields ? 'smoking_allowed' THEN _row.smoking_allowed ELSE smoking_allowed END
  WHERE id=_listing_id AND agent_id=_owner AND status IN ('draft','unlisted') RETURNING id INTO _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Editable listing unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO public.property_listing_addresses(listing_id,exact_address) VALUES(_id,btrim(_exact_address))
 ON CONFLICT(listing_id) DO UPDATE SET exact_address=excluded.exact_address;
 RETURN _id;
END $draft$;

-- Explicit public projection independent of owner/admin read privileges.
CREATE OR REPLACE VIEW public.public_property_listings WITH (security_invoker=true) AS
SELECT id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,
 bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,published_at,updated_at,
 main_area_ping,ancillary_area_ping,shared_area_ping,parking_area_ping,management_fee_monthly,deposit_months,minimum_lease_months,pets_allowed,smoking_allowed
FROM public.property_listings
WHERE status='published' AND public.listing_is_visible(id);
REVOKE ALL ON public.public_property_listings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.public_property_listings TO anon,authenticated;
