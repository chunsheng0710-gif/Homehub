-- Fail closed in an incident. Preserve reviews, events, draft editing, unlisting and RLS.
-- Run in one transaction. Re-enable only after a verified replacement is installed.
revoke execute on function public.av_ad_publish(uuid,uuid,timestamptz,text),public.av_check_ad(uuid,text,text,text,text,boolean,date,date,text,text) from authenticated;
create or replace function public.av_ad_edit(_lid uuid,_owner uuid,_action text,_token uuid,_payload jsonb,_rights text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if _action='apply' then raise exception 'Publishing paused' using errcode='42501';end if;
 return public.av_edit_listing(_lid,_owner,_action,_token,_payload,null);
end $$;
create or replace function public.av_ad_credit(_id uuid) returns jsonb language sql stable security definer set search_path='' as $$select null::jsonb$$;
notify pgrst,'reload schema';
