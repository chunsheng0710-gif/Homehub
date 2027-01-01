reset role;
-- Undo the preceding fixture's simulated expiry. Distinct transactions normally have distinct now().
update av_ads.reviews set mandate_end=current_date+5,revision=now()-interval '1 day';
update public.agent_applications set updated_at=now()-interval '1 day' where user_id='82000000-0000-4000-8000-000000000001';
do $$begin
 if has_function_privilege('anon','public.av_reopen_agent(uuid,timestamptz,text)','execute')
 or has_table_privilege('authenticated','av_ads.corrections','select,insert,update,delete')
 or public.av_ad_credit('52000000-0000-4000-8000-000000000099') is null then raise exception 'initial conditions';end if;
 perform set_config('test.app',(select id::text from public.agent_applications where user_id='82000000-0000-4000-8000-000000000001'),true);
end $$;
set local role authenticated;
set local request.jwt.claims='{"aal":"aal2"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$begin
 begin perform public.av_reopen_agent(current_setting('test.app')::uuid,now()-interval '1 day','退回');raise exception 'nonfounder';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"aal":"aal1"}';
do $$begin
 begin perform public.av_reopen_agent(current_setting('test.app')::uuid,now()-interval '1 day','退回');raise exception 'MFA';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"aal":"aal2"}';
do $$declare a uuid:=current_setting('test.app')::uuid;v timestamptz:=now()-interval '1 day';begin
 begin perform public.av_reopen_agent(a,now(),'退回');raise exception 'stale';exception when insufficient_privilege then null;end;
 begin perform public.av_reopen_agent(a,v,'　 ');raise exception 'blank';exception when invalid_parameter_value then null;end;
 perform public.av_reopen_agent(a,v,'請更正公司全名與證照');
 begin perform public.av_reopen_agent(a,v,'退回');raise exception 'duplicate';exception when insufficient_privilege then null;end;
end $$;
set local role anon;
set local request.jwt.claim.sub='';
do $$begin
 if exists(select from public.public_property_listings where id='52000000-0000-4000-8000-000000000099') or public.av_ad_credit('52000000-0000-4000-8000-000000000099') is not null then raise exception 'public while returned';end if;
end $$;
set local role authenticated;
set local request.jwt.claims='{"aal":"aal1"}';
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:='52000000-0000-4000-8000-000000000099';begin
 if not exists(select from public.agent_application_reviews where application_id=current_setting('test.app')::uuid and note='請更正公司全名與證照') then raise exception 'missing reason';end if;
 begin perform public.av_ad_publish(l,auth.uid(),now(),'mandate-signed-ad-v2');raise exception 'published';exception when insufficient_privilege then null;end;
 begin perform public.av_ad_edit(l,auth.uid(),'apply',null,null,'mandate-signed-ad-v2');raise exception 'applied';exception when insufficient_privilege then null;end;
 perform public.resubmit_agent_application_v2('更正經紀業','分店','','不動產經紀人','合成字第456號','fixture@example.test','0900000000','01234567');
 if public.listing_is_visible(l) then raise exception 'visible pending';end if;
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"aal":"aal2"}';
do $$declare a uuid:=current_setting('test.app')::uuid;v timestamptz;l uuid:='52000000-0000-4000-8000-000000000099';begin
 select updated_at into strict v from public.agent_applications where id=a and status='pending';
 perform public.review_agent_checked(a,v,'approved','',true,true,true,true,'合成地字第1234506789號',current_date+30,'isolated fixture');
 if public.listing_is_visible(l) then raise exception 'old credit restored';end if;
 begin perform public.av_check_ad(l,'合成經紀業','測試員','不動產經紀人','合成字第456號',true,current_date+10,current_date+5,'CI-02','verified-public-v1');
 raise exception 'mismatch accepted';exception when raise_exception then if sqlerrm<>'Invalid credentials' then raise;end if;end;
 perform public.av_check_ad(l,'更正經紀業','測試員','不動產經紀人','合成字第456號',true,current_date+10,current_date+5,'CI-02','verified-public-v1');
 if (public.av_ad_credit(l)->>'agency') is distinct from '更正經紀業' then raise exception 'not restored';end if;
end $$;
reset role;
do $$begin
 if (select count(*) from av_ads.corrections c join public.agent_application_reviews r on r.id=c.review_id where c.agency='合成經紀業' and r.from_status='approved' and r.to_status='needs_revision')<>1
 or (select count(*) from public.founding_agent_benefits where user_id='82000000-0000-4000-8000-000000000001' and founding_slot=1)<>1 then raise exception 'history';end if;
end $$;
