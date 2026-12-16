-- Require signed AAL2 for founder access. No founder is assigned.

CREATE OR REPLACE FUNCTION public.current_platform_founder() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
 SELECT COALESCE(auth.jwt()->>'aal' = 'aal2', false) AND public.is_active_member(auth.uid()) AND EXISTS (
  SELECT 1 FROM public.platform_founder WHERE user_id=auth.uid()
 )
$fn$;

CREATE OR REPLACE FUNCTION public.manage_platform_admin(_expected uuid,_target uuid,_grant boolean,_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; changed integer;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF NOT COALESCE(auth.jwt()->>'aal' = 'aal2', false) OR actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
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

CREATE OR REPLACE FUNCTION public.lock_billing_founder(_expected uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE founder uuid;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF NOT COALESCE(auth.jwt()->>'aal' = 'aal2', false) OR auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR auth.uid() IS DISTINCT FROM founder THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=founder AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active founder required' USING ERRCODE='42501'; END IF;
END $fn$;

CREATE OR REPLACE FUNCTION public.set_founder_member_status(
 _expected uuid,_target uuid,_from public.account_status,_to public.account_status,_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; previous public.account_status;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF NOT COALESCE(auth.jwt()->>'aal' = 'aal2', false) OR actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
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

CREATE OR REPLACE FUNCTION public.set_founder_listing_block(
 _expected uuid,_listing uuid,_block boolean,_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; changed integer;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF NOT COALESCE(auth.jwt()->>'aal' = 'aal2', false) OR actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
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
