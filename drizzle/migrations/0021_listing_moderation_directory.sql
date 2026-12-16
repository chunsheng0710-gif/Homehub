-- Bounded read-only founder operations search. Never return exact addresses or contacts.
CREATE OR REPLACE FUNCTION public.search_founder_operations(_expected uuid,_query text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE term text:=btrim(_query);
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected
 OR NOT public.current_platform_founder() THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF term IS NULL OR char_length(term) NOT BETWEEN 2 AND 100 THEN
  RAISE EXCEPTION 'Invalid operations search' USING ERRCODE='22023';
 END IF;
 RETURN jsonb_build_object('ownerId',auth.uid(),
  'agents',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM (
   SELECT p.id,p.display_name,p.status,a.status AS qualification,a.brokerage_name,
    b.founding_slot,b.ends_at
   FROM public.profiles p JOIN public.agent_applications a ON a.user_id=p.id
   LEFT JOIN public.founding_agent_benefits b ON b.user_id=p.id
   WHERE p.id::text=lower(term) OR strpos(lower(p.display_name),lower(term))>0
    OR strpos(lower(a.brokerage_name),lower(term))>0
   ORDER BY p.id LIMIT 20
  ) a),'[]'::jsonb),
  'listings',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id) FROM (
   SELECT p.id,p.agent_id,p.title,p.city,p.district,p.transaction_type,p.status,
    public.listing_is_visible(p.id) AS visible,
    EXISTS(SELECT 1 FROM public.listing_moderation_blocks b WHERE b.listing_id=p.id) AS blocked,
    COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC,m.id) FROM (
     SELECT id,actor_id,action,reason,created_at FROM public.listing_moderation_audit
     WHERE listing_id=p.id ORDER BY created_at DESC,id LIMIT 5
    ) m),'[]'::jsonb) AS moderation_audit
   FROM public.property_listings p
   WHERE p.id::text=lower(term) OR p.agent_id::text=lower(term)
    OR strpos(lower(p.title),lower(term))>0
   ORDER BY p.id LIMIT 20
  ) l),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.search_founder_operations(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.search_founder_operations(uuid,text) TO authenticated;
