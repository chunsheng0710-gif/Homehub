-- Apply in one transaction after av54. No backfill, no change to publication policies.
create schema av55;
revoke all on schema av55 from public,anon,authenticated,service_role;
create table av55.referral (
 user_id uuid not null, listing_id uuid not null, first_at timestamptz not null default now(),
 primary key(user_id,listing_id),
 foreign key(user_id,listing_id) references public.member_recent_views(user_id,listing_id) on delete cascade
);
create index referral_listing on av55.referral(listing_id,first_at);
create table av55.closure (
 listing_id uuid primary key references public.property_listings(id) on delete cascade,
 agent_id uuid not null, reason text not null check(reason in ('sold','leased')), closed_at timestamptz not null default now()
);
alter table av55.referral enable row level security;
alter table av55.closure enable row level security;
revoke all on all tables in schema av55 from public,anon,authenticated,service_role;

create function av55.shared_view(lid uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or public.is_active_member(actor) is not true then raise insufficient_privilege; end if;
 perform public.record_member_view(actor,lid);
 if not exists(select from public.property_listings where id=lid and agent_id<>actor)
 then raise insufficient_privilege; end if;
 insert into av55.referral(user_id,listing_id) values(actor,lid)
 on conflict(user_id,listing_id) do update set first_at=now()
 where av55.referral.first_at < now()-interval '30 days';
 return true;
end $$;

create function av55.close_listing(lid uuid, version_at timestamptz, mode text) returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or mode is null or mode not in ('sale','rent') then raise insufficient_privilege; end if;
 perform 1 from public.profiles where id=actor for update;
 perform 1 from public.property_listings where id=lid and agent_id=actor and status='published'
 and transaction_type::text=mode and updated_at=version_at for update;
 if not found then raise insufficient_privilege; end if;
 perform av54.stats(lid);
 perform public.set_listing_publication(lid,false);
 insert into av55.closure(listing_id,agent_id,reason)
 values(lid,actor,case mode when 'sale' then 'sold' else 'leased' end);
 return true;
end $$;

create function av55.reset_close() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from av55.closure where listing_id=new.id;
 return null;
end $$;
create trigger av55_reset after update on public.property_listings for each row
 when (new.status<>'unlisted' or old.agent_id is distinct from new.agent_id or old.transaction_type is distinct from new.transaction_type)
 execute function av55.reset_close();

create function av55.report(lid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 perform av54.stats(lid);
 if lid is null then
 return (select jsonb_build_object('drafts',count(*),
 'authorized',count(*) filter(where exists(select from public.listing_rights_receipts r where r.listing_id=l.id and r.agent_id=l.agent_id)),
 'online',count(*) filter(where l.status='published' and public.listing_is_visible(l.id)))
 from public.property_listings l where l.created_at>=now()-interval '30 days');
 end if;
 return (select jsonb_build_object('id',lid,'shared',count(*),
 'inquiries',count(*) filter(where exists(select from public.listing_inquiries i where i.listing_id=lid and i.agent_id=actor
 and i.consumer_id=r.user_id and i.created_at>=r.first_at and i.status<>'withdrawn')),
 'reason',(select reason from av55.closure where listing_id=lid and agent_id=actor))
 from av55.referral r where r.listing_id=lid and r.user_id<>actor and r.first_at>=now()-interval '30 days');
end $$;

create function public.av55_shared_view(lid uuid) returns boolean language sql security invoker set search_path='' as $$select av55.shared_view(lid)$$;
create function public.av55_close(lid uuid,version_at timestamptz,mode text) returns boolean language sql security invoker set search_path='' as $$select av55.close_listing(lid,version_at,mode)$$;
create function public.av55_report(lid uuid) returns jsonb language sql stable security invoker set search_path='' as $$select av55.report(lid)$$;
revoke all on all functions in schema av55 from public,anon,authenticated,service_role;
revoke all on function public.av55_shared_view(uuid),public.av55_close(uuid,timestamptz,text),public.av55_report(uuid) from public,anon,authenticated,service_role;
grant usage on schema av55 to authenticated;
grant execute on function av55.shared_view(uuid),av55.close_listing(uuid,timestamptz,text),av55.report(uuid),public.av55_shared_view(uuid),public.av55_close(uuid,timestamptz,text),public.av55_report(uuid) to authenticated;
