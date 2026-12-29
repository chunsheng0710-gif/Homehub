-- Apply after 0030 in one transaction. No historical prices or application identifiers are rewritten.
set local lock_timeout='3s';
alter table public.agent_applications add column company_tax_id text;
grant insert (company_tax_id) on public.agent_applications to authenticated;
alter table public.agent_applications add constraint independent_company_id check (
 company_tax_id is null or (company_tax_id ~ '^[0-9]{8}$' and brokerage_license_number is null)
);
-- Legacy records remain available for correction. Old clients cannot insert incomplete new requests.
create function carina_private.require_identifier() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='pending' and new.company_tax_id is null and
   (nullif(btrim(new.brokerage_license_number),'') is null or btrim(new.brokerage_license_number) ~ '^[0-9]{8}$') then
   raise exception 'Company ID or license required' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function carina_private.require_identifier() from public,anon,authenticated,service_role;
create trigger pending_identity before insert or update on public.agent_applications
 for each row execute function carina_private.require_identifier();

create function public.resubmit_agent_application_v2(_brokerage_name text,_branch_name text,
 _brokerage_license_number text,_credential_type text,_credential_number text,
 _contact_email text,_contact_phone text,_company_tax_id text)
 returns public.agent_applications language plpgsql security definer set search_path='' as $$
declare a public.agent_applications;
begin
 if public.current_member_active() is not true then raise exception 'Denied' using errcode='42501'; end if;
 if exists(select from unnest(array[_brokerage_name,_branch_name,_credential_type,_credential_number,_contact_email,_contact_phone]) v where nullif(btrim(v),'') is null) then
   raise exception 'Missing fields' using errcode='22023';
 end if;
 update public.agent_applications set brokerage_name=btrim(_brokerage_name),branch_name=btrim(_branch_name),
 brokerage_license_number=nullif(btrim(_brokerage_license_number),''),company_tax_id=nullif(btrim(_company_tax_id),''),
 credential_type=btrim(_credential_type),credential_number=btrim(_credential_number),
 contact_email=btrim(_contact_email),contact_phone=btrim(_contact_phone),status='pending',updated_at=clock_timestamp()
 where user_id=auth.uid() and status in ('needs_revision','rejected') returning * into a;
 if not found then raise exception 'No eligible application' using errcode='42501'; end if;
 return a;
end $$;
revoke all on function public.resubmit_agent_application_v2(text,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.resubmit_agent_application_v2(text,text,text,text,text,text,text,text) to authenticated;

create table carina_private.registry_checks(
 id bigint generated always as identity primary key, application_id uuid not null,
 revision timestamptz not null, checked_by uuid not null, checked_at timestamptz not null default clock_timestamp(),
 source text not null default 'https://resim.moi.gov.tw/', license text,
 business_ok boolean not null, permit_ok boolean not null, credential_ok boolean not null,
 employment_ok boolean not null, valid_until date, evidence text not null,
 check(char_length(evidence) between 1 and 400), check(char_length(license)<=100)
);
create index registry_checks_by_application on carina_private.registry_checks(application_id,revision,id desc);
alter table carina_private.registry_checks enable row level security;
revoke all on carina_private.registry_checks from public,anon,authenticated,service_role;
create function carina_private.verified(_id uuid,_version timestamptz) returns boolean
 language sql stable security invoker set search_path='' as $$
 select coalesce((select business_ok and permit_ok and credential_ok and employment_ok
   and nullif(btrim(license),'') is not null and valid_until >= (clock_timestamp() at time zone 'Asia/Taipei')::date
   and checked_at>clock_timestamp()-interval '24 hours'
   and public.is_active_member(checked_by)
   and (exists(select from public.user_roles r where r.user_id=checked_by and r.role='admin')
       or exists(select from public.platform_founder f where f.user_id=checked_by))
  from carina_private.registry_checks where application_id=_id and revision=_version order by id desc limit 1),false)
$$;
revoke all on function carina_private.verified(uuid,timestamptz) from public,anon,authenticated,service_role;
create function public.review_agent_checked(_id uuid,_version timestamptz,_decision text,_note text,
 _business boolean,_permit boolean,_credential boolean,_employment boolean,_license text,_until date,_evidence text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.agent_applications; u uuid:=auth.uid();
begin
 if u is null or (public.has_role(u,'admin') or public.current_platform_founder()) is not true then
   raise exception 'Denied' using errcode='42501';
 end if;
 select * into a from public.agent_applications where id=_id for update;
 if not found or a.status<>'pending' or a.user_id=u or a.updated_at is distinct from _version or public.is_active_member(a.user_id) is not true then
   raise exception 'Stale or ineligible' using errcode='42501';
 end if;
 if _decision is null or _decision not in ('record','approved','rejected','needs_revision') then raise exception 'Invalid action'; end if;
 if _decision in ('record','approved') or nullif(btrim(_evidence),'') is not null then
   if _evidence is null or _evidence !~ '[^[:space:]]' or (_permit and (nullif(btrim(_license),'') is null or btrim(_license) ~ '^[0-9]{8}$' or
     (a.brokerage_license_number is not null and btrim(_license)<>btrim(a.brokerage_license_number)))) then
     raise exception 'Official reference or license mismatch' using errcode='22023';
   end if;
   insert into carina_private.registry_checks(application_id,revision,checked_by,business_ok,permit_ok,credential_ok,employment_ok,license,valid_until,evidence)
   values(a.id,a.updated_at,u,_business,_permit,_credential,_employment,nullif(btrim(_license),''),_until,btrim(_evidence));
 end if;
 if _decision<>'record' then
   perform public.review_agent_application(_id,_decision::public.agent_application_status,_note);
 end if;
 return true;
end $$;
revoke all on function public.review_agent_checked(uuid,timestamptz,text,text,boolean,boolean,boolean,boolean,text,date,text) from public,anon,authenticated,service_role;
grant execute on function public.review_agent_checked(uuid,timestamptz,text,text,boolean,boolean,boolean,boolean,text,date,text) to authenticated;

create or replace function carina_private.review(_application_id uuid,_new_status public.agent_application_status,
 _note text,_grant uuid,_issuer uuid,_revision text)
returns public.agent_applications language plpgsql security invoker set search_path='' as $$
DECLARE
  _reviewer uuid := auth.uid();
  _application public.agent_applications;
  _slot integer;
  _from_status public.agent_application_status;
BEGIN
  IF _grant IS NULL AND (_reviewer IS NULL OR NOT (
    public.has_role(_reviewer, 'admin') OR public.current_platform_founder()
  )) THEN
    RAISE EXCEPTION 'Authorized reviewer required' USING ERRCODE = '42501';
  END IF;

  IF _new_status IS NULL OR _new_status NOT IN ('approved', 'rejected', 'needs_revision') THEN
    RAISE EXCEPTION 'Invalid review status' USING ERRCODE = '22023';
  END IF;

  IF _new_status IN ('rejected', 'needs_revision') AND coalesce(_note,'') !~ '[^[:space:]]' THEN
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

  IF _grant IS NOT NULL AND (_issuer IS NULL OR _reviewer IS NOT NULL OR _application.user_id=_issuer
    OR extract(epoch from _application.updated_at)::text IS DISTINCT FROM _revision) THEN
    RAISE EXCEPTION 'Stale or ineligible' USING ERRCODE='42501';
  END IF;
  IF _application.user_id = coalesce(_reviewer,_issuer) OR NOT public.is_active_member(_application.user_id) THEN
    RAISE EXCEPTION 'Applicant not eligible for review' USING ERRCODE = '42501';
  END IF;

  IF _new_status = 'approved' AND (
    NULLIF(btrim(_application.brokerage_name), '') IS NULL OR
    NULLIF(btrim(_application.branch_name), '') IS NULL OR
    (NULLIF(btrim(_application.brokerage_license_number), '') IS NULL AND _application.company_tax_id IS NULL) OR
    NOT carina_private.verified(_application.id,_application.updated_at) OR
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
    application_id, reviewer_id, carina_grant_id, from_status, to_status, note
  ) VALUES (
    _application_id, _reviewer, _grant, _from_status, _new_status, NULLIF(btrim(_note), '')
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
revoke all on function carina_private.review(uuid,public.agent_application_status,text,uuid,uuid,text)
 from public,anon,authenticated,service_role;

create or replace function public.carina_review(_action text,_application uuid default null,
 _revision text default null,_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 token text:=current_setting('request.headers',true)::jsonb->>'x-arelvoni-carina';
 g carina_private.delegations;
 items jsonb; result public.agent_applications;
begin
 if auth.uid() is not null or token is null or token !~ '^carina_[a-f0-9]{64}$' then
   raise exception 'Denied' using errcode='42501';
 end if;
 select * into g from carina_private.delegations where revoked_at is null
  and fingerprint=sha256(convert_to(token,'UTF8')) for update;
 if not found or g.expires_at<=clock_timestamp() or not public.is_active_member(g.issuer)
  or not exists(select from public.platform_founder where user_id=g.issuer) then
   raise exception 'Denied' using errcode='42501';
 end if;
 if g.last_request>clock_timestamp()-interval '1 second' then raise exception 'Slow down'; end if;
 update carina_private.delegations set last_request=clock_timestamp() where id=g.id;
 perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
 if _action='pending' then
   select coalesce(jsonb_agg(q),'[]'::jsonb) into items from (
     select a.id,extract(epoch from a.updated_at)::text as revision,a.brokerage_name,a.branch_name,
       a.company_tax_id,a.brokerage_license_number,carina_private.verified(a.id,a.updated_at) as official_check_passed,a.credential_type,a.credential_number,
       coalesce(a.contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$',false) as email_format_ok,
       coalesce(nullif(btrim(a.contact_phone),'') is not null,false) as phone_present
     from public.agent_applications a where a.status='pending' and a.user_id<>g.issuer
      and public.is_active_member(a.user_id) order by a.created_at,a.id limit 20
   ) q;
   insert into carina_private.events(grant_id,actor,action,application_id,revision)
     select g.id,'Carina','pending',(x->>'id')::uuid,x->>'revision' from jsonb_array_elements(items) x;
   if jsonb_array_length(items)=0 then
     insert into carina_private.events(grant_id,actor,action) values(g.id,'Carina','pending');
   end if;
   return items;
 end if;
 if _action is null or _action not in ('approved','rejected','needs_revision') or
   _reason is null or char_length(_reason)>1000 or _reason !~ '[^[:space:]]' then
   raise exception 'Invalid review or reason' using errcode='22023';
 end if;
 if not exists(select from carina_private.events where grant_id=g.id and action='pending'
     and application_id=_application and revision=_revision) then
   raise exception 'Read pending revision first' using errcode='42501';
 end if;
 result:=carina_private.review(_application,_action::public.agent_application_status,btrim(_reason),g.id,g.issuer,_revision);
 if g.expires_at<=clock_timestamp() then raise exception 'Expired' using errcode='42501'; end if;
 insert into carina_private.events(grant_id,actor,action,application_id,revision,reason)
 values(g.id,'Carina',_action,_application,_revision,btrim(_reason));
 return jsonb_build_object('id',result.id,'status',result.status);
end $$;
revoke all on function public.carina_review(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.carina_review(text,uuid,text,text) to anon;
