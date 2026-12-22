-- Add only read access for the existing active founder with a signed AAL2 session.
-- Keep the existing restrictive active-member policies and authenticated table grants.
CREATE POLICY "MFA founder can read agent applications"
ON public.agent_applications FOR SELECT TO authenticated
USING ((SELECT public.current_platform_founder()));

CREATE POLICY "MFA founder can read application reviews"
ON public.agent_application_reviews FOR SELECT TO authenticated
USING ((SELECT public.current_platform_founder()));

CREATE POLICY "MFA founder can read founding benefits"
ON public.founding_agent_benefits FOR SELECT TO authenticated
USING ((SELECT public.current_platform_founder()));

-- Preserve the existing atomic review procedure, changing only the actor authorization.
-- No account, role, application, benefit or audit row is created by this migration.
CREATE OR REPLACE FUNCTION public.review_agent_application(
  _application_id uuid,
  _new_status public.agent_application_status,
  _note text DEFAULT NULL
)
RETURNS public.agent_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _reviewer uuid := auth.uid();
  _application public.agent_applications;
  _slot integer;
  _from_status public.agent_application_status;
BEGIN
  IF _reviewer IS NULL OR NOT (
    public.has_role(_reviewer, 'admin') OR public.current_platform_founder()
  ) THEN
    RAISE EXCEPTION 'Authorized reviewer required' USING ERRCODE = '42501';
  END IF;

  IF _new_status IS NULL OR _new_status NOT IN ('approved', 'rejected', 'needs_revision') THEN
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

  IF _application.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending applications can be reviewed' USING ERRCODE = '22023';
  END IF;

  IF _application.user_id = _reviewer OR NOT public.is_active_member(_application.user_id) THEN
    RAISE EXCEPTION 'Applicant not eligible for review' USING ERRCODE = '42501';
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

  _from_status := _application.status;

  UPDATE public.agent_applications
  SET status = _new_status, updated_at = now()
  WHERE id = _application_id
  RETURNING * INTO _application;

  INSERT INTO public.agent_application_reviews (
    application_id, reviewer_id, from_status, to_status, note
  ) VALUES (
    _application_id, _reviewer, _from_status, _new_status, NULLIF(btrim(_note), '')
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

REVOKE EXECUTE ON FUNCTION public.review_agent_application(uuid, public.agent_application_status, text) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_agent_application(uuid, public.agent_application_status, text) TO authenticated;
