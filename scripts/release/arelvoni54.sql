-- Atomic, additive. Deploy only after running tests/database/arelvoni54.sql in a disposable stack.
create schema av54;
revoke all on schema av54 from public, anon, authenticated, service_role;
grant usage on schema av54 to authenticated,anon;
create table av54.ask (
 listing_id uuid primary key references public.property_listings(id) on delete cascade,
 mode text not null, current_price bigint not null, prior_price bigint, changed timestamptz not null
);
create table av54.contact (
 card_id uuid primary key, line_id text not null check(line_id ~ '^@[A-Za-z0-9._-]{3,32}$'),
 consent_at timestamptz not null default now()
);
alter table av54.ask enable row level security;
alter table av54.contact enable row level security;
revoke all on all tables in schema av54 from public,anon,authenticated,service_role;
create function av54.snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into av54.ask as a(listing_id,mode,current_price,changed)
 select l.id,l.transaction_type::text,l.price_twd,new.declared_at from public.property_listings l
 where l.id=new.listing_id and l.agent_id=new.agent_id and l.status='published' and public.listing_is_visible(l.id)
 on conflict(listing_id) do update set
 prior_price=case when a.mode=excluded.mode then a.current_price end,
 current_price=excluded.current_price, changed=excluded.changed, mode=excluded.mode
 where a.mode<>excluded.mode or a.current_price<>excluded.current_price;
 return new;
end $$;
create trigger authorized_ask after insert on public.listing_rights_receipts for each row execute function av54.snapshot();
create function av54.drops() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(q),'[]'::jsonb) from (
 select l.id,l.title,l.transaction_type,l.price_twd,a.prior_price,a.changed,l.city,l.district
 from av54.ask a join public.public_property_listings l on l.id=a.listing_id
 where a.mode=l.transaction_type::text and a.current_price=l.price_twd and a.prior_price>a.current_price
 and a.changed>=now()-interval '30 days' and public.listing_is_visible(a.listing_id)
 order by a.changed desc limit 100) q
$$;
create function public.av54_drops() returns jsonb language sql stable security invoker set search_path='' as $$select av54.drops()$$;
create function av54.withdraw() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or new.opted_in is not true or old.card_id<>new.card_id then delete from av54.contact where card_id=old.card_id; end if;
 return null;
end $$;
create trigger withdraw_contact after update or delete on public.agent_pro_cards for each row execute function av54.withdraw();
create function av54.contact_for(cid uuid) returns text language sql stable security definer set search_path='' as $$
 select line_id from av54.contact where card_id=cid and agent_pro_private.read_card(cid) is not null
$$;
create function public.av54_contact(cid uuid) returns text language sql stable security invoker set search_path='' as $$ select av54.contact_for(cid) $$;
create function av54.change_contact(cid uuid, handle text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.agent_pro_cards where card_id=cid and owner_id=auth.uid() for update;
 if not found then raise insufficient_privilege; end if;
 if handle is null then delete from av54.contact where card_id=cid;return true;end if;
 if agent_pro_private.read_card(cid) is null then raise insufficient_privilege; end if;
 insert into av54.contact(card_id,line_id) values(cid,handle) on conflict(card_id) do update set line_id=excluded.line_id,consent_at=now();
 return true;
end $$;
create function public.av54_change_contact(cid uuid,handle text) returns boolean language sql security invoker set search_path='' as $$select av54.change_contact(cid,handle)$$;
create function av54.stats(lid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Taipei')::date;
begin
 if actor is null or public.is_active_member(actor) is not true then raise insufficient_privilege;end if;
 if lid is null then
 if public.current_platform_founder() is not true then raise insufficient_privilege; end if;
 return jsonb_build_object('day',today,'members',(select count(*) from public.profiles where created_at>=today::timestamp at time zone 'Asia/Taipei'),
 'agents',(select count(*) from public.agent_applications where status='approved' and created_at>=today::timestamp at time zone 'Asia/Taipei'),
 'newListings',(select count(*) from public.property_listings where created_at>=today::timestamp at time zone 'Asia/Taipei'),
 'offline',(select count(*) from public.property_listings where status='unlisted'));
 end if;
 if not exists(select 1 from public.property_listings l join public.agent_applications a on a.user_id=l.agent_id
 where l.id=lid and l.agent_id=actor and a.status='approved' and public.has_role(actor,'agent')) then raise insufficient_privilege;end if;
 return jsonb_build_object('day',today,'id',lid,
 'views',(select jsonb_agg(coalesce(v.n,0) order by d) from generate_series(0,29) d left join (
 select (viewed_at at time zone 'Asia/Taipei')::date dy,count(distinct user_id) n from public.member_recent_views
 where listing_id=lid and user_id<>actor and viewed_at>=(today-29)::timestamp at time zone 'Asia/Taipei' group by 1) v on v.dy=today-29+d),
 'saved',(select count(distinct user_id) from public.member_favorites where listing_id=lid and user_id<>actor),
 'contacts',(select count(distinct consumer_id) from public.listing_inquiries where listing_id=lid and agent_id=actor),
 'bookings',(select count(distinct v.consumer_id) from public.viewing_appointments v join public.listing_inquiries i on i.id=v.inquiry_id where i.listing_id=lid and v.agent_id=actor and v.status='confirmed'));
end $$;
create function public.av54_stats(lid uuid) returns jsonb language sql stable security invoker set search_path='' as $$select av54.stats(lid)$$;
revoke all on all functions in schema av54 from public,anon,authenticated,service_role;
revoke all on function public.av54_stats(uuid),public.av54_contact(uuid),public.av54_change_contact(uuid,text),public.av54_drops() from public,anon,authenticated,service_role;
grant execute on function av54.stats(uuid),av54.change_contact(uuid,text),public.av54_stats(uuid),public.av54_change_contact(uuid,text) to authenticated;
grant execute on function av54.drops(),av54.contact_for(uuid),public.av54_drops(),public.av54_contact(uuid) to anon,authenticated;
