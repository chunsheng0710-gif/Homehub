savepoint permit_checks;
do $$begin
 begin
 update public.agent_applications set brokerage_license_number='電話0912345678',company_tax_id=null,status='pending' where id=current_setting('test.app')::uuid;
 raise exception 'phone accepted';exception when invalid_parameter_value then null;end;
end $$;
rollback to permit_checks;
reset role;
select set_config('test.l','52000000-0000-4000-8000-000000000099',true);
do $$begin
 if has_function_privilege('authenticated','public.av_check_ad(uuid,text,text,text,text,boolean,date,date,text,text)','execute')
 or has_function_privilege('anon','public.av_ad_case(uuid,text,jsonb)','execute')
 or has_table_privilege('authenticated','av_ads.requests','select,insert,update,delete')
 or public.listing_is_visible(current_setting('test.l')::uuid) then raise exception 'legacy';end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"aal":"aal1"}';
do $$begin
 begin perform public.av_ad_case(current_setting('test.l')::uuid,'read','{}');raise exception 'other';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid;
 f jsonb:=jsonb_build_object('agency','更正經紀業','branch','測試分店','permit','合成地字第1234506789號','broker','測試員','cert','合成字第456號','mode','加盟經營',
 'role','broker','mandate','PRIV-M','signature','PRIV-S','signEnd',current_date+3,'brokerEnd',current_date+5,'mandateEnd',current_date+7);
 d jsonb:=jsonb_build_object('snapshot',public.av_ad_case(l,'read','{}')->>'baseHash','consent','authorized-signed-v3','edition',false,'version',null,'fields',f);
 bad jsonb;
begin
 foreach bad in array array[f-'signature',f||'{"permit":"Bad-789"}',f||'{"agency":"其他經紀業"}',f||'{"signEnd":"2000-01-01"}',f||'{"role":"sales"}',f||'{"staff":"假冒"}'] loop
 begin perform public.av_ad_case(l,'submit',d||jsonb_build_object('fields',bad));raise exception 'invalid data';exception when invalid_parameter_value then null;end;
 end loop;
 perform public.av_ad_case(l,'submit',d);
 perform set_config('test.data',d::text,true);
 begin perform public.av_ad_case(l,'submit',d);raise exception 'duplicate';exception when raise_exception then if sqlerrm<>'Stale' then raise;end if;end;
 begin perform public.av_ad_case(l,'inspect','{}');raise exception 'self';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$begin
 begin perform public.av_ad_case(current_setting('test.l')::uuid,'inspect','{}');raise exception 'aal1';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"aal":"aal2"}';
do $$declare l uuid:=current_setting('test.l')::uuid; d jsonb:=jsonb_build_object('version',public.av_ad_case(l,'inspect','{}')->'version'); begin
 if jsonb_array_length(public.av_ad_inbox())<>1 then raise exception 'queue';end if;
 begin perform public.av_ad_case(l,'return',d);raise exception 'no reason';exception when invalid_parameter_value then null;end;
 perform public.av_ad_case(l,'return',d||'{"reason":"補正簽章證明"}');
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; d jsonb:=public.av_ad_case(l,'read','{}');begin
 if d->>'reason' is distinct from '補正簽章證明' then raise exception 'feedback';end if;
 perform public.av_ad_case(l,'submit',current_setting('test.data')::jsonb||jsonb_build_object('version',d->'version'));
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; d jsonb:=jsonb_build_object('version',public.av_ad_case(l,'inspect','{}')->'version','proof','PRIV-R'); begin
 begin perform public.av_ad_case(l,'approve',d);raise exception 'missing checks';exception when insufficient_privilege then null;end;
 d:=d||'{"checks":{"agency":true,"broker":true,"brokerJob":true,"signature":true,"mandate":true,"copy":true}}';
 perform public.av_ad_case(l,'approve',d);
 perform set_config('test.ok',d::text,true);
 begin perform public.av_ad_case(l,'approve',d);raise exception 'duplicate';exception when insufficient_privilege then null;end;
end $$;
set local role anon;
set local request.jwt.claim.sub='';
do $$declare l uuid:=current_setting('test.l')::uuid;c jsonb;begin
 select ad_credit into strict c from public.public_property_listings where id=l;
 if c->>'permit' is distinct from '合成地字第1234506789號' or c::text like '%PRIV%' or c->>'broker' is distinct from '測試員' then raise exception 'projection';end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; r jsonb; d jsonb;begin
 r:=public.av_ad_edit(l,auth.uid(),'read',null,null,null);
 d:=(r->'live')||'{"title":"廣告改版","description":"隔離測試"}';
 r:=public.av_ad_edit(l,auth.uid(),'save',(r->>'token')::uuid,d,null);
 begin perform public.av_ad_edit(l,auth.uid(),'apply',(r->>'token')::uuid,d,'mandate-signed-ad-v2');raise exception 'unapproved edit';exception when insufficient_privilege then null;end;
 r:=public.av_ad_case(l,'read','{}');
 perform public.av_ad_case(l,'submit',current_setting('test.data')::jsonb||jsonb_build_object('version',r->'version','edition',true,'snapshot',r->>'editHash'));
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
select public.av_ad_case(current_setting('test.l')::uuid,'approve',current_setting('test.ok')::jsonb||jsonb_build_object('version',public.av_ad_case(current_setting('test.l')::uuid,'inspect','{}')->'version'));
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; r jsonb;begin
 r:=public.av_ad_edit(l,auth.uid(),'read',null,null,null);
 perform public.av_ad_edit(l,auth.uid(),'apply',(r->>'token')::uuid,r->'draft','mandate-signed-ad-v2');
 if not public.listing_is_visible(l) then raise exception 'approved edit unavailable';end if;
 perform set_config('test.ok',(current_setting('test.ok')::jsonb||jsonb_build_object('version',public.av_ad_case(l,'read','{}')->'version'))::text,true);
end $$;
reset role;
update public.property_listings set price_twd=price_twd+1 where id=current_setting('test.l')::uuid;
do $$begin if public.listing_is_visible(current_setting('test.l')::uuid) then raise exception 'price changed';end if;end $$;
update public.property_listings set price_twd=price_twd-1 where id=current_setting('test.l')::uuid;
set local role authenticated;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
select public.av_ad_case(current_setting('test.l')::uuid,'revoke',current_setting('test.ok')::jsonb||'{"reason":"撤回委託"}');
reset role;
do $$begin if public.listing_is_visible(current_setting('test.l')::uuid) then raise exception 'revoked';end if;end $$;
-- Separate signing broker and submitting salesperson. A broker-only checklist must fail.
savepoint salesperson;
update public.agent_applications set credential_type='營業員',credential_number='營字第123號',updated_at=clock_timestamp() where id=current_setting('test.app')::uuid;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; x jsonb:=public.av_ad_case(l,'read','{}'); d jsonb:=current_setting('test.data')::jsonb;
begin
 d:=d||jsonb_build_object('version',x->'version','fields',(d->'fields')||jsonb_build_object('role','sales','number','營字第123號','staff','合成營業員','staffEnd',current_date+2));
 begin perform public.av_ad_case(l,'submit',d);raise exception 'stale snapshot';exception when raise_exception then if sqlerrm<>'Stale' then raise;end if;end;
 perform public.av_ad_case(l,'submit',d||jsonb_build_object('snapshot',x->'baseHash'));
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$declare l uuid:=current_setting('test.l')::uuid; d jsonb:=current_setting('test.ok')::jsonb||jsonb_build_object('version',public.av_ad_case(l,'inspect','{}')->'version');begin
 begin perform public.av_ad_case(l,'approve',d);raise exception 'unchecked salesperson';exception when insufficient_privilege then null;end;
 perform public.av_ad_case(l,'approve',d||jsonb_build_object('checks',(d->'checks')||'{"staff":true,"staffJob":true}'));
 if public.av_ad_credit(l)->>'staff' is distinct from '合成營業員' or public.av_ad_credit(l)->>'broker' is distinct from '測試員' then raise exception 'roles';end if;
end $$;
reset role;
update av_ads.reviews set expires=current_date-1 where lid=current_setting('test.l')::uuid;
do $$begin if public.listing_is_visible(current_setting('test.l')::uuid) then raise exception 'expiry';end if;end $$;
rollback to salesperson;
