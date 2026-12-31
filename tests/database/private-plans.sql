savepoint isolated_plans;
do $$begin
 if has_function_privilege('anon','public.av_my_plans(uuid,jsonb)','execute') or has_table_privilege('authenticated','av_trust.plans','select,insert,update,delete') then raise exception 'grant leak';end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$declare doc jsonb:='{"name":"測試","purpose":"self","criteria":[],"entries":[],"lists":[],"budgets":[],"compareIds":[],"notifications":{"enabled":true,"intervalHours":24,"types":[],"lastCheck":null,"observations":[{"id":"52000000-0000-4000-8000-000000000099","price":7891234}],"matchedIds":[],"events":[]}}';
 r jsonb;d jsonb;
begin
 begin perform public.av_my_plans(auth.uid(),'{"op":"create","payload":{}}');raise exception 'bad shape';exception when invalid_parameter_value then null;end;
 d:=jsonb_build_object('op','create','payload',doc);
 r:=public.av_my_plans(auth.uid(),d);
 if jsonb_array_length(r)<>1 or r::text like '%7891234%' then raise exception 'price leak';end if;
 perform set_config('test.pid',r->0->>'id',true);
 d:=jsonb_build_object('op','update','payload',doc,'id',r->0->>'id','version',1);
 perform public.av_my_plans(auth.uid(),d);
 begin perform public.av_my_plans(auth.uid(),d);raise exception 'stale';exception when insufficient_privilege then null;end;
end $$;
do $$declare u uuid;begin
 foreach u in array array['82000000-0000-4000-8000-000000000001'::uuid,'80000000-0000-4000-8000-000000000001'::uuid] loop
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.av_my_plans(u,'{"op":"read"}')<>'[]' then raise exception 'private';end if;
 begin perform public.av_my_plans(u,jsonb_build_object('op','delete','id',current_setting('test.pid'),'version',2));raise exception 'not owner';exception when insufficient_privilege then null;end;
 end loop;
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$begin if public.av_my_plans(auth.uid(),jsonb_build_object('op','delete','id',current_setting('test.pid'),'version',2))<>'[]' then raise exception 'deletion';end if;end $$;
rollback to isolated_plans;
