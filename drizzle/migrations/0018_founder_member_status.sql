-- Founder-only status changes, using the same immutable audit trail.
ALTER TABLE public.platform_admin_audit DROP CONSTRAINT platform_admin_audit_action_check;
ALTER TABLE public.platform_admin_audit ADD CONSTRAINT platform_admin_audit_action_check
 CHECK (action IN ('grant_admin','revoke_admin','suspend_member','restore_member'));

CREATE FUNCTION public.set_founder_member_status(
 _expected uuid,_target uuid,_from public.account_status,_to public.account_status,_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; previous public.account_status;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
 OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF _target IS NULL OR _target=actor OR _from IS NULL OR _to IS NULL OR _from=_to
 OR _reason IS NULL OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid member status change' USING ERRCODE='22023';
 END IF;
 SELECT status INTO previous FROM public.profiles WHERE id=_target FOR UPDATE;
 IF NOT FOUND OR previous IS DISTINCT FROM _from THEN
  RAISE EXCEPTION 'Member status changed; refresh required' USING ERRCODE='40001';
 END IF;
 UPDATE public.profiles SET status=_to,updated_at=now() WHERE id=_target;
 INSERT INTO public.platform_admin_audit(actor_id,target_id,action,reason)
 VALUES(actor,_target,CASE WHEN _to='suspended' THEN 'suspend_member' ELSE 'restore_member' END,btrim(_reason));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.set_founder_member_status(uuid,uuid,public.account_status,public.account_status,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_founder_member_status(uuid,uuid,public.account_status,public.account_status,text) TO authenticated;
