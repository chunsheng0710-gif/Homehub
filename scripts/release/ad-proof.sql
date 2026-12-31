-- Run after agent-reopen, in one transaction. Never update a listing to hide it.
set local lock_timeout='3s';
revoke execute on function public.av_check_ad(uuid,text,text,text,text,boolean,date,date,text,text) from public,anon,authenticated,service_role;
create table av_ads.requests (
 id uuid primary key default gen_random_uuid(), lid uuid not null, owner_id uuid not null,
 created timestamptz not null default clock_timestamp(), revision timestamptz not null,
 edition boolean not null, snapshot jsonb not null, fields jsonb not null,
 decision text, reason text, reviewer uuid, decided timestamptz, review_id bigint unique references av_ads.reviews,
 checks jsonb, source_ref text
);
create index ad_requests_parent on av_ads.requests(lid,created desc);
create index ad_requests_owner on av_ads.requests(owner_id,created desc);
alter table av_ads.requests enable row level security;
revoke all on av_ads.requests from public,anon,authenticated,service_role;

create function av_ads.content(l uuid,editing boolean) returns jsonb language sql stable set search_path='' as $$
 select (to_jsonb(p)-array['title','price_twd','description','status','created_at','updated_at','published_at','agent_id']) ||
 case when editing then (select draft from av_edit.state where lid=l and owner_id=p.agent_id and base=p.updated_at and p.status='published')
 else jsonb_build_object('title',p.title,'price',p.price_twd,'description',p.description,
 'photos',array(select id from public.listing_photos where listing_id=l and ready order by position,id)) end
 from public.property_listings p where p.id=l
$$;

-- A privately approved replacement cannot displace the live copy until the owner applies it.
create function av_ads.match_version(l uuid,editing boolean) returns av_ads.reviews language sql stable security definer set search_path='' as $$
 select r.* from av_ads.reviews r join av_ads.requests q on q.review_id=r.id
 join public.agent_applications a on a.id=r.application and a.user_id=r.agent and a.updated_at=r.revision and a.status='approved'
 join public.property_listings p on p.id=r.lid and p.agent_id=r.agent
 where r.lid=l and r.credit is not null and q.decision='approve'
 and q.snapshot=av_ads.content(l,editing)
 and (not editing or q.edition)
 and not exists(select from av_ads.requests newer where newer.lid=l and newer.review_id>r.id and newer.snapshot=q.snapshot)
 and r.id >= coalesce((select max(id) from av_ads.reviews where lid=l and credit is null),0)
 and r.id >= coalesce((select max(e.review) from av_ads.events e where e.lid=l and e.kind='apply' and e.version<>p.updated_at and exists(select from av_ads.requests x where x.review_id=e.review)),0)
 and least(r.expires,r.mandate_end)>=(statement_timestamp() at time zone 'Asia/Taipei')::date
 and public.is_active_member(r.agent) and exists(select from public.user_roles u where u.user_id=r.agent and role='agent')
 order by r.id desc limit 1
$$;
create or replace function av_ads.current_review(l uuid) returns av_ads.reviews language sql stable security definer set search_path='' as $$
 select * from av_ads.match_version(l,false)
$$;
revoke all on all functions in schema av_ads from public,anon,authenticated,service_role;
create or replace function public.listing_is_visible(_listing uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
 select 1 from public.property_listings l
 join public.property_listing_addresses a on a.listing_id=l.id
 where l.id=_listing and l.status='published' and public.listing_owner_eligible(l.agent_id)
 and not exists (select 1 from unnest(array[l.title,l.city,l.district,l.street_label,l.description]) f(value)
 where public.listing_text_has_private_address(value,a.exact_address))
 and (av_ads.current_review(l.id)).id is not null and not exists (select from av_ads.corrections c where c.owner_id=l.agent_id
   and c.returned_at>=coalesce((av_ads.current_review(l.id)).checked_at,'-infinity'::timestamptz))
 )
$$;
create or replace function av_ads.record(l uuid,u uuid,k text,d text) returns void language plpgsql security definer set search_path='' as $$
declare r av_ads.reviews;
begin
 if d is distinct from 'mandate-signed-ad-v2' or auth.uid() is distinct from u or u is null then raise exception 'Ad declaration required' using errcode='42501';end if;
 perform 1 from public.property_listings where id=l and agent_id=u for update;
 if not found then raise exception 'Not owner' using errcode='42501';end if;
 r:=av_ads.match_version(l,k='apply');
 if r.id is null or r.agent is distinct from u then raise exception 'Ad verification required' using errcode='42501';end if;
 insert into av_ads.events(lid,actor,review,kind,version,declaration)
 select l,u,r.id,k,updated_at,d from public.property_listings where id=l;
end $$;
create function public.av_ad_case(_lid uuid,_op text,_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); p public.property_listings; a public.agent_applications; q av_ads.requests;
 founder boolean:=_op in ('inspect','approve','return','revoke'); edit boolean;
 f jsonb; v jsonb; kind text; license text; until_day date; today date:=(clock_timestamp() at time zone 'Asia/Taipei')::date;
 rid bigint; deadline date; why text:=btrim(_data->>'reason'); result jsonb; reg carina_private.registry_checks;
begin
 if u is null or not public.is_active_member(u) or _op is null or _op not in ('inspect','approve','return','revoke','read','submit')
 or jsonb_typeof(_data) is distinct from 'object' or length(_data::text)>3000 then raise insufficient_privilege;end if;
 if founder then perform public.lock_billing_founder(u);end if;
 select * into p from public.property_listings where id=_lid for update;
 if not found or founder=(p.agent_id=u) then raise insufficient_privilege;end if;
 select * into strict a from public.agent_applications where user_id=p.agent_id for update;
 if not founder and (a.status is distinct from 'approved' or not exists(select from public.user_roles where user_id=u and role='agent')) then raise insufficient_privilege;end if;
 select * into q from av_ads.requests where lid=_lid and owner_id=p.agent_id order by created desc limit 1;
 if _op in ('inspect','read') then
  result:=jsonb_build_object('version',q.id,'fields',q.fields,'decision',q.decision,'reason',q.reason,
   'edition',q.edition,'current',coalesce(q.revision=a.updated_at and q.snapshot=av_ads.content(_lid,q.edition),false),
   'valid',(av_ads.current_review(_lid)).id is not null,'editable',av_ads.content(_lid,true) is not null,
   'baseHash',md5(av_ads.content(_lid,false)::text),'editHash',md5(av_ads.content(_lid,true)::text),
   'visible',public.listing_is_visible(_lid),'title',p.title,'agentKind',a.credential_type,
   'company',a.brokerage_name,'number',a.credential_number,'branch',a.branch_name,'permit',a.brokerage_license_number);
  if founder then result:=result||jsonb_build_object('copy',q.snapshot);end if;
  return result;
 end if;
 if not (_data?'version') or (_data->>'version') is distinct from q.id::text then raise exception 'Stale';end if;
 if _op in ('return','revoke') then
  if q.id is null or (_op='return' and q.decision is not null)
   or why is null or length(why) not between 3 and 300 or why !~ '[一-鿿A-Za-z]' or why ~ '[0-9]{8}|@'
   then raise invalid_parameter_value;end if;
  if _op='return' then
   update av_ads.requests set decision='return',reviewer=u,decided=clock_timestamp(),reason=why where id=q.id;
  else
   perform public.av_check_ad(_lid,null,null,null,null,null,null,null,'revoke-'||q.id::text,'revoke');
   insert into av_ads.requests(lid,owner_id,revision,edition,snapshot,fields,decision,reason,reviewer,decided)
   values(_lid,p.agent_id,a.updated_at,false,av_ads.content(_lid,false),q.fields,'revoke',why,u,clock_timestamp());
  end if;
  return 'true';
 end if;
 if a.status is distinct from 'approved' or not public.is_active_member(p.agent_id)
 or not exists(select from public.user_roles where user_id=p.agent_id and role='agent') then raise insufficient_privilege;end if;
 if _op='submit' then
   if _data->>'consent' is distinct from 'authorized-signed-v3' or jsonb_typeof(_data->'edition') is distinct from 'boolean' then raise insufficient_privilege;end if;
   if (select count(*) from av_ads.requests where owner_id=u and created>clock_timestamp()-interval '1 hour')>=30 then raise exception 'Limit';end if;
   edit:=(_data->>'edition')::boolean; f:=_data->'fields';
 else
   if q.id is null or q.decision is not null or a.updated_at<>q.revision or (_data->>'proof') is null
     or (_data->>'proof') !~ '^[A-Za-z0-9_-]{4,48}$' then raise insufficient_privilege;end if;
   edit:=q.edition; f:=q.fields;
 end if;
 v:=av_ads.content(_lid,edit);
 if v is null or (_op='submit' and (_data->>'snapshot') is distinct from md5(v::text)) or (_op='approve' and v is distinct from q.snapshot) then raise exception 'Stale';end if;
 kind:=case when a.credential_type in ('經紀人','不動產經紀人') then 'broker'
  when a.credential_type in ('營業員','經紀營業員','不動產經紀營業員') then 'sales' else '' end;
 select * into reg from carina_private.registry_checks where application_id=a.id order by id desc limit 1;
 license:=coalesce(nullif(btrim(a.brokerage_license_number),''),btrim(reg.license));
 if jsonb_typeof(f) is distinct from 'object' or kind='' or f->>'role' is distinct from kind
 or not (f ?& array['agency','branch','permit','mode','broker','cert','mandate','signature','brokerEnd','mandateEnd','signEnd','role'])
 or f-array['agency','branch','permit','mode','broker','cert','mandate','signature','brokerEnd','mandateEnd','signEnd','role','staff','number','staffEnd']<>'{}'
 or exists(select from jsonb_each(f) x where jsonb_typeof(x.value)<>'string' or (f->>x.key)<>btrim(f->>x.key))
 or f->>'agency' is distinct from btrim(a.brokerage_name)
 or f->>'mode' not in ('加盟經營','非加盟經營')
 or f->>'branch' !~ '^[一-鿿A-Za-z0-9（）()·・ -]{2,60}$' or f->>'branch' ~ '[0-9]{8}' or f->>'branch' !~ '[一-鿿A-Za-z]'
 or (license is not null and f->>'permit'<>license)
 or exists(select from unnest(array[f->>'permit',f->>'cert']) s where s !~ '^[一-鿿A-Za-z0-9（）() -]{4,48}$' or s !~ '[0-9]' or s !~ '[一-鿿A-Za-z]' or s ~ '[0-9]{9}')
 or f->>'broker' !~ '^[一-鿿A-Za-z·・ ]{2,30}$'
 or (kind='broker' and (f ?| array['staff','number','staffEnd'] or f->>'cert' is distinct from btrim(a.credential_number)))
 or (kind='sales' and (not (f ?& array['staff','number','staffEnd']) or f->>'number' is distinct from btrim(a.credential_number)
    or f->>'staff' !~ '^[一-鿿A-Za-z·・ ]{2,30}$' or f->>'cert'=f->>'number'))
 or f->>'mandate' !~ '^[A-Za-z0-9_-]{4,48}$' or f->>'signature' !~ '^[A-Za-z0-9_-]{4,48}$'
 or exists(select from jsonb_each_text(f) x where x.key like '%End' and (x.value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or x.value::date<today))
 then raise invalid_parameter_value;end if;
 if _op='submit' then
   insert into av_ads.requests(lid,owner_id,revision,edition,snapshot,fields) values(_lid,u,a.updated_at,edit,v,f);
   return 'true';
 end if;
 if _data->'checks' is distinct from (jsonb_build_object('agency',true,'broker',true,'brokerJob',true,'mandate',true,'signature',true,'copy',true)
 ||case when kind='sales' then '{"staff":true,"staffJob":true}'::jsonb else '{}'::jsonb end)
 or (reg.id is not null and (reg.valid_until is null or reg.valid_until<today or not(reg.business_ok and reg.permit_ok and reg.credential_ok and reg.employment_ok)
 or reg.license is distinct from (f->>'permit'))) then raise insufficient_privilege;end if;
 until_day:=least((f->>'brokerEnd')::date,(f->>'staffEnd')::date,reg.valid_until);
 deadline:=least((f->>'mandateEnd')::date,(f->>'signEnd')::date);
 perform public.av_check_ad(_lid,f->>'agency',coalesce(f->>'staff',f->>'broker'),
  case when kind='sales' then '不動產經紀營業員' else '不動產經紀人' end,coalesce(f->>'number',f->>'cert'),
  f->>'mode'='加盟經營',until_day,deadline,_data->>'proof','verified-public-v1');
 select id into strict rid from av_ads.reviews where lid=_lid order by id desc limit 1;
 update av_ads.reviews set credit=credit||jsonb_build_object('branch',f->>'branch','permit',f->>'permit','broker',f->>'broker','cert',f->>'cert') where id=rid;
 update av_ads.requests set decision='approve',reviewer=u,decided=clock_timestamp(),review_id=rid,checks=_data->'checks',source_ref=_data->>'proof' where id=q.id;
 return 'true';
end $$;
revoke all on function public.av_ad_case(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.av_ad_case(uuid,text,jsonb) to authenticated;
create function public.av_ad_inbox() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.lock_billing_founder(auth.uid());
 return coalesce((select jsonb_agg(jsonb_build_object('lid',t.lid,'title',t.title,'at',t.created) order by t.created)
 from (select q.lid,p.title,q.created from av_ads.requests q join public.property_listings p on p.id=q.lid and p.agent_id=q.owner_id
 where q.decision is null and not exists(select from av_ads.requests n where n.lid=q.lid and n.created>q.created)
 order by q.created limit 50) t),'[]'::jsonb);
end $$;
revoke all on function public.av_ad_inbox() from public,anon,authenticated,service_role;
grant execute on function public.av_ad_inbox() to authenticated;
notify pgrst,'reload schema';
