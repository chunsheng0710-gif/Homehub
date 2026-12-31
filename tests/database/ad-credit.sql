reset role;
update public.agent_applications set brokerage_name='合成經紀業',credential_type='營業員',credential_number='測試字第123號' where user_id='82000000-0000-4000-8000-000000000001';
insert into public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
values('52000000-0000-4000-8000-000000000099','82000000-0000-4000-8000-000000000001','廣告測試','sale','apartment','台中市','西區','中正路',1000000,25);
insert into public.property_listing_addresses(listing_id,exact_address) values('52000000-0000-4000-8000-000000000099','中正路123號');
do $$begin
if has_table_privilege('authenticated','av_ads.reviews','select,insert,update,delete')
or has_schema_privilege('anon','av_ads','usage')
or has_function_privilege('authenticated','public.publish_authorized_listing(uuid,uuid,timestamptz,text)','execute')
or has_function_privilege('authenticated','public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text)','execute')
or has_function_privilege('anon','public.av_ad_publish(uuid,uuid,timestamptz,text)','execute')
then raise exception 'Grant leak';end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"aal":"aal1"}';
do $$declare l uuid:='52000000-0000-4000-8000-000000000099';begin
 begin perform public.av_ad_publish(l,auth.uid(),now(),'mandate-signed-ad-v2');raise exception 'missing approval';exception when insufficient_privilege then if sqlerrm<>'Ad verification required' then raise;end if;end;
 begin perform public.av_ad_edit(l,auth.uid(),'apply',null,null,'mandate-signed-ad-v2');raise exception 'unchecked edit';exception when insufficient_privilege then if sqlerrm<>'Ad verification required' then raise;end if;end;
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$begin
 begin perform public.av_check_ad('52000000-0000-4000-8000-000000000099','合成經紀業','測試員','不動產經紀營業員','測試字第123號',true,current_date+10,current_date+5,'CI-01','verified-public-v1');
 raise exception 'No MFA';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"aal":"aal2"}';
do $$begin
 begin perform public.av_check_ad('52000000-0000-4000-8000-000000000099','合成經紀業','測試員','不動產經紀人','測試字第123號',true,current_date+10,current_date+5,'CI-01','verified-public-v1');
 raise exception 'Misclassified';exception when raise_exception then if sqlerrm<>'Invalid credentials' then raise;end if;end;
end $$;
select public.av_check_ad('52000000-0000-4000-8000-000000000099','合成經紀業','測試員','不動產經紀營業員','測試字第123號',true,current_date+10,current_date+5,'CI-01','verified-public-v1');
set local request.jwt.claims='{"aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$begin
 begin perform public.av_ad_publish('52000000-0000-4000-8000-000000000099',auth.uid(),now(),'mandate-signed-ad-v2');
 raise exception 'Wrong owner';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:='52000000-0000-4000-8000-000000000099'; v timestamptz;begin
 select updated_at into v from public.property_listings where id=l;
 if public.av_ad_credit(l) is not null then raise exception 'Draft exposure';end if;
 begin perform public.av_ad_publish(l,auth.uid(),v,'listing-rights-v1');raise exception 'Legacy';exception when insufficient_privilege then null;end;
 perform public.av_ad_publish(l,auth.uid(),v,'mandate-signed-ad-v2');
end $$;
set local role anon;
set local request.jwt.claim.sub='';
do $$declare c jsonb;begin
 select ad_credit into c from public.public_property_listings where id='52000000-0000-4000-8000-000000000099';
 if c is distinct from '{"agency":"合成經紀業","kind":"不動產經紀營業員","staff":"測試員","number":"測試字第123號","franchise":true}'::jsonb then raise exception 'Projection';end if;
end $$;
reset role;
do $$begin if (select count(*) from av_ads.events)<>1 then raise exception 'Audit mismatch';end if;end $$;
update av_ads.reviews set mandate_end=current_date-1;
do $$begin if public.av_ad_credit('52000000-0000-4000-8000-000000000099') is not null then raise exception 'Expiry';end if;end $$;
