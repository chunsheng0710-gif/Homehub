-- Use after restoring the prior app. Retain isolated records for recovery.
drop trigger authorized_ask on public.listing_rights_receipts;
drop trigger withdraw_contact on public.agent_pro_cards;
drop function public.av54_stats(uuid),public.av54_contact(uuid),public.av54_change_contact(uuid,text),public.av54_drops();
revoke all on all functions in schema av54 from public,authenticated,anon,service_role;
revoke usage on schema av54 from authenticated,anon;
