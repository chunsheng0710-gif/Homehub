-- Preserve pending photos and recovery snapshots. Drain requests first.
revoke all on function public.av_edit_listing(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated,service_role;
revoke all on function public.av_edit_photo(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.av_retire_spare(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
