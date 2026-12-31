-- Run atomically after listing-revisions. No backfill, no changes to listing rows.
create schema av_ads;
revoke all on schema av_ads from public,anon,authenticated,service_role;
create table av_ads.reviews(
 id bigint generated always as identity primary key, lid uuid not null, agent uuid not null,
 application uuid not null, revision timestamptz not null, reviewer uuid not null,
 checked_at timestamptz not null default clock_timestamp(), evidence text not null,
 expires date not null, mandate_end date not null, credit jsonb);
create index on av_ads.reviews(lid,id desc);
create table av_ads.events(
 id bigint generated always as identity primary key,lid uuid not null, actor uuid not null,
 review bigint not null references av_ads.reviews, kind text not null,
 version timestamptz not null, declaration text not null, at_time timestamptz not null default clock_timestamp());
alter table av_ads.reviews enable row level security;
alter table av_ads.events enable row level security;
revoke all on all tables in schema av_ads from public,anon,authenticated,service_role;

-- Founder enters the official record independently. Never copy private account/display names.
create function public.av_check_ad(_lid uuid,_agency text,_staff text,_kind text,_number text,
 _franchise boolean,_expires date,_end date,_ref text,_decision text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.agent_applications; owner_id uuid; c jsonb;
begin
 perform public.lock_billing_founder(auth.uid());
 select agent_id into strict owner_id from public.property_listings where id=_lid for update;
 select * into strict a from public.agent_applications where user_id=owner_id for update;
 if _ref is null or _ref !~ '^[A-Za-z0-9_-]{4,48}$' or owner_id=auth.uid() then raise exception 'Invalid review'; end if;
 if _decision='verified-public-v1' then
  if a.status is distinct from 'approved' or _agency is distinct from btrim(a.brokerage_name)
    or _number is distinct from btrim(a.credential_number)
    or _kind is distinct from (case when a.credential_type in ('經紀人','不動產經紀人') then '不動產經紀人'
      when a.credential_type in ('營業員','經紀營業員','不動產經紀營業員') then '不動產經紀營業員' else '' end)
    or _kind is null or _kind='' or _franchise is null or _expires is null or _end is null
    or not isfinite(_expires) or not isfinite(_end) or least(_expires,_end)<(clock_timestamp() at time zone 'Asia/Taipei')::date
    or _staff is null or _staff !~ '^[一-鿿A-Za-z·・ ]{2,30}$' or length(btrim(_staff))<2
    or _agency is null or _agency !~ '^[一-鿿A-Za-z0-9（）()·・ -]{2,60}$' or _agency ~ '[0-9]{8}'
    or _number is null or _number !~ '^[一-鿿A-Za-z0-9（）() -]{4,48}$' or _number !~ '[0-9]' or _number ~ '[0-9]{9}'
    then raise exception 'Invalid credentials'; end if;
  c:=jsonb_build_object('agency',_agency,'staff',btrim(_staff),'kind',_kind,'number',_number,'franchise',_franchise);
 elsif _decision is distinct from 'revoke' then raise exception 'Invalid decision';end if;
 insert into av_ads.reviews(lid,agent,application,revision,reviewer,evidence,expires,mandate_end,credit)
 values(_lid,owner_id,a.id,a.updated_at,auth.uid(),_ref,coalesce(_expires,current_date),coalesce(_end,current_date),c);
 return true;
end $$;
create function av_ads.current_review(l uuid) returns av_ads.reviews language sql stable security definer set search_path='' as $$
 select r.* from (select * from av_ads.reviews where lid=l order by id desc limit 1) r
 join public.agent_applications a on a.id=r.application and a.user_id=r.agent and a.updated_at=r.revision and a.status='approved'
 join public.property_listings p on p.id=l and p.agent_id=r.agent
 where r.credit is not null and least(r.expires,r.mandate_end)>=(statement_timestamp() at time zone 'Asia/Taipei')::date
 and public.is_active_member(r.agent) and exists(select from public.user_roles u where u.user_id=r.agent and role='agent')
$$;
create function public.av_ad_credit(_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select (av_ads.current_review(_id)).credit where exists(select from public.property_listings
 where id=_id and status='published' and public.listing_is_visible(_id))
$$;
create or replace view public.public_property_listings with (security_invoker=true) as
 select id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,bedrooms,living_rooms,bathrooms,
 floor,total_floors,building_age_years,has_parking,description,published_at,updated_at,public.av_ad_credit(id) as ad_credit
 from public.property_listings where status='published' and public.listing_is_visible(id);

create function av_ads.record(l uuid,u uuid,k text,d text) returns void language plpgsql security definer set search_path='' as $$
declare r av_ads.reviews;
begin
 if d is distinct from 'mandate-signed-ad-v2' or auth.uid() is distinct from u or u is null then raise exception 'Ad declaration required' using errcode='42501';end if;
 perform 1 from public.property_listings where id=l and agent_id=u for update;
 if not found then raise exception 'Not owner' using errcode='42501';end if;
 r:=av_ads.current_review(l);
 if r.id is null or r.agent is distinct from u then raise exception 'Ad verification required' using errcode='42501';end if;
 insert into av_ads.events(lid,actor,review,kind,version,declaration)
 select l,u,r.id,k,updated_at,d from public.property_listings where id=l;
end $$;
revoke all on all functions in schema av_ads from public,anon,authenticated,service_role;
revoke execute on function public.publish_authorized_listing(uuid,uuid,timestamptz,text),public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
create function public.av_ad_publish(_listing_id uuid,_expected uuid,_version timestamptz,_rights text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform av_ads.record(_listing_id,_expected,'publish',_rights);
 if public.publish_authorized_listing(_listing_id,_expected,_version,'listing-rights-v1') is distinct from true then raise exception 'Publish failed';end if;
 return true;
end $$;
create function public.av_ad_edit(_lid uuid,_owner uuid,_action text,_token uuid,_payload jsonb,_rights text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if _action='apply' then perform av_ads.record(_lid,_owner,'apply',_rights);end if;
 return public.av_edit_listing(_lid,_owner,_action,_token,_payload,case when _action='apply' then 'listing-rights-v1' end);
end $$;
revoke all on function public.av_check_ad(uuid,text,text,text,text,boolean,date,date,text,text),public.av_ad_credit(uuid),public.av_ad_publish(uuid,uuid,timestamptz,text),public.av_ad_edit(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.av_check_ad(uuid,text,text,text,text,boolean,date,date,text,text),public.av_ad_publish(uuid,uuid,timestamptz,text),public.av_ad_edit(uuid,uuid,text,uuid,jsonb,text) to authenticated;
grant execute on function public.av_ad_credit(uuid) to anon,authenticated;
notify pgrst,'reload schema';
