-- ISOLATED TEST CANDIDATE ONLY. Not a Lovable/Drizzle migration.
-- Run within an explicit transaction on disposable Postgres. Never run on hosted DB.
CREATE TABLE public.buyer_plan_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 262144)
);
CREATE INDEX buyer_plan_owner ON public.buyer_plan_documents (user_id);
ALTER TABLE public.buyer_plan_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_plan_documents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.buyer_plan_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.buyer_plan_documents TO authenticated;
GRANT INSERT (user_id,payload), UPDATE (payload,version) ON public.buyer_plan_documents TO authenticated;
CREATE POLICY buyer_plan_owner_only ON public.buyer_plan_documents FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid()) AND (SELECT public.current_member_active()))
WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.current_member_active()));

-- Quota lock is owner-scoped; no contact data or publication table.
CREATE FUNCTION public.buyer_plan_guard() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.user_id::text, 817));
    IF (SELECT count(*) FROM public.buyer_plan_documents WHERE user_id = NEW.user_id) >= 20 THEN
      RAISE EXCEPTION 'plan limit reached';
    END IF;
  ELSIF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'invalid plan version';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.buyer_plan_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER buyer_plan_guard BEFORE INSERT OR UPDATE ON public.buyer_plan_documents
FOR EACH ROW EXECUTE FUNCTION public.buyer_plan_guard();
