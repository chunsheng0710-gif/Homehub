-- Founder authority is separate from ordinary member roles. No automatic assignment.
CREATE TABLE public.platform_founder (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
 assigned_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.platform_admin_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 target_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('grant_admin','revoke_admin')),
 reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_founder ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_founder,public.platform_admin_audit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.current_platform_founder() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
 SELECT public.is_active_member(auth.uid()) AND EXISTS (
  SELECT 1 FROM public.platform_founder WHERE user_id=auth.uid()
 )
$fn$;
REVOKE ALL ON FUNCTION public.current_platform_founder() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.current_platform_founder() TO authenticated;

CREATE FUNCTION public.manage_platform_admin(_expected uuid,_target uuid,_grant boolean,_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; changed integer;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
 OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF _target IS NULL OR _target=actor OR _grant IS NULL OR _reason IS NULL
 OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid administrator change' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=_target FOR UPDATE;
 IF NOT FOUND OR (_grant AND NOT public.is_active_member(_target)) THEN
  RAISE EXCEPTION 'Target not eligible' USING ERRCODE='42501';
 END IF;
 IF _grant THEN
  INSERT INTO public.user_roles(user_id,role) VALUES(_target,'admin') ON CONFLICT(user_id,role) DO NOTHING;
 ELSE
  DELETE FROM public.user_roles WHERE user_id=_target AND role='admin';
 END IF;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed>0 THEN
  INSERT INTO public.platform_admin_audit(actor_id,target_id,action,reason)
  VALUES(actor,_target,CASE WHEN _grant THEN 'grant_admin' ELSE 'revoke_admin' END,btrim(_reason));
 END IF;
 RETURN changed>0;
END $fn$;
REVOKE ALL ON FUNCTION public.manage_platform_admin(uuid,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_platform_admin(uuid,uuid,boolean,text) TO authenticated;

-- Read-only, bounded founder dashboard. No private consumer workspace or exact address.
CREATE FUNCTION public.platform_founder_overview(_expected uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF auth.uid() IS DISTINCT FROM _expected OR NOT public.current_platform_founder() THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object(
  'ownerId',auth.uid(),
  'members',(SELECT count(*) FROM public.profiles),
  'activeMembers',(SELECT count(*) FROM public.profiles WHERE status='active'),
  'agents',(SELECT count(*) FROM public.user_roles WHERE role='agent'),
  'admins',(SELECT count(*) FROM public.user_roles WHERE role='admin'),
  'pendingApplications',(SELECT count(*) FROM public.agent_applications WHERE status='pending'),
  'publishedListings',(SELECT count(*) FROM public.property_listings WHERE status='published' AND public.listing_is_visible(id)),
  'audit',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC,a.id) FROM (
   SELECT id,actor_id,target_id,action,reason,created_at FROM public.platform_admin_audit ORDER BY created_at DESC,id LIMIT 50
  ) a),'[]'::jsonb)
 );
END $fn$;
REVOKE ALL ON FUNCTION public.platform_founder_overview(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.platform_founder_overview(uuid) TO authenticated;
