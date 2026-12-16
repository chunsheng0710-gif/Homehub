-- Member reports about listings and their assigned agents. No automatic sanctions.
CREATE TABLE public.listing_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 listing_id uuid NOT NULL REFERENCES public.property_listings(id) ON DELETE RESTRICT,
 subject text NOT NULL CHECK(subject IN ('listing','agent')),
 category text NOT NULL CHECK(category IN ('misleading','scam','harassment','privacy','other')),
 detail text NOT NULL CHECK(char_length(btrim(detail)) BETWEEN 10 AND 1000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved','dismissed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listing_reports_reporter_recent ON public.listing_reports(reporter_id,created_at DESC,id);
CREATE INDEX listing_reports_queue ON public.listing_reports(status,created_at,id);
CREATE UNIQUE INDEX listing_reports_one_open ON public.listing_reports(reporter_id,listing_id,subject)
 WHERE status IN ('open','reviewing');
CREATE TABLE public.listing_report_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 report_id uuid NOT NULL REFERENCES public.listing_reports(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL,
 from_status text NOT NULL CHECK(from_status IN ('open','reviewing')),
 to_status text NOT NULL CHECK(to_status IN ('reviewing','resolved','dismissed')),
 reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.listing_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_report_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_reports,public.listing_report_audit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_listing_report(
 _expected uuid,_listing uuid,_subject text,_category text,_detail text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); assigned uuid; result uuid;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active member required' USING ERRCODE='42501';
 END IF;
 IF _listing IS NULL OR _subject IS NULL OR _subject NOT IN ('listing','agent')
 OR _category IS NULL OR _category NOT IN ('misleading','scam','harassment','privacy','other')
 OR _detail IS NULL OR char_length(btrim(_detail)) NOT BETWEEN 10 AND 1000 THEN
  RAISE EXCEPTION 'Invalid report' USING ERRCODE='22023';
 END IF;
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Report requires read committed' USING ERRCODE='25000';
 END IF;
 PERFORM 1 FROM public.profiles WHERE id=actor FOR UPDATE;
 IF NOT public.is_active_member(actor) THEN RAISE EXCEPTION 'Active member required' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.listing_reports WHERE reporter_id=actor
  AND created_at>now()-interval '24 hours')>=10 THEN
  RAISE EXCEPTION 'Report rate limit' USING ERRCODE='54000';
 END IF;
 SELECT agent_id INTO assigned FROM public.property_listings WHERE id=_listing FOR SHARE;
 IF NOT FOUND OR assigned=actor OR NOT (
  public.listing_is_visible(_listing) OR EXISTS(
   SELECT 1 FROM public.listing_inquiries WHERE listing_id=_listing AND consumer_id=actor
  )
 ) THEN RAISE EXCEPTION 'Report target unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.listing_reports(reporter_id,listing_id,subject,category,detail)
 VALUES(actor,_listing,_subject,_category,btrim(_detail)) RETURNING id INTO result;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.create_listing_report(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_listing_report(uuid,uuid,text,text,text) TO authenticated;

CREATE FUNCTION public.my_listing_reports(_expected uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
  RAISE EXCEPTION 'Active member required' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object('ownerId',actor,'reports',COALESCE((
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id) FROM (
   SELECT id,listing_id,subject,category,detail,status,created_at,updated_at
   FROM public.listing_reports WHERE reporter_id=actor ORDER BY created_at DESC,id LIMIT 50
  ) r),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.my_listing_reports(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_listing_reports(uuid) TO authenticated;

CREATE FUNCTION public.founder_listing_reports(_expected uuid,_status text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR NOT public.current_platform_founder() THEN
  RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501';
 END IF;
 IF _status IS NULL OR _status NOT IN ('open','reviewing','resolved','dismissed') THEN
  RAISE EXCEPTION 'Invalid report status' USING ERRCODE='22023';
 END IF;
 RETURN jsonb_build_object('ownerId',auth.uid(),'reports',COALESCE((
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id) FROM (
   SELECT p.id,p.listing_id,p.subject,p.category,p.detail,p.status,p.created_at,p.updated_at,
    COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC,a.id) FROM (
     SELECT id,actor_id,from_status,to_status,reason,created_at FROM public.listing_report_audit
     WHERE report_id=p.id ORDER BY created_at DESC,id LIMIT 5
    ) a),'[]'::jsonb) AS audit
   FROM public.listing_reports p WHERE p.status=_status ORDER BY p.created_at DESC,p.id LIMIT 50
  ) r),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.founder_listing_reports(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.founder_listing_reports(uuid,text) TO authenticated;

CREATE FUNCTION public.review_listing_report(
 _expected uuid,_report uuid,_from text,_to text,_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid(); founder uuid; item public.listing_reports;
BEGIN
 SELECT user_id INTO founder FROM public.platform_founder WHERE singleton FOR UPDATE;
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR actor IS DISTINCT FROM founder
 OR NOT public.is_active_member(actor) THEN RAISE EXCEPTION 'Founder authorization required' USING ERRCODE='42501'; END IF;
 IF _reason IS NULL OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Review reason required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO item FROM public.listing_reports WHERE id=_report FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Report unavailable' USING ERRCODE='42501'; END IF;
 IF item.status IS DISTINCT FROM _from THEN RAISE EXCEPTION 'Report changed' USING ERRCODE='40001'; END IF;
 IF _to IS NULL OR NOT ((item.status='open' AND _to IN ('reviewing','dismissed'))
  OR (item.status='reviewing' AND _to IN ('resolved','dismissed'))) THEN
  RAISE EXCEPTION 'Invalid review transition' USING ERRCODE='22023';
 END IF;
 UPDATE public.listing_reports SET status=_to,updated_at=now() WHERE id=_report;
 INSERT INTO public.listing_report_audit(report_id,actor_id,from_status,to_status,reason)
 VALUES(_report,actor,item.status,_to,btrim(_reason));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.review_listing_report(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_listing_report(uuid,uuid,text,text,text) TO authenticated;
