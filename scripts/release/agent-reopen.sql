-- Atomic, after ad-credit. No backfill or listing writes.
set local lock_timeout='3s';
create table av_ads.corrections (
 review_id uuid primary key, application_id uuid not null, owner_id uuid not null,
 previous_version timestamptz not null, returned_at timestamptz not null,
 agency text, credential_type text, credential_number text,
 unique(application_id,previous_version)
);
create index on av_ads.corrections(owner_id,returned_at desc);
alter table av_ads.corrections enable row level security;
revoke all on av_ads.corrections from public,anon,authenticated,service_role;

create function public.av_reopen_agent(_id uuid,_version timestamptz,_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.agent_applications; actor uuid:=auth.uid(); rid uuid; stamp timestamptz;
begin
 perform public.lock_billing_founder(actor);
 if _reason is null or _reason !~ '[^[:space:]　]' or char_length(_reason)>1000 then
   raise exception 'Reason required' using errcode='22023';
 end if;
 select * into a from public.agent_applications where id=_id for update;
 if not found or a.status is distinct from 'approved' or a.user_id=actor
    or _version is null or a.updated_at is distinct from _version
    or public.is_active_member(a.user_id) is not true then
    raise exception 'Stale or ineligible' using errcode='42501';
 end if;
 stamp:=clock_timestamp();
 update public.agent_applications set status='needs_revision',updated_at=stamp where id=a.id;
 insert into public.agent_application_reviews(application_id,reviewer_id,from_status,to_status,note,created_at)
 values(a.id,actor,'approved','needs_revision',btrim(_reason),stamp) returning id into rid;
 insert into av_ads.corrections values(rid,a.id,a.user_id,a.updated_at,stamp,a.brokerage_name,a.credential_type,a.credential_number);
 return true;
end $$;
revoke all on function public.av_reopen_agent(uuid,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.av_reopen_agent(uuid,timestamptz,text) to authenticated;

-- Preserve the existing privacy predicate. Reapproval alone must not restore an old ad.
create or replace function public.listing_is_visible(_listing uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
 select 1 from public.property_listings l
 join public.property_listing_addresses a on a.listing_id=l.id
 where l.id=_listing and l.status='published' and public.listing_owner_eligible(l.agent_id)
 and not exists (select 1 from unnest(array[l.title,l.city,l.district,l.street_label,l.description]) f(value)
 where public.listing_text_has_private_address(value,a.exact_address))
 and not exists (select from av_ads.corrections c where c.owner_id=l.agent_id
   and c.returned_at>=coalesce((av_ads.current_review(l.id)).checked_at,'-infinity'::timestamptz))
 )
$$;
notify pgrst,'reload schema';
