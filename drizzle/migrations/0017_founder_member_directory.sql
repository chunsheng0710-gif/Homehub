-- Read-only, bounded member lookup; no email, contact data, or private workspace.
CREATE FUNCTION public.search_founder_members(_expected uuid,_query text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE term text:=btrim(_query);
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected
 OR NOT public.current_platform_founder() THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF term IS NULL OR char_length(term) NOT BETWEEN 2 AND 100 THEN
  RAISE EXCEPTION 'Invalid member search' USING ERRCODE='22023';
 END IF;
 RETURN jsonb_build_object('ownerId',auth.uid(),'members',COALESCE((
  SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC,m.id)
  FROM (
   SELECT p.id,p.display_name,p.status,p.created_at,
    ARRAY(SELECT r.role::text FROM public.user_roles r WHERE r.user_id=p.id ORDER BY r.role) AS roles
   FROM public.profiles p
   WHERE p.id::text=lower(term) OR strpos(lower(p.display_name),lower(term))>0
   ORDER BY p.created_at DESC,p.id LIMIT 20
  ) m
 ),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.search_founder_members(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.search_founder_members(uuid,text) TO authenticated;
