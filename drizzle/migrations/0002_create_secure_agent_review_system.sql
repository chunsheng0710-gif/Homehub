ALTER TABLE public.agent_applications
  ADD COLUMN brokerage_name text,
  ADD COLUMN branch_name text,
  ADD COLUMN brokerage_license_number text,
  ADD COLUMN credential_type text,
  ADD COLUMN credential_number text,
  ADD COLUMN contact_email text,
  ADD COLUMN contact_phone text;

ALTER TABLE public.agent_applications
  ADD CONSTRAINT agent_applications_brokerage_name_length CHECK (brokerage_name IS NULL OR char_length(brokerage_name) BETWEEN 1 AND 100),
  ADD CONSTRAINT agent_applications_branch_name_length CHECK (branch_name IS NULL OR char_length(branch_name) <= 100),
  ADD CONSTRAINT agent_applications_brokerage_license_length CHECK (brokerage_license_number IS NULL OR char_length(brokerage_license_number) <= 50),
  ADD CONSTRAINT agent_applications_credential_type_length CHECK (credential_type IS NULL OR char_length(credential_type) <= 50),
  ADD CONSTRAINT agent_applications_credential_number_length CHECK (credential_number IS NULL OR char_length(credential_number) <= 50),
  ADD CONSTRAINT agent_applications_contact_email_length CHECK (contact_email IS NULL OR char_length(contact_email) <= 255),
  ADD CONSTRAINT agent_applications_contact_phone_length CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 30);

CREATE INDEX agent_applications_status_created_at_idx ON public.agent_applications (status, created_at DESC);

CREATE TABLE public.agent_application_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.agent_applications(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id),
  from_status public.agent_application_status NOT NULL,
  to_status public.agent_application_status NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.agent_application_reviews TO authenticated;
GRANT ALL ON public.agent_application_reviews TO service_role;
ALTER TABLE public.agent_application_reviews ENABLE ROW LEVEL SECURITY;
CREATE INDEX agent_application_reviews_application_idx ON public.agent_application_reviews (application_id, created_at DESC);
CREATE INDEX agent_application_reviews_reviewer_idx ON public.agent_application_reviews (reviewer_id);
CREATE POLICY "Members can read their own reviews and admins can read all"
ON public.agent_application_reviews FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()), 'admin'))
  OR application_id IN (
    SELECT id FROM public.agent_applications WHERE user_id = (select auth.uid())
  )
);

CREATE TABLE public.founding_agent_benefits (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  founding_slot integer NOT NULL UNIQUE CHECK (founding_slot BETWEEN 1 AND 30),
  free_days integer NOT NULL DEFAULT 90 CHECK (free_days = 90),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  max_concurrent_listings integer NOT NULL DEFAULT 15 CHECK (max_concurrent_listings = 15),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.founding_agent_benefits TO authenticated;
GRANT ALL ON public.founding_agent_benefits TO service_role;
ALTER TABLE public.founding_agent_benefits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members can read their own benefit and admins can read all"
ON public.founding_agent_benefits FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Members can read their own profile" ON public.profiles;
CREATE POLICY "Members can read their own profile and admins can read all"
ON public.profiles FOR SELECT TO authenticated
USING ((select auth.uid()) = id OR (select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Members can read their own roles" ON public.user_roles;
CREATE POLICY "Members can read their own roles and admins can read all"
ON public.user_roles FOR SELECT TO authenticated
USING ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin')));

DROP POLICY IF EXISTS "Members can read their own agent application" ON public.agent_applications;
CREATE POLICY "Members can read their own application and admins can read all"
ON public.agent_applications FOR SELECT TO authenticated
USING ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin')));

CREATE POLICY "Members can resubmit only their own revised application"
ON public.agent_applications FOR UPDATE TO authenticated
USING ((select auth.uid()) = user_id AND status IN ('needs_revision', 'rejected'))
WITH CHECK ((select auth.uid()) = user_id AND status = 'pending');

CREATE OR REPLACE FUNCTION public.review_agent_application(
  _application_id uuid,
  _new_status public.agent_application_status,
  _note text DEFAULT NULL
)
RETURNS public.agent_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _reviewer uuid := auth.uid();
  _application public.agent_applications;
  _slot integer;
BEGIN
  IF _reviewer IS NULL OR NOT public.has_role(_reviewer, 'admin') THEN
    RAISE EXCEPTION 'Administrator authorization required' USING ERRCODE = '42501';
  END IF;

  IF _new_status NOT IN ('approved', 'rejected', 'needs_revision') THEN
    RAISE EXCEPTION 'Invalid review status' USING ERRCODE = '22023';
  END IF;

  IF _new_status IN ('rejected', 'needs_revision') AND NULLIF(btrim(_note), '') IS NULL THEN
    RAISE EXCEPTION 'A review note is required' USING ERRCODE = '22023';
  END IF;

  IF _note IS NOT NULL AND char_length(_note) > 1000 THEN
    RAISE EXCEPTION 'Review note is too long' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO _application
  FROM public.agent_applications
  WHERE id = _application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application not found' USING ERRCODE = 'P0002';
  END IF;

  IF _application.status = 'approved' THEN
    RAISE EXCEPTION 'Approved applications cannot be changed through this review flow' USING ERRCODE = '22023';
  END IF;

  IF _new_status = 'approved' AND (
    NULLIF(btrim(_application.brokerage_name), '') IS NULL OR
    NULLIF(btrim(_application.branch_name), '') IS NULL OR
    NULLIF(btrim(_application.brokerage_license_number), '') IS NULL OR
    NULLIF(btrim(_application.credential_type), '') IS NULL OR
    NULLIF(btrim(_application.credential_number), '') IS NULL OR
    NULLIF(btrim(_application.contact_email), '') IS NULL OR
    NULLIF(btrim(_application.contact_phone), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Application details must be completed before approval' USING ERRCODE = '22023';
  END IF;

  UPDATE public.agent_applications
  SET status = _new_status, updated_at = now()
  WHERE id = _application_id
  RETURNING * INTO _application;

  INSERT INTO public.agent_application_reviews (
    application_id, reviewer_id, from_status, to_status, note
  ) VALUES (
    _application_id, _reviewer, _application.status, _new_status, NULLIF(btrim(_note), '')
  );

  IF _new_status = 'approved' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (_application.user_id, 'agent')
    ON CONFLICT (user_id, role) DO NOTHING;

    PERFORM pg_advisory_xact_lock(20270110);
    SELECT COALESCE(MAX(founding_slot), 0) + 1 INTO _slot
    FROM public.founding_agent_benefits;

    IF _slot <= 30 THEN
      INSERT INTO public.founding_agent_benefits (user_id, founding_slot)
      VALUES (_application.user_id, _slot)
      ON CONFLICT (user_id) DO NOTHING;
    END IF;
  END IF;

  RETURN _application;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.review_agent_application(uuid, public.agent_application_status, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_agent_application(uuid, public.agent_application_status, text) TO authenticated, service_role;