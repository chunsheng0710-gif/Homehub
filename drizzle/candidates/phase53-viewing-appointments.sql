-- Phase 05.3 candidate: disposable database only. Not a numbered deployment migration.
-- No RPC or client access is enabled until authorization and lifecycle integration are reviewed.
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
