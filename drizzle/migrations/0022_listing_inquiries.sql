-- Explicit consent to share an inquiry message only with the assigned agent.
-- No contact harvesting, automatic emails, live billing or production execution.
CREATE TABLE public.listing_inquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE RESTRICT,
 consumer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 5 AND 1000),
 consent_version text NOT NULL CHECK (consent_version='inquiry-v1'),
 consent_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','closed','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (consumer_id<>agent_id)
);
CREATE INDEX listing_inquiries_consumer_recent ON public.listing_inquiries(consumer_id,created_at DESC,id);
CREATE INDEX listing_inquiries_agent_recent ON public.listing_inquiries(agent_id,created_at DESC,id);
CREATE UNIQUE INDEX listing_inquiries_one_open ON public.listing_inquiries(consumer_id,listing_id)
 WHERE status IN ('new','read');
ALTER TABLE public.listing_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_inquiries FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_listing_inquiry(
 _expected uuid,_listing uuid,_message text,_consent text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); assigned uuid; result uuid;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active member required' USING ERRCODE='42501';
 END IF;
 IF _listing IS NULL OR _message IS NULL OR char_length(btrim(_message)) NOT BETWEEN 5 AND 1000
 OR _consent IS DISTINCT FROM 'inquiry-v1' THEN
  RAISE EXCEPTION 'Valid message and consent required' USING ERRCODE='22023';
 END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Inquiry requires read committed' USING ERRCODE='25000';
 END IF;
 -- Serialize concurrent submissions per consumer; enforce limits even after withdrawal.
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active member required' USING ERRCODE='42501';
 END IF;
 IF (SELECT count(*) FROM public.listing_inquiries WHERE consumer_id=actor
  AND created_at>now()-interval '1 hour')>=5
 OR (SELECT count(*) FROM public.listing_inquiries WHERE consumer_id=actor
  AND created_at>now()-interval '24 hours')>=20 THEN
  RAISE EXCEPTION 'Inquiry rate limit' USING ERRCODE='54000';
 END IF;
 SELECT agent_id INTO assigned FROM public.property_listings WHERE id=_listing FOR SHARE;
 IF NOT FOUND OR assigned=actor OR NOT public.listing_is_visible(_listing) THEN
  RAISE EXCEPTION 'Listing unavailable' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.listing_inquiries(listing_id,consumer_id,agent_id,message,consent_version)
 VALUES(_listing,actor,assigned,btrim(_message),_consent) RETURNING id INTO result;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.create_listing_inquiry(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_listing_inquiry(uuid,uuid,text,text) TO authenticated;

CREATE FUNCTION public.my_listing_inquiries(_expected uuid,_scope text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor)
 OR (_scope='agent' AND NOT public.has_role(actor,'agent')) THEN
  RAISE EXCEPTION 'Inquiry authorization required' USING ERRCODE='42501';
 END IF;
 IF _scope IS NULL OR _scope NOT IN ('consumer','agent') THEN
  RAISE EXCEPTION 'Invalid inquiry scope' USING ERRCODE='22023';
 END IF;
 RETURN jsonb_build_object('ownerId',actor,'scope',_scope,'inquiries',
  COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id) FROM (
   SELECT i.id,i.listing_id,i.status,
    CASE WHEN i.status='withdrawn' AND _scope='agent' THEN NULL ELSE i.message END AS message,
    i.created_at,i.updated_at,public.listing_is_visible(i.listing_id) AS listing_visible
   FROM public.listing_inquiries i
   WHERE (_scope='consumer' AND i.consumer_id=actor) OR (_scope='agent' AND i.agent_id=actor)
   ORDER BY i.created_at DESC,i.id LIMIT 50
  ) q),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.my_listing_inquiries(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_listing_inquiries(uuid,text) TO authenticated;

CREATE FUNCTION public.update_listing_inquiry(
 _expected uuid,_inquiry uuid,_from text,_to text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); item public.listing_inquiries;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active member required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT public.is_active_member(actor) THEN RAISE EXCEPTION 'Active member required' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM public.listing_inquiries WHERE id=_inquiry FOR UPDATE;
 IF NOT FOUND OR NOT (item.consumer_id=actor OR (item.agent_id=actor AND public.has_role(actor,'agent'))) THEN
  RAISE EXCEPTION 'Inquiry unavailable' USING ERRCODE='42501';
 END IF;
 IF item.status IS DISTINCT FROM _from THEN RAISE EXCEPTION 'Inquiry changed' USING ERRCODE='40001'; END IF;
 IF _to IS NULL OR NOT (
  (item.consumer_id=actor AND item.status IN ('new','read','closed') AND _to='withdrawn')
  OR (item.agent_id=actor AND ((item.status='new' AND _to IN ('read','closed'))
   OR (item.status='read' AND _to='closed')))
 ) THEN RAISE EXCEPTION 'Invalid inquiry transition' USING ERRCODE='22023'; END IF;
 UPDATE public.listing_inquiries SET status=_to,updated_at=now() WHERE id=_inquiry;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.update_listing_inquiry(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.update_listing_inquiry(uuid,uuid,text,text) TO authenticated;
