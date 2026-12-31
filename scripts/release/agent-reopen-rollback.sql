-- Stop new returns. Preserve audit history, existing correction holds and the normal review path.
revoke execute on function public.av_reopen_agent(uuid,timestamptz,text) from authenticated;
notify pgrst,'reload schema';
