-- Numbered release migration: reviewed viewing appointments, workflow, and listing-rights DDL.
-- Apply only via an authorized atomic Supabase migration after all release gates.
-- Contains no test fixtures. The original candidate sources are retained for disposable CI.
ALTER TABLE public.listing_inquiries ADD CONSTRAINT listing_inquiries_viewing_participants
 UNIQUE (id,consumer_id,agent_id);

CREATE TABLE public.viewing_appointments (
 inquiry_id uuid PRIMARY KEY,
 consumer_id uuid NOT NULL,
 agent_id uuid NOT NULL,
 viewing_date date NOT NULL,
 slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 2),
 status text NOT NULL DEFAULT 'requested'
  CHECK (status IN ('requested','proposed','confirmed','declined','cancelled')),
 revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (inquiry_id,consumer_id,agent_id)
  REFERENCES public.listing_inquiries(id,consumer_id,agent_id) ON DELETE RESTRICT,
 CHECK (consumer_id<>agent_id)
);
ALTER TABLE public.viewing_appointments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.viewing_appointments FROM PUBLIC,anon,authenticated,service_role;

-- A common participant calendar prevents double bookings even across consumer/agent roles.
-- Fixed nonoverlapping Taiwan-time windows: 0=09:00-12:00, 1=13:00-17:00, 2=18:00-20:00.
CREATE TABLE public.viewing_slot_reservations (
 participant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 viewing_date date NOT NULL,
 slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 2),
 inquiry_id uuid NOT NULL REFERENCES public.viewing_appointments(inquiry_id) ON DELETE CASCADE,
 PRIMARY KEY(participant_id,viewing_date,slot)
);
CREATE INDEX viewing_slot_reservations_inquiry ON public.viewing_slot_reservations(inquiry_id);
ALTER TABLE public.viewing_slot_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.viewing_slot_reservations FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.sync_viewing_slot_reservations() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.inquiry_id IS DISTINCT FROM OLD.inquiry_id
   OR NEW.consumer_id IS DISTINCT FROM OLD.consumer_id
   OR NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
   RAISE EXCEPTION 'Immutable appointment participants' USING ERRCODE='22023';
  END IF;
  DELETE FROM public.viewing_slot_reservations WHERE inquiry_id=OLD.inquiry_id;
 END IF;
 IF NEW.status='confirmed' THEN
  INSERT INTO public.viewing_slot_reservations(participant_id,viewing_date,slot,inquiry_id)
   SELECT participant,NEW.viewing_date,NEW.slot,NEW.inquiry_id
   FROM unnest(ARRAY[NEW.consumer_id,NEW.agent_id]) AS p(participant)
   ORDER BY participant;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.sync_viewing_slot_reservations() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER viewing_slot_sync AFTER INSERT OR UPDATE ON public.viewing_appointments
 FOR EACH ROW EXECUTE FUNCTION public.sync_viewing_slot_reservations();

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

LOCK TABLE public.property_listings IN SHARE ROW EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM public.property_listings WHERE status='published') THEN
  RAISE EXCEPTION 'Unlist and review existing publications before adoption' USING ERRCODE='55000';
 END IF;
END $guard$;

CREATE TABLE public.listing_rights_receipts(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 listing_id uuid NOT NULL,
 agent_id uuid NOT NULL,
 listing_version timestamptz NOT NULL,
 photo_ids uuid[] NOT NULL,
 declaration text NOT NULL CHECK(declaration='listing-rights-v1'),
 declared_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.listing_rights_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_rights_receipts FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.set_listing_publication(uuid,boolean) RENAME TO apply_listing_publication_private;
REVOKE ALL ON FUNCTION public.apply_listing_publication_private(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.set_listing_publication(_listing_id uuid,_publish boolean)
RETURNS public.property_listings LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF _publish IS DISTINCT FROM false THEN RAISE EXCEPTION 'Declaration required' USING ERRCODE='42501'; END IF;
 RETURN public.apply_listing_publication_private(_listing_id,false);
END $$;

CREATE FUNCTION public.publish_authorized_listing(_listing_id uuid,_expected uuid,_version timestamptz,_rights text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE row_data public.property_listings;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _expected OR _rights IS DISTINCT FROM 'listing-rights-v1'
 OR NOT public.is_active_member(_expected) THEN RAISE EXCEPTION 'Declaration required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=_expected FOR UPDATE;
 SELECT * INTO row_data FROM public.property_listings WHERE id=_listing_id AND agent_id=_expected FOR UPDATE;
 IF NOT FOUND OR row_data.updated_at IS DISTINCT FROM _version OR row_data.status='published' THEN
 RAISE EXCEPTION 'Stale listing' USING ERRCODE='22023'; END IF;
 IF translate(normalize(concat_ws(' ',row_data.title,row_data.street_label,row_data.description),NFKC),chr(8203)||chr(8204)||chr(8205)||chr(65279),'')
 ~* '(https?://|www[.]|591[.]com[.]tw|leju[.]com[.]tw|rakuya[.]com[.]tw|housefun[.]com[.]tw|sinyi[.]com[.]tw|yungching[.]com[.]tw|taiwanhouse[.]com[.]tw|maps[.]app[.]goo[.]gl|[12][0-9][.][0-9]{4,}[,，[:space:]]+1[12][0-9][.][0-9]{4,}|1[12][0-9][.][0-9]{4,}[,，[:space:]]+[12][0-9][.][0-9]{4,})'
 THEN RAISE EXCEPTION 'External source or precise coordinates' USING ERRCODE='22023'; END IF;
 PERFORM public.apply_listing_publication_private(_listing_id,true);
 INSERT INTO public.listing_rights_receipts(listing_id,agent_id,listing_version,declaration,photo_ids)
 VALUES(_listing_id,_expected,_version,_rights,ARRAY(SELECT id FROM public.listing_photos WHERE listing_id=_listing_id AND ready ORDER BY id));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_listing_publication(uuid,boolean),public.publish_authorized_listing(uuid,uuid,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_listing_publication(uuid,boolean),public.publish_authorized_listing(uuid,uuid,timestamptz,text) TO authenticated;

-- The old now() trigger reused the transaction timestamp. A stale declaration
-- must fail even if two edits complete in one transaction or out of start order.
CREATE OR REPLACE FUNCTION public.touch_property_listing() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $touch$
BEGIN
 NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
 RETURN NEW;
END $touch$;

CREATE FUNCTION public.guard_photo_declaration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE target uuid;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.id IS DISTINCT FROM OLD.id)
 THEN RAISE EXCEPTION 'Photo identity cannot change' USING ERRCODE='42501'; END IF;
 target:=CASE WHEN TG_OP='DELETE' THEN OLD.listing_id ELSE NEW.listing_id END;
 -- Serializes against publish_authorized_listing and invalidates the checkbox revision.
 UPDATE public.property_listings SET updated_at=clock_timestamp()
 WHERE id=target AND status IN ('draft','unlisted');
 IF NOT FOUND THEN RAISE EXCEPTION 'Unlist before editing photos' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION public.guard_photo_declaration() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_photo_declaration BEFORE INSERT OR UPDATE OR DELETE ON public.listing_photos
 FOR EACH ROW EXECUTE FUNCTION public.guard_photo_declaration();
