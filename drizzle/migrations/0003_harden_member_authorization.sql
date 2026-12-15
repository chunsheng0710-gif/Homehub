-- Phase 2.2: apply only in an isolated database until validated.
CREATE OR REPLACE FUNCTION public.is_active_member(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND status = 'active') $$;
REVOKE ALL ON FUNCTION public.is_active_member(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(_user_id = auth.uid(), false)
    AND public.is_active_member(_user_id)
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

CREATE OR REPLACE FUNCTION public.current_member_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.is_active_member(auth.uid()) $$;
REVOKE ALL ON FUNCTION public.current_member_active() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_member_active() TO authenticated;

-- Allow suspended users to see their own profile status only.
CREATE POLICY "Active members only" ON public.user_roles AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.current_member_active())) WITH CHECK ((SELECT public.current_member_active()));
CREATE POLICY "Active members only" ON public.agent_applications AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.current_member_active())) WITH CHECK ((SELECT public.current_member_active()));
CREATE POLICY "Active members only" ON public.agent_application_reviews AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.current_member_active())) WITH CHECK ((SELECT public.current_member_active()));
CREATE POLICY "Active members only" ON public.founding_agent_benefits AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.current_member_active())) WITH CHECK ((SELECT public.current_member_active()));

REVOKE ALL ON public.profiles, public.user_roles, public.agent_applications,
  public.agent_application_reviews, public.founding_agent_benefits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles, public.user_roles, public.agent_applications,
  public.agent_application_reviews, public.founding_agent_benefits TO authenticated;
GRANT INSERT (user_id, brokerage_name, branch_name, brokerage_license_number,
  credential_type, credential_number, contact_email, contact_phone)
ON public.agent_applications TO authenticated;

DROP POLICY IF EXISTS "Members can resubmit only their own revised application" ON public.agent_applications;
CREATE OR REPLACE FUNCTION public.resubmit_agent_application(
  _brokerage_name text, _branch_name text, _brokerage_license_number text,
  _credential_type text, _credential_number text, _contact_email text, _contact_phone text
) RETURNS public.agent_applications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  _result public.agent_applications;
BEGIN
  IF NOT public.current_member_active() THEN
    RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY[_brokerage_name, _branch_name,
    _brokerage_license_number, _credential_type, _credential_number, _contact_email,
    _contact_phone]) AS fields(value) WHERE NULLIF(btrim(value), '') IS NULL) THEN
    RAISE EXCEPTION 'Application details required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.agent_applications SET
    brokerage_name = btrim(_brokerage_name), branch_name = btrim(_branch_name),
    brokerage_license_number = btrim(_brokerage_license_number),
    credential_type = btrim(_credential_type), credential_number = btrim(_credential_number),
    contact_email = btrim(_contact_email), contact_phone = btrim(_contact_phone),
    status = 'pending', updated_at = now()
  WHERE user_id = auth.uid() AND status IN ('needs_revision', 'rejected')
  RETURNING * INTO _result;
  IF NOT FOUND THEN RAISE EXCEPTION 'No eligible application' USING ERRCODE = '42501'; END IF;
  RETURN _result;
END;
$$;
REVOKE ALL ON FUNCTION public.resubmit_agent_application(text,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resubmit_agent_application(text,text,text,text,text,text,text) TO authenticated;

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
  IF _reviewer IS NULL OR NOT public.has_role(_reviewer, 'admin') THEN
    RAISE EXCEPTION 'Administrator authorization required' USING ERRCODE = '42501';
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
