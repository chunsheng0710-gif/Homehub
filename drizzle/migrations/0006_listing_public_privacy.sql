-- Additive privacy hardening. The detector is deliberately conservative, not a complete DLP system.
CREATE FUNCTION public.listing_text_has_private_address(_value text,_address text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=''
AS $privacy$
 SELECT coalesce(
  regexp_replace(lower(translate(_value,'０１２３４５６７８９','0123456789')),'[[:space:][:punct:]　－，。]','','g')
   ~ '[0-9]+(號|号|室)' OR
  (char_length(regexp_replace(lower(translate(_address,'０１２３４５６７８９','0123456789')),'[[:space:][:punct:]　－，。]','','g'))>0
   AND position(regexp_replace(lower(translate(_address,'０１２３４５６７８９','0123456789')),'[[:space:][:punct:]　－，。]','','g')
   in regexp_replace(lower(translate(_value,'０１２３４５６７８９','0123456789')),'[[:space:][:punct:]　－，。]','','g'))>0),false)
$privacy$;
REVOKE ALL ON FUNCTION public.listing_text_has_private_address(text,text) FROM PUBLIC,anon,authenticated,service_role;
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
   'bedrooms','living_rooms','bathrooms','floor','total_floors','building_age_years','has_parking','description'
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
   price_twd,area_ping,bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description)
  VALUES(_owner,_row.title,_row.transaction_type,_row.property_type,_row.city,_row.district,_row.street_label,
   _row.price_twd,_row.area_ping,_row.bedrooms,_row.living_rooms,_row.bathrooms,_row.floor,_row.total_floors,
   _row.building_age_years,_row.has_parking,_row.description) RETURNING id INTO _id;
 ELSE
  UPDATE public.property_listings SET title=_row.title,transaction_type=_row.transaction_type,
   property_type=_row.property_type,city=_row.city,district=_row.district,street_label=_row.street_label,
   price_twd=_row.price_twd,area_ping=_row.area_ping,bedrooms=_row.bedrooms,living_rooms=_row.living_rooms,
   bathrooms=_row.bathrooms,floor=_row.floor,total_floors=_row.total_floors,building_age_years=_row.building_age_years,
   has_parking=_row.has_parking,description=_row.description
  WHERE id=_listing_id AND agent_id=_owner AND status IN ('draft','unlisted') RETURNING id INTO _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Editable listing unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO public.property_listing_addresses(listing_id,exact_address) VALUES(_id,btrim(_exact_address))
 ON CONFLICT(listing_id) DO UPDATE SET exact_address=excluded.exact_address;
 RETURN _id;
END $draft$;

-- Guard existing drafts as well, before publication; unsafe existing public rows are hidden.
CREATE OR REPLACE FUNCTION public.listing_is_visible(_listing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $visible$
 SELECT EXISTS (
 SELECT 1 FROM public.property_listings l
 JOIN public.property_listing_addresses a ON a.listing_id=l.id
 WHERE l.id=_listing AND l.status='published' AND public.listing_owner_eligible(l.agent_id)
 AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY[l.title,l.city,l.district,l.street_label,l.description]) f(value)
 WHERE public.listing_text_has_private_address(value,a.exact_address))
 )
$visible$;
CREATE FUNCTION public.guard_listing_publication_privacy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $guard$
BEGIN
 IF NEW.status='published' AND EXISTS (
 SELECT 1 FROM public.property_listing_addresses a,
 unnest(ARRAY[NEW.title,NEW.city,NEW.district,NEW.street_label,NEW.description]) f(value)
 WHERE a.listing_id=NEW.id AND public.listing_text_has_private_address(value,a.exact_address)
 ) THEN RAISE EXCEPTION 'Private address in public fields' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION public.guard_listing_publication_privacy() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER listing_publication_privacy BEFORE UPDATE ON public.property_listings
FOR EACH ROW EXECUTE FUNCTION public.guard_listing_publication_privacy();
