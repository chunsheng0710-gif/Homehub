-- Freeze access without deleting submissions, reversing moderation or changing public data.
revoke execute on function public.av_trust_case(uuid,text,jsonb) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
