-- Founder-only listing moderation; no production execution or automatic publication.
CREATE TABLE public.listing_moderation_blocks (
 listing_id uuid PRIMARY KEY REFERENCES public.property_listings(id) ON DELETE RESTRICT,
 blocked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.listing_moderation_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('block','release')),
 reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.listing_moderation_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_moderation_blocks,public.listing_moderation_audit
 FROM PUBLIC,anon,authenticated,service_role;

-- Every publication write is covered, including existing security-definer RPCs.
CREATE FUNCTION public.guard_moderated_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF NEW.status='published' AND EXISTS(
  SELECT 1 FROM public.listing_moderation_blocks WHERE listing_id=NEW.id
 ) THEN
  RAISE EXCEPTION 'Listing blocked by moderation' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_moderated_publication() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_moderated_publication BEFORE INSERT OR UPDATE ON public.property_listings
 FOR EACH ROW EXECUTE FUNCTION public.guard_moderated_publication();

CREATE FUNCTION public.set_founder_listing_block(
 _expected uuid,_listing uuid,_block boolean,_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; changed integer;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
 OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF _listing IS NULL OR _block IS NULL OR _reason IS NULL
 OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid moderation request' USING ERRCODE='22023';
 END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Moderation requires read committed' USING ERRCODE='25000';
 END IF;
 -- Serialize with existing publication and draft editing on this listing row.
 PERFORM 1 FROM public.property_listings WHERE id=_listing FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501'; END IF;
 IF _block THEN
  INSERT INTO public.listing_moderation_blocks(listing_id) VALUES(_listing)
  ON CONFLICT(listing_id) DO NOTHING;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed>0 THEN
   UPDATE public.property_listings SET status='unlisted' WHERE id=_listing;
  END IF;
 ELSE
  DELETE FROM public.listing_moderation_blocks WHERE listing_id=_listing;
  GET DIAGNOSTICS changed=ROW_COUNT;
 END IF;
 IF changed>0 THEN
  INSERT INTO public.listing_moderation_audit(listing_id,actor_id,action,reason)
  VALUES(_listing,actor,CASE WHEN _block THEN 'block' ELSE 'release' END,btrim(_reason));
 END IF;
 RETURN changed>0;
END $fn$;
REVOKE ALL ON FUNCTION public.set_founder_listing_block(uuid,uuid,boolean,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_founder_listing_block(uuid,uuid,boolean,text) TO authenticated;
