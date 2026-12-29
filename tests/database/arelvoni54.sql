-- Included in the disposable viewing-rights-applied.sql transaction after synthetic actor seeds.
update public.agent_applications set brokerage_name='CI Test' where user_id='82000000-0000-4000-8000-000000000001';
insert into agent_pro_private.verified_qualifications values('82000000-0000-4000-8000-000000000001',now()+interval '1 day');
insert into public.agent_pro_cards(owner_id,card_id,public_name,opted_in) values('82000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','CI Agent',true);
insert into public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping) values('51000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','CI Test','sale','apartment','台中市','西區','Example road',1000000,20);
set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$
declare cid uuid:='71000000-0000-4000-8000-000000000001';
begin
 if jsonb_array_length(public.av54_stats('51000000-0000-4000-8000-000000000001')->'views') is distinct from 30 then raise exception 'shape'; end if;
 perform public.av54_change_contact(cid,'@example');
 if public.av54_contact(cid) is distinct from '@example' then raise exception 'owner'; end if;
 begin perform public.av54_change_contact(cid,'https://example.test');raise exception 'unexpected url';exception when check_violation then null;end;
 if has_table_privilege('authenticated','av54.ask','SELECT') or has_table_privilege('anon','av54.contact','SELECT') or has_function_privilege('anon','public.av54_stats(uuid)','execute') then raise exception 'privilege';end if;
end $$;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000002","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$begin
 begin perform public.av54_stats('51000000-0000-4000-8000-000000000001');raise exception 'cross listing';exception when insufficient_privilege then null;end;
 begin perform public.av54_change_contact('71000000-0000-4000-8000-000000000001',null);raise exception 'cross contact';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"sub":"80000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$begin begin perform public.av54_stats(null);raise exception 'missing MFA';exception when insufficient_privilege then null;end;end $$;
set local request.jwt.claims='{"sub":"80000000-0000-4000-8000-000000000001","aal":"aal2"}';
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$begin if public.av54_stats(null)->'members' is null then raise exception 'founder';end if;end $$;
reset role;
update public.agent_pro_cards set opted_in=false where card_id='71000000-0000-4000-8000-000000000001';
set local role anon;
do $$begin if public.av54_contact('71000000-0000-4000-8000-000000000001') is not null or public.av54_drops()<>'[]'::jsonb then raise exception 'revocation';end if;end $$;
reset role;
insert into public.property_listing_addresses(listing_id,exact_address) values('51000000-0000-4000-8000-000000000001','CI private address');
set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$
declare lid uuid:='51000000-0000-4000-8000-000000000001';
begin
 perform public.publish_authorized_listing(lid,auth.uid(),(select updated_at from public.property_listings where id=lid),'listing-rights-v1');
 if public.av54_drops()<>'[]'::jsonb then raise exception 'invented price history'; end if;
 perform public.set_listing_publication(lid,false);
end $$;
reset role;
update public.property_listings set price_twd=900000 where id='51000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare lid uuid:='51000000-0000-4000-8000-000000000001';
begin
 if public.av54_drops()<>'[]'::jsonb then raise exception 'private draft leak'; end if;
 perform public.publish_authorized_listing(lid,auth.uid(),(select updated_at from public.property_listings where id=lid),'listing-rights-v1');
 if (public.av54_drops()->0->>'prior_price')::bigint is distinct from 1000000 then raise exception 'drop missing';end if;
 perform public.set_listing_publication(lid,false);
 if public.av54_drops()<>'[]'::jsonb then raise exception 'stale listing'; end if;
end $$;
reset role;
