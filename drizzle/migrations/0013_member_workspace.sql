-- Phase 3.6: private consumer workspace. No public or admin access.
CREATE TABLE public.member_favorites (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id,listing_id)
);
CREATE TABLE public.member_saved_searches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
 transaction_type public.listing_transaction NOT NULL,
 filters jsonb NOT NULL CHECK (jsonb_typeof(filters)='object' AND octet_length(filters::text)<=4096),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.member_recent_views (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE CASCADE,
 viewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id,listing_id)
);
CREATE INDEX member_favorites_recent ON public.member_favorites(user_id,created_at DESC);
CREATE INDEX member_saved_searches_recent ON public.member_saved_searches(user_id,created_at DESC);
CREATE INDEX member_recent_views_recent ON public.member_recent_views(user_id,viewed_at DESC);
DO $policy$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['member_favorites','member_saved_searches','member_recent_views'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',t);
  EXECUTE format('GRANT SELECT, DELETE ON public.%I TO authenticated',t);
  EXECUTE format('CREATE POLICY own_active_read ON public.%I FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()))',t);
  EXECUTE format('CREATE POLICY own_active_delete ON public.%I FOR DELETE TO authenticated USING (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()))',t);
  EXECUTE format('CREATE POLICY own_active_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active())) WITH CHECK (user_id=(SELECT auth.uid()) AND (SELECT public.current_member_active()))',t);
 END LOOP;
END $policy$;

-- All writes derive owner from session; serialize per member to enforce limits.
CREATE FUNCTION public.lock_member_workspace(_expected uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE u uuid := auth.uid();
BEGIN
 IF u IS NULL OR u IS DISTINCT FROM _expected OR NOT public.is_active_member(u) THEN
  RAISE EXCEPTION 'Active matching session required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=u FOR UPDATE;
 IF NOT public.is_active_member(u) THEN RAISE EXCEPTION 'Active member required' USING ERRCODE='42501'; END IF;
 RETURN u;
END $fn$;
REVOKE ALL ON FUNCTION public.lock_member_workspace(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.set_member_favorite(_expected uuid,_listing uuid,_save boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE u uuid := public.lock_member_workspace(_expected);
BEGIN
 IF _save IS NULL OR _listing IS NULL THEN RAISE EXCEPTION 'Invalid favorite' USING ERRCODE='22023'; END IF;
 IF NOT _save THEN
  DELETE FROM public.member_favorites WHERE user_id=u AND listing_id=_listing;
  RETURN false;
 END IF;
 IF NOT public.listing_is_visible(_listing) THEN RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.member_favorites WHERE user_id=u AND listing_id=_listing) THEN RETURN true; END IF;
 IF (SELECT count(*) FROM public.member_favorites WHERE user_id=u)>=200 THEN RAISE EXCEPTION 'Favorite limit' USING ERRCODE='23514'; END IF;
 INSERT INTO public.member_favorites(user_id,listing_id) VALUES(u,_listing);
 RETURN true;
END $fn$;

CREATE FUNCTION public.save_member_search(_expected uuid,_label text,_mode public.listing_transaction,_filters jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE u uuid := public.lock_member_workspace(_expected); result uuid; k text; v jsonb; n numeric;
BEGIN
 IF _label IS NULL OR char_length(btrim(_label)) NOT BETWEEN 1 AND 80 OR _mode IS NULL
 OR _filters IS NULL OR jsonb_typeof(_filters)<>'object' OR octet_length(_filters::text)>4096 THEN
  RAISE EXCEPTION 'Invalid search' USING ERRCODE='22023';
 END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(_filters) LOOP
  IF k IN ('city','district','q') THEN
   IF jsonb_typeof(v)<>'string' OR char_length(v#>>'{}') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid search text' USING ERRCODE='22023'; END IF;
  ELSIF k='type' THEN
   IF jsonb_typeof(v)<>'string' OR v#>>'{}' NOT IN ('apartment','elevator_building','townhouse','walkup','studio') THEN RAISE EXCEPTION 'Invalid type' USING ERRCODE='22023'; END IF;
  ELSIF k='sort' THEN
   IF jsonb_typeof(v)<>'string' OR v#>>'{}' NOT IN ('latest','price_asc','price_desc','area_desc') THEN RAISE EXCEPTION 'Invalid sort' USING ERRCODE='22023'; END IF;
  ELSIF k IN ('minPrice','maxPrice','minArea','maxArea','beds') THEN
   IF jsonb_typeof(v)<>'number' THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
   n := (v#>>'{}')::numeric;
   IF n<0 OR n>(CASE WHEN k='beds' THEN 100 WHEN k IN ('minArea','maxArea') THEN 100000 ELSE 100000000000 END)
    OR (k IN ('beds','minPrice','maxPrice') AND n<>trunc(n)) THEN RAISE EXCEPTION 'Invalid range' USING ERRCODE='22023'; END IF;
  ELSE RAISE EXCEPTION 'Unknown filter' USING ERRCODE='22023';
  END IF;
 END LOOP;
 IF (_filters->>'minPrice')::numeric > (_filters->>'maxPrice')::numeric OR (_filters->>'minArea')::numeric > (_filters->>'maxArea')::numeric THEN
  RAISE EXCEPTION 'Reversed range' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(*) FROM public.member_saved_searches WHERE user_id=u)>=30 THEN RAISE EXCEPTION 'Saved search limit' USING ERRCODE='23514'; END IF;
 INSERT INTO public.member_saved_searches(user_id,label,transaction_type,filters) VALUES(u,btrim(_label),_mode,_filters) RETURNING id INTO result;
 RETURN result;
END $fn$;

CREATE FUNCTION public.record_member_view(_expected uuid,_listing uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE u uuid := public.lock_member_workspace(_expected);
BEGIN
 IF _listing IS NULL OR NOT public.listing_is_visible(_listing) THEN RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.member_recent_views(user_id,listing_id) VALUES(u,_listing)
 ON CONFLICT(user_id,listing_id) DO UPDATE SET viewed_at=now();
 DELETE FROM public.member_recent_views WHERE user_id=u AND listing_id IN (
  SELECT listing_id FROM public.member_recent_views WHERE user_id=u ORDER BY viewed_at DESC,listing_id OFFSET 50
 );
END $fn$;
REVOKE ALL ON FUNCTION public.set_member_favorite(uuid,uuid,boolean),public.save_member_search(uuid,text,public.listing_transaction,jsonb),public.record_member_view(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_member_favorite(uuid,uuid,boolean),public.save_member_search(uuid,text,public.listing_transaction,jsonb),public.record_member_view(uuid,uuid) TO authenticated;
