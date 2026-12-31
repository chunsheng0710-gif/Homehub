-- Apply only after trust.sql. No grants on data objects. Creator-bound RPC only.
set local lock_timeout='3s';
create table av_trust.plans (
 id uuid primary key default gen_random_uuid(),member uuid not null references auth.users(id) on delete cascade,
 version integer not null default 1 check(version>0),payload jsonb not null check(octet_length(payload::text)<=262144)
);
create index plan_owner on av_trust.plans(member,id);
alter table av_trust.plans enable row level security;
revoke all on av_trust.plans from public,anon,authenticated,service_role;
create function public.av_my_plans(_owner uuid,_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); op text:=_action->>'op'; doc jsonb:=_action->'payload'; n jsonb:=doc->'notifications'; plans jsonb;
begin
 if u is null or _owner is distinct from u or public.current_member_active() is not true or op is null
 or op not in ('read','create','update','delete') or octet_length(_action::text)>270000 then raise insufficient_privilege;end if;
 if op in ('create','update') then
  if jsonb_typeof(doc) is distinct from 'object' or not (doc ?& array['name','purpose','criteria','entries','lists','budgets','compareIds','notifications'])
   or doc-array['name','purpose','criteria','entries','lists','budgets','compareIds','notifications']<>'{}'
   or jsonb_typeof(doc->'name')<>'string' or length(btrim(doc->>'name')) not between 1 and 60
   or jsonb_typeof(doc->'purpose')<>'string' or doc->>'purpose' not in ('self','investment','family','other')
   or jsonb_typeof(n)<>'object' or not(n ?& array['enabled','intervalHours','types','lastCheck','observations','matchedIds','events'])
   or n-array['enabled','intervalHours','types','lastCheck','observations','matchedIds','events']<>'{}'
   or jsonb_typeof(n->'enabled')<>'boolean' or n->>'intervalHours' not in ('1','24','168')
   or jsonb_array_length(doc->'entries')>100 or jsonb_array_length(doc->'compareIds')>4
   or jsonb_array_length(doc->'lists')>20 or jsonb_array_length(doc->'budgets')>4 or jsonb_array_length(doc->'criteria')>100
   or jsonb_array_length(n->'observations')>200 or jsonb_array_length(n->'events')>100
   or jsonb_array_length(n->'matchedIds')>200 or jsonb_array_length(n->'types')>4
   or exists(select from jsonb_array_elements(doc->'entries') x where x->>'listingId' is null or length(x->>'note')>2000)
  then raise invalid_parameter_value;end if;
 end if;
 if op='create' then
  perform pg_advisory_xact_lock(hashtext('private-plans'),hashtext(u::text));
  if (select count(*) from av_trust.plans where member=u)>=20 then raise exception 'plan limit reached';end if;
  insert into av_trust.plans(member,payload) values(u,doc);
 elsif op='update' then
  update av_trust.plans set payload=doc,version=version+1 where member=u and id=(_action->>'id')::uuid and version=(_action->>'version')::int;
  if not found then raise insufficient_privilege;end if;
 elsif op='delete' then
  delete from av_trust.plans where member=u and id=(_action->>'id')::uuid and version=(_action->>'version')::int;
  if not found then raise insufficient_privilege;end if;
 end if;
 -- Only lookup IDs in this member's own history. Never return old prices of nonpublic homes.
 with mine as materialized (select id,version,payload from av_trust.plans where member=u),
 ids as (select o->>'id' lid from mine,jsonb_array_elements(payload#>'{notifications,observations}') o
 union select e->>'listingId' from mine,jsonb_array_elements(payload#>'{notifications,events}') e),
 allowed as materialized (select lid from ids where case when lid ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then public.listing_is_visible(lid::uuid) else false end)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version,'payload',
 jsonb_set(jsonb_set(payload,'{notifications,observations}',coalesce((select jsonb_agg(case when o->>'id' in(select lid from allowed) then o else o||'{"price":null,"updatedAt":null}' end order by pos)
 from jsonb_array_elements(payload#>'{notifications,observations}') with ordinality t(o,pos)),'[]')),
 '{notifications,events}',coalesce((select jsonb_agg(e order by pos) from jsonb_array_elements(payload#>'{notifications,events}') with ordinality t(e,pos)
 where e->>'listingId' in(select lid from allowed) or (e->>'type'='hidden' and e->>'before' is null and e->>'after' is null)),'[]'))) order by id),'[]') into plans from mine;
 return plans;
end $$;
revoke all on function public.av_my_plans(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.av_my_plans(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
