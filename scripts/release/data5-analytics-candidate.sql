-- Isolated proposal for Lovable/main schema review. Do not execute on production.
-- Run in a transaction, after existing founder MFA guard. No listing or member writes.
set local lock_timeout='3s';
create schema av_data5;
revoke all on schema av_data5 from public,anon,authenticated,service_role;
create table av_data5.config (
  singleton boolean primary key default true check(singleton),
  enabled_since timestamptz not null default clock_timestamp(),
  last_cleanup date,
  daily_count integer not null default 0 check(daily_count between 0 and 10000)
);
insert into av_data5.config(singleton) values(true);
create table av_data5.events (
 day date not null, id uuid not null, visitor text not null check(visitor ~ '^[0-9a-f]{64}$'),
 event text not null check(event in ('page-home','page-buy','page-rent','search','property-view')),
 city text, source text not null check(source in ('direct','search','social','other')),
 primary key(day,id)
);
create index data5_visitor_day on av_data5.events(day,visitor);
alter table av_data5.config enable row level security;
alter table av_data5.events enable row level security;
revoke all on all tables in schema av_data5 from public,anon,authenticated,service_role;

create function public.av_data5_ingest(_day date,_hash text,_id uuid,_event text,_city text,_source text)
returns boolean language plpgsql security definer set search_path='' as $$
declare today date:=(clock_timestamp() at time zone 'Asia/Taipei')::date;
begin
 if _day is distinct from today or _hash is null or _hash !~ '^[0-9a-f]{64}$' or _id is null
 or _event is null or _event not in ('page-home','page-buy','page-rent','search','property-view')
 or _source is null or _source not in ('direct','search','social','other')
 or (_city is not null and _city not in ('台北市','新北市','基隆市','桃園市','新竹市','新竹縣','苗栗縣','台中市','彰化縣','南投縣','雲林縣','嘉義市','嘉義縣','台南市','高雄市','屏東縣','宜蘭縣','花蓮縣','台東縣','澎湖縣','金門縣','連江縣'))
 then raise invalid_parameter_value;end if;
 -- Serialize the bounded, low-rate write path and enforce retention and daily caps.
 perform 1 from av_data5.config where singleton for update;
 if not found then return false;end if;
 if exists(select from av_data5.config where last_cleanup is distinct from today) then
   delete from av_data5.events where day < today-34;
   update av_data5.config set last_cleanup=today,daily_count=0 where singleton;
 end if;
 if exists(select from av_data5.events where day=today and id=_id and visitor=_hash) then return true;end if;
 if (select count(*) from av_data5.events where day=today and visitor=_hash)>=120
 or (select daily_count from av_data5.config where singleton)>=10000 then return false;end if;
 insert into av_data5.events(day,id,visitor,event,city,source) values(today,_id,_hash,_event,_city,_source) on conflict do nothing;
 if not found then return false;end if;
 update av_data5.config set daily_count=daily_count+1 where singleton;
 return true;
end $$;
revoke all on function public.av_data5_ingest(date,text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.av_data5_ingest(date,text,uuid,text,text,text) to service_role;

create function public.av_data5_report(_expected uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is distinct from _expected or public.current_platform_founder() is not true then raise insufficient_privilege;end if;
 return jsonb_build_object('enabledSince',(select enabled_since from av_data5.config where singleton),
 'days',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'sessions',d.sessions,
 'views',d.views,'searches',d.searches,
 'sources',coalesce((select jsonb_agg(jsonb_build_object('source',s.source,'count',s.n) order by s.n desc,s.source)
 from (select source,count(*) n from av_data5.events where day=d.day group by source having count(distinct visitor)>=5) s),'[]'::jsonb),
 'regions',coalesce((select jsonb_agg(jsonb_build_object('city',r.city,'count',r.n) order by r.n desc,r.city)
 from (select city,count(*) n from av_data5.events where day=d.day and city is not null group by city having count(distinct visitor)>=5) r),'[]'::jsonb)) order by d.day desc)
 from (select day,count(distinct visitor) sessions,count(*) filter(where event<>'search') views,count(*) filter(where event='search') searches
 from av_data5.events where day >= (statement_timestamp() at time zone 'Asia/Taipei')::date-34 group by day) d),'[]'::jsonb));
end $$;
revoke all on function public.av_data5_report(uuid) from public,anon,authenticated,service_role;
grant execute on function public.av_data5_report(uuid) to authenticated;

create function public.av_data5_purge() returns void language sql security definer set search_path='' as $$
 delete from av_data5.events where day < (statement_timestamp() at time zone 'Asia/Taipei')::date-34
$$;
revoke all on function public.av_data5_purge() from public,anon,authenticated,service_role;
grant execute on function public.av_data5_purge() to service_role;
notify pgrst,'reload schema';
