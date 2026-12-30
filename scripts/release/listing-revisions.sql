-- Candidate only. Apply in one transaction. No client grants on backing tables.
create schema av_edit;
revoke all on schema av_edit from public,anon,authenticated,service_role;
create table av_edit.state (
 lid uuid primary key references public.property_listings on delete cascade,
 owner_id uuid not null, base timestamptz not null, token uuid not null default gen_random_uuid(),
 draft jsonb, previous jsonb, history jsonb not null default '[]'
);
create table av_edit.spare (
 id uuid primary key, lid uuid not null references public.property_listings on delete restrict,
 owner_id uuid not null, mime text not null check(mime in ('image/jpeg','image/webp')),
 retiring boolean not null default false, ready boolean not null default false, created_at timestamptz not null default clock_timestamp()
);
create index spare_parent on av_edit.spare(lid);
alter table av_edit.state enable row level security;
alter table av_edit.spare enable row level security;
revoke all on all tables in schema av_edit from public,anon,authenticated,service_role;

create function av_edit.lock_listing(lid uuid,actor uuid) returns public.property_listings
language plpgsql set search_path='' as $$
declare l public.property_listings;
begin
 perform 1 from public.profiles where id=actor for update;
 select * into l from public.property_listings where id=lid and agent_id=actor and status='published' for update;
 if not found or not public.is_active_member(actor) or not exists(select 1 from public.user_roles where user_id=actor and role='agent')
 or not exists(select 1 from public.agent_applications where user_id=actor and status='approved')
 or not public.listing_is_visible(lid)
 or exists(select 1 from public.listing_photos where listing_id=lid and not ready)
 then raise exception 'Unavailable' using errcode='42501'; end if;
 return l;
end $$;

create function av_edit.pool(target uuid,actor uuid) returns table(id uuid,mime text,live boolean)
language sql stable set search_path='' as $$
 select id,mime_type,true from public.listing_photos where listing_id=target and ready
 union all select id,mime,false from av_edit.spare where lid=target and owner_id=actor and ready
$$;

-- No client-chosen object names. Only the existing server decoder can finish a pair.
create function public.av_edit_photo(_owner uuid,_listing uuid,_mime text,_finish uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pid uuid:=coalesce(_finish,gen_random_uuid()); prefix text:=_listing::text||'/'||pid::text;
 ext text:=case when _mime='image/webp' then '.webp' else '.jpg' end;
begin
 perform av_edit.lock_listing(_listing,_owner);
 if not exists(select 1 from storage.buckets where id='listing-photos' and public is false
 and file_size_limit=3145728 and allowed_mime_types @> array['image/jpeg','image/webp'])
 then raise exception 'Private bucket required'; end if;
 if _mime is null then
  if _finish is not null then
   delete from av_edit.spare where lid=_listing and owner_id=_owner and id=pid and not ready
    and not exists(select 1 from storage.objects where bucket_id='listing-photos' and name in
    (prefix||'.jpg',prefix||'-thumb.jpg',prefix||'.webp',prefix||'-thumb.webp'));
   if not found then raise exception 'Cleanup pending'; end if;
  end if;
  return 'true';
 end if;
 if _finish is null then
  if (select count(*) from public.listing_photos where listing_id=_listing)+
     (select count(*) from av_edit.spare where lid=_listing)>=30 then raise exception 'Photo quota'; end if;
  insert into av_edit.spare(id,lid,owner_id,mime) values(pid,_listing,_owner,_mime);
  return jsonb_build_object('id',pid,'object_path',prefix||ext,'thumbnail_path',prefix||'-thumb'||ext);
 end if;
 update av_edit.spare set ready=true where id=pid and lid=_listing and owner_id=_owner and not ready and not retiring and mime=_mime
 and exists(select 1 from storage.objects where bucket_id='listing-photos' and name=prefix||ext)
 and exists(select 1 from storage.objects where bucket_id='listing-photos' and name=prefix||'-thumb'||ext);
 if not found then raise exception 'Missing pair'; end if;
 return 'true';
end $$;
revoke all on function public.av_edit_photo(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.av_edit_photo(uuid,uuid,text,uuid) to service_role;

create function public.av_edit_listing(_lid uuid,_owner uuid,_action text,_token uuid,_payload jsonb,_rights text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.property_listings; s av_edit.state; current_copy jsonb; ids uuid[]; v timestamptz;
begin
 if auth.uid() is null or auth.uid() is distinct from _owner then raise exception 'Session changed' using errcode='42501'; end if;
 l:=av_edit.lock_listing(_lid,_owner);
 current_copy:=jsonb_build_object('title',l.title,'price',l.price_twd,'description',l.description,
  'photos',array(select id from public.listing_photos where listing_id=_lid and ready order by position));
 insert into av_edit.state(lid,owner_id,base) values(_lid,_owner,l.updated_at)
 on conflict(lid) do nothing;
 select * into strict s from av_edit.state where lid=_lid and owner_id=_owner for update;
 if s.base<>l.updated_at then
  s.base:=l.updated_at; s.token:=gen_random_uuid(); s.draft:=null; s.previous:=null;
 end if;
 if _action is distinct from 'read' then
  if _token is distinct from s.token then raise exception 'Stale revision' using errcode='40001'; end if;
  case _action
  when 'save' then
   if _payload is null or jsonb_typeof(_payload)<>'object' or not (_payload ?& array['title','price','description','photos'])
    or _payload-array['title','price','description','photos']<>'{}'
    or jsonb_typeof(_payload->'title')<>'string' or length(btrim(_payload->>'title')) not between 1 and 120
    or jsonb_typeof(_payload->'description')<>'string' or length(_payload->>'description')>10000
    or jsonb_typeof(_payload->'price')<>'number' or (_payload->>'price')!~'^[0-9]+$'
    or (_payload->>'price')::bigint not between 1 and 100000000000
    or jsonb_typeof(_payload->'photos')<>'array' or jsonb_array_length(_payload->'photos')>30
   then raise exception 'Invalid changes' using errcode='22023'; end if;
   s.draft:=_payload;
  when 'restore' then
   if s.previous is null then raise exception 'No snapshot'; end if;
   s.draft:=s.previous;
  when 'reset' then s.draft:=null;
  when 'apply' then
   if s.draft is null or s.draft is distinct from _payload or _rights is distinct from 'listing-rights-v1'
    or s.draft=current_copy then raise exception 'Review required' using errcode='42501'; end if;
  else raise exception 'Invalid operation';
  end case;
  if s.draft is not null then
   ids:=array(select value::uuid from jsonb_array_elements_text(s.draft->'photos'));
   if cardinality(ids)<>(select count(*) from av_edit.pool(_lid,_owner) where id=any(ids))
   then raise exception 'Photo unavailable' using errcode='42501'; end if;
  end if;
  if _action='apply' then
   -- One MVCC transaction. Reuse publication, quota, privacy and declaration checks.
   perform public.set_listing_publication(_lid,false);
   update public.property_listings set title=s.draft->>'title',price_twd=(s.draft->>'price')::bigint,
     description=s.draft->>'description' where id=_lid and agent_id=_owner and status='unlisted';
   if not found then raise exception 'Update failed'; end if;
   with moved as (delete from public.listing_photos where listing_id=_lid and not(id=any(ids)) returning *)
    insert into av_edit.spare(id,lid,owner_id,mime,ready,created_at) select id,_lid,_owner,mime_type,true,created_at from moved;
   update public.listing_photos set position=array_position(ids,id)-1 where listing_id=_lid and position<>array_position(ids,id)-1;
   with moved as (delete from av_edit.spare where lid=_lid and owner_id=_owner and ready and id=any(ids) returning *)
    insert into public.listing_photos(id,listing_id,mime_type,object_path,thumbnail_path,ready,position,created_at)
    select id,_lid,mime,prefix||ext,prefix||'-thumb'||ext,true,array_position(ids,id)-1,created_at
    from (select *,_lid::text||'/'||id::text prefix,case when mime='image/webp' then '.webp' else '.jpg' end ext from moved) x;
   select updated_at into v from public.property_listings where id=_lid;
   perform public.publish_authorized_listing(_lid,_owner,v,_rights);
   update public.property_listings set published_at=l.published_at where id=_lid returning updated_at into s.base;
   if not public.listing_is_visible(_lid) then raise exception 'Not visible'; end if;
   s.history:=jsonb_build_array(jsonb_build_object('at',s.base,'old',l.price_twd,'price',s.draft->'price',
     'titleChanged',s.draft->'title'<>current_copy->'title','copyChanged',s.draft->'description'<>current_copy->'description',
     'photosChanged',s.draft->'photos'<>current_copy->'photos'))||s.history;
   if jsonb_array_length(s.history)>20 then s.history:=s.history-20; end if;
   s.previous:=current_copy; current_copy:=s.draft; s.draft:=null;
  end if;
  s.token:=gen_random_uuid();
 end if;
 update av_edit.state set token=s.token,base=s.base,draft=s.draft,previous=s.previous,history=s.history where lid=_lid;
 return jsonb_build_object('token',s.token,'mode',l.transaction_type,'live',current_copy,'draft',s.draft,
  'canRestore',s.previous is not null,'history',s.history,
  'cleanup',array(select id from av_edit.spare where lid=_lid and owner_id=_owner and not ready and (retiring or created_at<now()-interval '1 hour')),
  'pool',coalesce((select jsonb_agg(jsonb_build_object('id',id,'mime',mime,'live',live)) from av_edit.pool(_lid,_owner)),'[]'));
end $$;
revoke all on function public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text) to authenticated;

-- Retire only a private, unselected pair. Quota stays reserved until both bytes are gone.
create function public.av_retire_spare(_owner uuid,_lid uuid,_token uuid,_photo uuid)
returns text language plpgsql security definer set search_path='' as $$
declare l public.property_listings; s av_edit.state; format text;
begin
 l:=av_edit.lock_listing(_lid,_owner);
 select * into s from av_edit.state where lid=_lid and owner_id=_owner and token=_token and base=l.updated_at for update;
 if not found or (s.draft->'photos') ? _photo::text or exists(select from public.listing_photos where id=_photo)
 then raise exception 'Selected or stale' using errcode='42501'; end if;
 update av_edit.spare set ready=false, retiring=true where lid=_lid and owner_id=_owner and id=_photo
  and (ready or retiring or created_at<now()-interval '1 hour') returning mime into strict format;
 update av_edit.state set token=gen_random_uuid(),
  previous=case when (previous->'photos') ? _photo::text then null else previous end where lid=_lid;
 return format;
end $$;
revoke all on function public.av_retire_spare(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.av_retire_spare(uuid,uuid,uuid,uuid) to service_role;
