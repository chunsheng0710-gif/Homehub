-- No implicit data deletion or downgrade to direct table access.
revoke execute on function public.av_my_plans(uuid,jsonb) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
