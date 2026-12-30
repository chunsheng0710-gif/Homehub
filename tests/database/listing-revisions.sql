-- Runs inside the disposable database-security transaction, with 5.4/5.5 installed.
insert into public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
values('52000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','原本標題','sale','apartment','台中市','西區','中正路',1000001,20);
insert into public.property_listing_addresses(listing_id,exact_address) values('52000000-0000-4000-8000-000000000001','中正路123號');
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='52000000-0000-4000-8000-000000000001'; begin
perform public.publish_authorized_listing(lid,auth.uid(),(select updated_at from public.property_listings where id=lid),'listing-rights-v1');
if has_function_privilege('anon','public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text)','execute')
 or has_function_privilege('authenticated','public.av_edit_photo(uuid,uuid,text,uuid)','execute')
 or has_schema_privilege('authenticated','av_edit','usage') then raise exception 'grants';end if;
end $$;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000002';
do $$begin
 begin perform public.av_edit_listing('52000000-0000-4000-8000-000000000001',auth.uid(),'read',null,null,null);
 raise exception 'cross-agent';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$declare lid uuid:='52000000-0000-4000-8000-000000000001'; actor uuid:='82000000-0000-4000-8000-000000000001'; p jsonb;begin
for i in 1..2 loop
 p:=public.av_edit_photo(actor,lid,'image/jpeg',null);
 begin perform public.av_edit_photo(actor,lid,'image/jpeg',(p->>'id')::uuid);raise exception 'missing objects accepted';
 exception when raise_exception then if sqlerrm<>'Missing pair' then raise;end if;end;
 insert into storage.objects(bucket_id,name) values('listing-photos',p->>'object_path'),('listing-photos',p->>'thumbnail_path');
 perform public.av_edit_photo(actor,lid,'image/jpeg',(p->>'id')::uuid);
end loop;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='82000000-0000-4000-8000-000000000001';
do $$declare lid uuid:='52000000-0000-4000-8000-000000000001'; a uuid:=auth.uid(); s jsonb; d jsonb; t uuid; stamp timestamptz;begin
 select published_at into stamp from public.property_listings where id=lid;
 s:=public.av_edit_listing(lid,a,'read',null,null,null);
 t:=(s->>'token')::uuid;
 d:=(s->'live')||jsonb_build_object('title','調整後','price',1020304,'photos',jsonb_build_array(s#>>'{pool,0,id}',s#>>'{pool,1,id}'));
 begin perform public.av_edit_listing(lid,a,'save',t,d||jsonb_build_object('photos',array[gen_random_uuid()]),null);
 raise exception 'foreign photos'; exception when insufficient_privilege then null;end;
 s:=public.av_edit_listing(lid,a,'save',t,d,null);
 begin perform public.av_edit_listing(lid,a,'save',t,d,null);raise exception 'stale';exception when serialization_failure then null;end;
 t:=(s->>'token')::uuid;
 begin perform public.av_edit_listing(lid,a,'apply',t,d,null);raise exception 'undeclared';exception when insufficient_privilege then null;end;
 if not exists(select from public.public_property_listings where id=lid and price_twd=1000001) or exists(select from public.listing_photos where listing_id=lid) then raise exception 'early exposure';end if;
 s:=public.av_edit_listing(lid,a,'apply',t,d,'listing-rights-v1');
 if not exists(select from public.public_property_listings where id=lid and price_twd=1020304 and published_at=stamp) or (select count(*) from public.listing_photos where listing_id=lid and ready)<>2 then raise exception 'apply';end if;
 d:=d||jsonb_build_object('photos',jsonb_build_array(d#>>'{photos,1}'));
 s:=public.av_edit_listing(lid,a,'save',(s->>'token')::uuid,d,null);
 s:=public.av_edit_listing(lid,a,'apply',(s->>'token')::uuid,d,'listing-rights-v1');
 s:=public.av_edit_listing(lid,a,'restore',(s->>'token')::uuid,null,null);
 if jsonb_array_length(s#>'{live,photos}')<>1 then raise exception 'restore exposed';end if;
 s:=public.av_edit_listing(lid,a,'apply',(s->>'token')::uuid,s->'draft','listing-rights-v1');
 if jsonb_array_length(s->'history')<>3 or jsonb_array_length(s#>'{live,photos}')<>2 then raise exception 'restore'; end if;
 d:=d||jsonb_build_object('title','https://example.test');
 s:=public.av_edit_listing(lid,a,'save',(s->>'token')::uuid,d,null);
 begin perform public.av_edit_listing(lid,a,'apply',(s->>'token')::uuid,d,'listing-rights-v1');raise exception 'unsafe source';exception when invalid_parameter_value then null;end;
 if not exists(select from public.public_property_listings where id=lid and title='調整後') then raise exception 'failed update lost original';end if;
end $$;
reset role;
do $$declare lid uuid:='52000000-0000-4000-8000-000000000001'; a uuid:=auth.uid(); s jsonb; pid uuid; p jsonb; t uuid;
begin
 s:=public.av_edit_listing(lid,a,'reset',(select token from av_edit.state where av_edit.state.lid='52000000-0000-4000-8000-000000000001'),null,null);
 t:=(s->>'token')::uuid;
 begin perform public.av_retire_spare(a,lid,t,(s#>>'{live,photos,0}')::uuid);
 raise exception 'retired live object'; exception when insufficient_privilege then null; end;
 p:=public.av_edit_photo(a,lid,'image/webp',null);pid:=(p->>'id')::uuid;
 begin perform public.av_retire_spare(a,lid,t,pid);raise exception 'in-flight delete';exception when no_data_found then null;end;
 insert into storage.objects(bucket_id,name) values('listing-photos',p->>'object_path'),('listing-photos',p->>'thumbnail_path');
 perform public.av_edit_photo(a,lid,'image/webp',pid);
 perform public.av_retire_spare(a,lid,t,pid);
 if exists(select from av_edit.pool(lid,a) where id=pid) then raise exception 'retired selectable';end if;
 begin perform public.av_edit_photo(a,lid,null,pid);raise exception 'premature release';exception when raise_exception then if sqlerrm<>'Cleanup pending' then raise;end if;end;
 for i in 1..27 loop perform public.av_edit_photo(a,lid,'image/jpeg',null);end loop;
 begin perform public.av_edit_photo(a,lid,'image/jpeg',null);raise exception 'quota exceeded';exception when raise_exception then if sqlerrm<>'Photo quota' then raise;end if;end;
end $$;
