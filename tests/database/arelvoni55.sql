set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
if has_function_privilege('anon','public.av55_report(uuid)','execute') or has_table_privilege('authenticated','av55.referral','select') or has_table_privilege('authenticated','av55.closure','insert') then raise exception 'privileges'; end if;
perform public.publish_authorized_listing(lid,auth.uid(),(select updated_at from public.property_listings where id=lid),'listing-rights-v1');
begin perform public.av55_shared_view(lid); raise exception 'self view'; exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000002","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
begin perform public.av55_report(lid);raise exception 'other owner';exception when insufficient_privilege then null;end;
begin perform public.av55_close(lid,now(),'sale');raise exception 'other closure';exception when insufficient_privilege then null;end;
perform public.av55_shared_view(lid);
perform public.av55_shared_view(lid);
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
if public.av55_report(lid)->>'shared' is distinct from '1' then raise exception 'dedup'; end if;
select updated_at into v from public.property_listings where id=lid;
begin perform public.av55_close(lid,v,'rent');raise exception 'wrong type';exception when insufficient_privilege then null;end;
begin perform public.av55_close(lid,v-interval '1 day','sale');raise exception 'stale';exception when insufficient_privilege then null;end;
perform public.av55_close(lid,v,'sale');
if public.av55_report(lid)->>'reason' is distinct from 'sold' or public.listing_is_visible(lid) then raise exception 'closure';end if;
perform public.publish_authorized_listing(lid,auth.uid(),(select updated_at from public.property_listings where id=lid),'listing-rights-v1');
if public.av55_report(lid)->>'reason' is not null then raise exception 'stale label';end if;
perform public.set_listing_publication(lid,false);
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"82000000-0000-4000-8000-000000000002","aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
begin perform public.av55_shared_view(lid);raise exception 'hidden';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"80000000-0000-4000-8000-000000000001","aal":"aal1"}';
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
begin perform public.av55_report(null);raise exception 'MFA';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"80000000-0000-4000-8000-000000000001","aal":"aal2"}';
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='51000000-0000-4000-8000-000000000001'; v timestamptz; begin
if (public.av55_report(null)->>'authorized')::int is not distinct from 0 or public.av55_report(null)->>'drafts' is null then raise exception 'funnel';end if;
end $$;
reset role;
delete from public.member_recent_views where listing_id='51000000-0000-4000-8000-000000000001';
do $$begin if exists(select from av55.referral) then raise exception 'clear history';end if;end $$;
