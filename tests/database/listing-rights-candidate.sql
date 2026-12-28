-- Disposable candidate only. Existing quota, moderation and owner checks remain authoritative.
-- Never silently grandfather content without receipts during adoption.
LOCK TABLE public.property_listings IN SHARE ROW EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM public.property_listings WHERE status='published') THEN
  RAISE EXCEPTION 'Unlist and review existing publications before adoption' USING ERRCODE='55000';
 END IF;
END $guard$;

CREATE TABLE public.listing_rights_receipts(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 listing_id uuid NOT NULL,
 agent_id uuid NOT NULL,
 listing_version timestamptz NOT NULL,
 photo_ids uuid[] NOT NULL,
 declaration text NOT NULL CHECK(declaration='listing-rights-v1'),
 declared_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.listing_rights_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_rights_receipts FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.set_listing_publication(uuid,boolean) RENAME TO apply_listing_publication_private;
REVOKE ALL ON FUNCTION public.apply_listing_publication_private(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.set_listing_publication(_listing_id uuid,_publish boolean)
RETURNS public.property_listings LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF _publish IS DISTINCT FROM false THEN RAISE EXCEPTION 'Declaration required' USING ERRCODE='42501'; END IF;
 RETURN public.apply_listing_publication_private(_listing_id,false);
END $$;

CREATE FUNCTION public.publish_authorized_listing(_listing_id uuid,_expected uuid,_version timestamptz,_rights text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row_data public.property_listings;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR _rights IS DISTINCT FROM 'listing-rights-v1'
 OR NOT public.is_active_member(_expected) THEN RAISE EXCEPTION 'Declaration required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=_expected FOR UPDATE;
 SELECT * INTO row_data FROM public.property_listings WHERE id=_listing_id AND agent_id=_expected FOR UPDATE;
 IF NOT FOUND OR row_data.updated_at IS DISTINCT FROM _version OR row_data.status='published' THEN
 RAISE EXCEPTION 'Stale listing' USING ERRCODE='22023'; END IF;
 IF translate(normalize(concat_ws(' ',row_data.title,row_data.street_label,row_data.description),NFKC),chr(8203)||chr(8204)||chr(8205)||chr(65279),'')
 ~* '(https?://|www[.]|591[.]com[.]tw|leju[.]com[.]tw|rakuya[.]com[.]tw|housefun[.]com[.]tw|sinyi[.]com[.]tw|yungching[.]com[.]tw|taiwanhouse[.]com[.]tw|maps[.]app[.]goo[.]gl|[12][0-9][.][0-9]{4,}[,，[:space:]]+1[12][0-9][.][0-9]{4,}|1[12][0-9][.][0-9]{4,}[,，[:space:]]+[12][0-9][.][0-9]{4,})'
 THEN RAISE EXCEPTION 'External source or precise coordinates' USING ERRCODE='22023'; END IF;
 PERFORM public.apply_listing_publication_private(_listing_id,true);
 INSERT INTO public.listing_rights_receipts(listing_id,agent_id,listing_version,declaration,photo_ids)
 VALUES(_listing_id,_expected,_version,_rights,ARRAY(SELECT id FROM public.listing_photos WHERE listing_id=_listing_id AND ready ORDER BY id));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_listing_publication(uuid,boolean),public.publish_authorized_listing(uuid,uuid,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_listing_publication(uuid,boolean),public.publish_authorized_listing(uuid,uuid,timestamptz,text) TO authenticated;

-- The old now() trigger reused the transaction timestamp. A stale declaration
-- must fail even if two edits complete in one transaction or out of start order.
CREATE OR REPLACE FUNCTION public.touch_property_listing() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $touch$
BEGIN
 NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
 RETURN NEW;
END $touch$;

CREATE FUNCTION public.guard_photo_declaration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE target uuid;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.id IS DISTINCT FROM OLD.id)
 THEN RAISE EXCEPTION 'Photo identity cannot change' USING ERRCODE='42501'; END IF;
 target:=CASE WHEN TG_OP='DELETE' THEN OLD.listing_id ELSE NEW.listing_id END;
 -- Serializes against publish_authorized_listing and invalidates the checkbox revision.
 UPDATE public.property_listings SET updated_at=clock_timestamp()
 WHERE id=target AND status IN ('draft','unlisted');
 IF NOT FOUND THEN RAISE EXCEPTION 'Unlist before editing photos' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION public.guard_photo_declaration() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_photo_declaration BEFORE INSERT OR UPDATE OR DELETE ON public.listing_photos
 FOR EACH ROW EXECUTE FUNCTION public.guard_photo_declaration();
