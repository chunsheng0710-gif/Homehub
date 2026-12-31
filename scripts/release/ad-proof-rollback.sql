-- Emergency freeze preserves private submissions, history, owner access and withdrawals.
revoke execute on function public.av_ad_case(uuid,text,jsonb) from authenticated;
create or replace function av_ads.match_version(l uuid,editing boolean) returns av_ads.reviews language sql stable security definer set search_path='' as $$ select null::av_ads.reviews $$;
notify pgrst,'reload schema';
