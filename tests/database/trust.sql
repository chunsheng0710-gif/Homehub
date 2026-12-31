reset role;
savepoint trust_test;
-- Rewind only the simulated final revocation in this rollback-only fixture.
delete from av_ads.reviews where credit is null and lid=current_setting('test.l')::uuid;
do $$begin
 if not public.listing_is_visible(current_setting('test.l')::uuid) or has_function_privilege('anon','public.av_trust_case(uuid,text,jsonb)','execute')
 or has_table_privilege('authenticated','av_trust.notes','select,update,insert,delete') then raise exception 'trust grants or fixture';end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"aal":"aal1"}';
do $$declare d jsonb:=jsonb_build_object('lid',current_setting('test.l'),'category','copyright','note','測試授權疑義','proof','合成文件'); x jsonb;begin
 x:=public.av_trust_case(auth.uid(),'create',d);
 perform set_config('test.ticket',x::text,true);
 begin perform public.av_trust_case(auth.uid(),'create',d);raise exception 'duplicate';exception when raise_exception then if sqlerrm<>'Limit' then raise;end if;end;
 if not public.listing_is_visible(current_setting('test.l')::uuid) then raise exception 'auto block';end if;
 begin perform public.av_trust_case(auth.uid(),'block',x||'{"note":"模擬拒絕處分","confirm":true}');raise exception 'non founder';exception when insufficient_privilege then null;end;
 if public.av_trust_case(auth.uid(),'prefs','{"enabled":false}')->>'enabled'<>'false' then raise exception 'preferences';end if;
 perform public.av_trust_case(auth.uid(),'export','{}');
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$begin
 if public.av_trust_case(auth.uid(),'mine','{}')<>'[]' then raise exception 'leak';end if;
 begin perform public.av_trust_case(auth.uid(),'withdraw',current_setting('test.ticket')::jsonb||'{"note":"跨帳號撤回測試"}');raise exception 'wrong owner';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
do $$begin
 begin perform public.av_trust_case(auth.uid(),'inbox','{}');raise exception 'without MFA';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"aal":"aal2"}';
select public.av_trust_case(auth.uid(),'ask',current_setting('test.ticket')::jsonb||'{"note":"請補充授權範圍"}');
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$begin
 begin perform public.av_trust_case(auth.uid(),'reply',current_setting('test.ticket')::jsonb||'{"note":"過期版本測試"}');raise exception 'stale';exception when insufficient_privilege then null;end;
 perform public.av_trust_case(auth.uid(),'reply',current_setting('test.ticket')::jsonb||'{"rev":2,"note":"已補充授權範圍"}');
end $$;
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
select public.av_trust_case(auth.uid(),'block',current_setting('test.ticket')::jsonb||'{"rev":3,"note":"人工確認測試封鎖","confirm":true}');
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
select set_config('test.appeal',public.av_trust_case(auth.uid(),'create',jsonb_build_object('lid',current_setting('test.l'),'category','appeal','note','測試權利人申訴'))::text,true);
set local request.jwt.claim.sub='80000000-0000-4000-8000-000000000001';
select public.av_trust_case(auth.uid(),'release',current_setting('test.appeal')::jsonb||'{"note":"人工確認解除測試","confirm":true}');
reset role;
do $$begin
 if public.listing_is_visible(current_setting('test.l')::uuid) or (select count(*) from av_trust.notes)<>6 then raise exception 'automatic relist or audit';end if;
end $$;
rollback to trust_test;
