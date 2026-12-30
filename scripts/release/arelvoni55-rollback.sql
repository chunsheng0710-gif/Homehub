-- Disable features while preserving recorded data for recovery.
revoke all on schema av55 from authenticated;
drop function public.av55_report(uuid),public.av55_close(uuid,timestamptz,text),public.av55_shared_view(uuid);
revoke all on all functions in schema av55 from authenticated;
