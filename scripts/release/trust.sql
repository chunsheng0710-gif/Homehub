-- After ad-proof, single transaction. No changes to existing cases or listings.
set local lock_timeout='3s';
create schema av_trust;
revoke all on schema av_trust from public,anon,authenticated,service_role;
create table av_trust.cases(
 id uuid primary key default gen_random_uuid(),creator uuid not null,lid uuid,
 category text not null,stage text not null default 'open',rev int not null default 1,
 created timestamptz not null default clock_timestamp(), updated timestamptz not null default clock_timestamp(),
 block_date timestamptz, credit bigint
);
create index case_mine on av_trust.cases(creator,updated desc);
create index case_inbox on av_trust.cases(updated desc);
create table av_trust.notes(
 ticket uuid not null references av_trust.cases, n int not null, actor uuid not null,
 action text not null, note text not null, proof text, stamp timestamptz not null default clock_timestamp(),
 primary key(ticket,n)
);
create table av_trust.preferences(member uuid primary key,remind boolean not null);
alter table av_trust.cases enable row level security;
alter table av_trust.notes enable row level security;
alter table av_trust.preferences enable row level security;
revoke all on all tables in schema av_trust from public,anon,authenticated,service_role;

create function public.av_trust_case(_owner uuid,_op text,_body jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); staff boolean:=_op in ('inbox','ask','close','block','release');
 k text:=_body->>'category'; l uuid:=(_body->>'lid')::uuid;
 msg text:=btrim(_body->>'note'); proof text:=nullif(btrim(_body->>'proof'),'');
 c av_trust.cases; outbox jsonb; b timestamptz;
begin
 if u is null or u is distinct from _owner or public.is_active_member(u) is not true
 or jsonb_typeof(_body) is distinct from 'object' or octet_length(_body::text)>6000
 or _op is null or _op not in ('inbox','ask','close','block','release','mine','create','reply','withdraw','prefs','summary','export') then raise insufficient_privilege;end if;
 if staff then perform public.lock_billing_founder(u);end if;
 if _op='prefs' then
  if jsonb_typeof(_body->'enabled') is distinct from 'boolean' then raise invalid_parameter_value;end if;
  insert into av_trust.preferences values(u,(_body->>'enabled')::boolean)
  on conflict(member) do update set remind=excluded.remind;
 end if;
 if _op in ('summary','prefs') then
  return jsonb_build_object('enabled',coalesce((select remind from av_trust.preferences where member=u),true),
    'waiting',(select count(*) from av_trust.cases where creator=u and stage='ask'));
 end if;
 if _op='export' then
  return jsonb_build_object('profile',(select jsonb_build_object('name',display_name,'email',email,'created',created_at) from public.profiles where id=u),
   'searches',(select coalesce(jsonb_agg(to_jsonb(s)-'user_id'),'[]') from public.member_saved_searches s where user_id=u),
   'favorites',(select coalesce(jsonb_agg(listing_id),'[]') from public.member_favorites where user_id=u and public.listing_is_visible(listing_id)),
   'views',(select coalesce(jsonb_agg(jsonb_build_object('id',listing_id,'at',viewed_at)),'[]') from public.member_recent_views where user_id=u and public.listing_is_visible(listing_id)));
 end if;
 if _op in ('mine','inbox') then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'category',x.category,'stage',x.stage,'lid',x.lid,'rev',x.rev,
   'history',(select jsonb_agg(jsonb_build_object('action',action,'note',note,'proof',notes.proof,'stamp',stamp) order by n) from av_trust.notes where ticket=x.id)) order by x.updated desc,x.id desc),'[]') into outbox
   from (select * from av_trust.cases where (staff or creator=u) and
    (not staff or _body->>'all'='true' or stage in ('open','reply','ask'))
   order by updated desc,id desc limit 10 offset greatest(0,least(100000,coalesce((_body->>'page')::int,0)*10))) x;
  return outbox;
 end if;
 if msg is null or char_length(msg) not between 5 and 700 or msg !~ '[一-鿿A-Za-z]'
 or char_length(proof)>250 or concat(msg,' ',proof) ~* '(https?:|www[.]|@|[0-9]{8}|[A-Z][12][0-9]{8})' then raise invalid_parameter_value;end if;
 if _op='create' then
  if k is null or k not in ('false','copyright','duplicate','identity','sold','other','appeal','service','correct','delete','access') then raise invalid_parameter_value;end if;
  perform pg_advisory_xact_lock(hashtext('av_trust'),hashtext(u::text));
  if (select count(*) from av_trust.cases where creator=u and created>clock_timestamp()-interval '24 hours')>=8
    or exists(select from av_trust.cases where creator=u and category=k and lid is not distinct from l and stage in ('open','ask','reply')) then raise exception 'Limit';end if;
  if k='appeal' then
   select m.blocked_at into strict b from public.listing_moderation_blocks m join public.property_listings p on p.id=m.listing_id where p.id=l and p.agent_id=u;
  elsif k in ('service','correct','delete','access') then
   if l is not null then raise invalid_parameter_value;end if;
  elsif l is null or not public.listing_is_visible(l) then raise insufficient_privilege;
  end if;
  insert into av_trust.cases(creator,lid,category,block_date,credit) values(u,l,k,b,(av_ads.current_review(l)).id) returning * into c;
 else
  select * into c from av_trust.cases where id=(_body->>'id')::uuid and (staff or creator=u) for update;
  if not found or c.rev is distinct from (_body->>'rev')::int or c.stage not in ('open','ask','reply') or (staff and c.creator=u) then raise insufficient_privilege;end if;
  if (_op='reply' and c.stage<>'ask') or (_op='ask' and (c.stage='ask' or c.rev>=17)) then raise insufficient_privilege;end if;
  if _op in ('block','release') then
   if c.lid is null or (_op='release')<>(c.category='appeal') or _body->'confirm' is distinct from 'true'::jsonb then raise insufficient_privilege;end if;
   perform 1 from public.property_listings where id=c.lid for update;
   if _op='block' and (not public.listing_is_visible(c.lid) or c.credit is distinct from (av_ads.current_review(c.lid)).id) then raise insufficient_privilege;end if;
   if _op='release' and not exists(select from public.listing_moderation_blocks where listing_id=c.lid and blocked_at=c.block_date) then raise insufficient_privilege;end if;
   if public.set_founder_listing_block(u,c.lid,_op='block','信任中心 '||c.id::text||' '||left(msg,400)) is distinct from true then raise insufficient_privilege;end if;
  end if;
  update av_trust.cases set stage=_op,rev=rev+1,updated=clock_timestamp() where id=c.id returning * into c;
 end if;
 insert into av_trust.notes(ticket,n,actor,action,note,proof) values(c.id,c.rev,u,_op,msg,proof);
 return jsonb_build_object('id',c.id,'rev',c.rev);
end $$;
revoke all on function public.av_trust_case(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.av_trust_case(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
