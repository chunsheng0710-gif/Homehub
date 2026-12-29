-- Run in one transaction. No login, app role or grant seeded.
set local lock_timeout='3s';
create schema carina_private;
revoke all on schema carina_private from public, anon, authenticated, service_role;
create table carina_private.delegations (
 id uuid primary key default gen_random_uuid(),
 issuer uuid not null, fingerprint bytea unique not null check(octet_length(fingerprint)=32),
 issued_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null, revoked_at timestamptz,
 last_request timestamptz
);
create unique index carina_single_active on carina_private.delegations ((true)) where revoked_at is null;
create table carina_private.events (
 id bigint generated always as identity primary key,
 grant_id uuid not null references carina_private.delegations,
 occurred_at timestamptz not null default clock_timestamp(),
 actor text not null, action text not null, application_id uuid, revision text, reason text
);
create index carina_read_revision on carina_private.events(grant_id,application_id,revision) where action='pending';
alter table carina_private.delegations enable row level security;
alter table carina_private.events enable row level security;
revoke all on all tables in schema carina_private from public, anon, authenticated, service_role;

-- Exactly one accountable actor. No fictitious member or founder impersonation.
alter table public.agent_application_reviews
 add column carina_grant_id uuid references carina_private.delegations(id),
 alter column reviewer_id drop not null,
 add constraint review_exact_actor check (
 (reviewer_id is not null and carina_grant_id is null) or
 (reviewer_id is null and carina_grant_id is not null and nullif(btrim(note),'') is not null)
 );

create function public.carina_control(_action text, _fingerprint text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g carina_private.delegations; u uuid:=auth.uid();
begin
 if u is null or public.current_platform_founder() is not true then
   raise exception 'Founder MFA required' using errcode='42501';
 end if;
 if _action in ('authorize','revoke') then
   perform pg_advisory_xact_lock(7293030);
   update carina_private.delegations set revoked_at=clock_timestamp() where revoked_at is null returning * into g;
   if found then
     insert into carina_private.events(grant_id,actor,action) values(g.id,u::text,'revoke');
   end if;
   if _action='authorize' then
     if _fingerprint is null or _fingerprint !~ '^carina-sha256:[a-f0-9]{64}$' then
       raise exception 'Invalid pairing fingerprint';
     end if;
     insert into carina_private.delegations(issuer,fingerprint,expires_at)
       values(u,decode(split_part(_fingerprint,':',2),'hex'),clock_timestamp()+interval '24 hours') returning * into g;
     insert into carina_private.events(grant_id,actor,action) values(g.id,u::text,'authorize');
   end if;
 elsif _action is distinct from 'status' then raise exception 'Unknown operation';
 end if;
 select * into g from carina_private.delegations where revoked_at is null and issuer=u and expires_at>clock_timestamp();
 return jsonb_build_object('expires',g.expires_at,'events',(
  select coalesce(jsonb_agg(e order by e.id desc),'[]'::jsonb) from
  (select id,occurred_at,action,application_id,reason from carina_private.events order by id desc limit 10) e));
end $$;
revoke all on function public.carina_control(text,text) from public,anon,authenticated,service_role;
grant execute on function public.carina_control(text,text) to authenticated;

-- Shared transaction from 0027. Callers cannot choose their actor or bypass the checks.
create function carina_private.review(_application_id uuid,_new_status public.agent_application_status,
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

create or replace function public.review_agent_application(_application_id uuid,_new_status public.agent_application_status,_note text default null)
returns public.agent_applications language plpgsql security definer set search_path='' as $$
begin
 return carina_private.review(_application_id,_new_status,_note,null,null,null);
end $$;
revoke all on function public.review_agent_application(uuid,public.agent_application_status,text)
 from public,anon,authenticated,service_role;
grant execute on function public.review_agent_application(uuid,public.agent_application_status,text) to authenticated;

-- Only machine calls with a scoped secret injected by a trusted connector.
create function public.carina_review(_action text,_application uuid default null,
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
       a.brokerage_license_number,a.credential_type,a.credential_number,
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
