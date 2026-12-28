-- Candidate only. Loaded inside the disposable transaction after phase53.
-- A proposed replacement never releases a confirmed reservation until accepted.
ALTER TABLE public.viewing_appointments ADD COLUMN proposed_date date,
 ADD COLUMN proposed_slot smallint CHECK(proposed_slot BETWEEN 0 AND 2),
 ADD CONSTRAINT paired_proposal CHECK ((proposed_date IS NULL)=(proposed_slot IS NULL));

CREATE FUNCTION public.valid_viewing_time(d date,s integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(s BETWEEN 0 AND 2 AND d BETWEEN (now() AT TIME ZONE 'Asia/Taipei')::date
 AND (now() AT TIME ZONE 'Asia/Taipei')::date+30
 AND d+(ARRAY[time '09:00',time '13:00',time '18:00'])[s+1] > (now() AT TIME ZONE 'Asia/Taipei'),false)
$$;
REVOKE ALL ON FUNCTION public.valid_viewing_time(date,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.create_viewing_request(_expected uuid,_listing uuid,_date date,_slot integer,_consent text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k uuid;
BEGIN
 IF NOT public.valid_viewing_time(_date,_slot) THEN RAISE EXCEPTION 'Invalid time' USING ERRCODE='22023'; END IF;
 k:=public.create_listing_inquiry(_expected,_listing,'看房申請，請以看房行事曆的時段與狀態為準。',_consent);
 INSERT INTO public.viewing_appointments(inquiry_id,consumer_id,agent_id,viewing_date,slot)
 SELECT id,consumer_id,agent_id,_date,_slot FROM public.listing_inquiries WHERE id=k;
 RETURN k;
END $$;

CREATE FUNCTION public.my_viewing_inquiries(_expected uuid,_scope text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH inbox AS (SELECT public.my_listing_inquiries(_expected,_scope) AS doc)
 SELECT jsonb_set(doc,'{inquiries}',coalesce((SELECT jsonb_agg(
 CASE WHEN a.inquiry_id IS NULL OR (item->>'status'='withdrawn' AND _scope='agent') THEN item
 ELSE item||jsonb_build_object('booking',jsonb_build_object('day',a.viewing_date,'slot',a.slot,
 'status',a.status,'revision',a.revision,'nextDay',a.proposed_date,'nextSlot',a.proposed_slot)) END ORDER BY pos)
 FROM jsonb_array_elements(doc->'inquiries') WITH ORDINALITY AS t(item,pos)
 LEFT JOIN public.viewing_appointments a ON a.inquiry_id=(item->>'id')::uuid),'[]'::jsonb)) FROM inbox
$$;

CREATE FUNCTION public.change_viewing(_expected uuid,_inquiry uuid,_revision integer,_action text,_date date,_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); i public.listing_inquiries; a public.viewing_appointments; agent boolean;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM _expected OR NOT public.is_active_member(actor) THEN
 RAISE EXCEPTION 'Denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM public.listing_inquiries WHERE id=_inquiry AND actor IN (consumer_id,agent_id) FOR UPDATE;
 IF NOT FOUND OR i.status NOT IN ('new','read') THEN RAISE EXCEPTION 'Denied' USING ERRCODE='42501'; END IF;
 agent:=actor=i.agent_id;
 IF agent AND NOT public.has_role(actor,'agent') THEN RAISE EXCEPTION 'Denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.viewing_appointments WHERE inquiry_id=i.id FOR UPDATE;
 IF NOT FOUND OR a.revision IS DISTINCT FROM _revision OR a.status NOT IN ('requested','proposed','confirmed') THEN
 RAISE EXCEPTION 'Stale request' USING ERRCODE='22023'; END IF;
 IF _action='cancel' THEN a.status:='cancelled';
 ELSIF agent AND _action='decline' AND a.status IN ('requested','proposed') THEN a.status:='declined';
 ELSE
 IF NOT public.listing_is_visible(i.listing_id) OR NOT public.is_active_member(i.consumer_id)
 OR NOT public.is_active_member(i.agent_id) OR NOT EXISTS(SELECT 1 FROM public.property_listings WHERE id=i.listing_id AND agent_id=i.agent_id)
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF agent AND _action='propose' AND public.valid_viewing_time(_date,_slot)
 AND (_date,_slot) IS DISTINCT FROM (a.viewing_date,a.slot) THEN
 a.proposed_date:=_date; a.proposed_slot:=_slot;
 IF a.status<>'confirmed' THEN a.status:='proposed'; END IF;
 ELSIF agent AND _action='confirm' AND a.status='requested' AND public.valid_viewing_time(a.viewing_date,a.slot) THEN
 a.status:='confirmed';
 ELSIF NOT agent AND _action='accept' AND public.valid_viewing_time(a.proposed_date,a.proposed_slot) THEN
 a.viewing_date:=a.proposed_date; a.slot:=a.proposed_slot; a.status:='confirmed';
 ELSIF NOT agent AND _action='reject' AND a.proposed_date IS NOT NULL THEN
 IF a.status='proposed' THEN a.status:='requested'; END IF;
 ELSE RAISE EXCEPTION 'Invalid transition' USING ERRCODE='22023'; END IF;
 END IF;
 IF _action<>'propose' THEN a.proposed_date:=NULL; a.proposed_slot:=NULL; END IF;
 UPDATE public.viewing_appointments SET viewing_date=a.viewing_date,slot=a.slot,status=a.status,
 proposed_date=a.proposed_date,proposed_slot=a.proposed_slot,revision=revision+1,updated_at=now() WHERE inquiry_id=i.id;
 IF a.status IN ('declined','cancelled') THEN
 UPDATE public.listing_inquiries SET status='closed',updated_at=now() WHERE id=i.id;
 END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.release_viewing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.viewing_appointments SET status='cancelled',revision=revision+1,updated_at=now(),proposed_date=NULL,proposed_slot=NULL
 WHERE inquiry_id=NEW.id AND status IN ('requested','proposed','confirmed');
 RETURN NEW;
END $$;
CREATE TRIGGER release_on_close AFTER UPDATE OF status ON public.listing_inquiries
 FOR EACH ROW WHEN (NEW.status IN ('withdrawn','closed')) EXECUTE FUNCTION public.release_viewing();
REVOKE ALL ON FUNCTION public.release_viewing() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.create_viewing_request(uuid,uuid,date,integer,text),public.my_viewing_inquiries(uuid,text),
 public.change_viewing(uuid,uuid,integer,text,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_viewing_request(uuid,uuid,date,integer,text),public.my_viewing_inquiries(uuid,text),
 public.change_viewing(uuid,uuid,integer,text,date,integer) TO authenticated;

CREATE FUNCTION public.cancel_unlisted_viewings() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.listing_inquiries i SET status='closed',updated_at=now()
 WHERE i.listing_id=NEW.id AND i.status IN ('new','read')
 AND EXISTS (SELECT 1 FROM public.viewing_appointments a WHERE a.inquiry_id=i.id AND a.status IN ('requested','confirmed','proposed'));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cancel_unlisted_viewings() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER cancel_on_unlist AFTER UPDATE OF status ON public.property_listings
 FOR EACH ROW WHEN (OLD.status='published' AND NEW.status<>'published') EXECUTE FUNCTION public.cancel_unlisted_viewings();

-- Same signed founder and AAL2 gate as the existing overview. Aggregate current states only.
CREATE FUNCTION public.founder_viewing_overview(_expected uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE overview jsonb; funnel jsonb;
BEGIN
 overview:=public.platform_founder_overview(_expected);
 SELECT jsonb_build_object('inquiries',count(*),'requested',count(a.inquiry_id),
 'confirmed',count(*) FILTER(WHERE a.status='confirmed')) INTO funnel
 FROM public.listing_inquiries i LEFT JOIN public.viewing_appointments a ON a.inquiry_id=i.id
 WHERE i.status<>'withdrawn';
 RETURN overview||jsonb_build_object('viewing',funnel);
END $$;
REVOKE ALL ON FUNCTION public.founder_viewing_overview(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.founder_viewing_overview(uuid) TO authenticated;
