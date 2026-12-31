-- Destructive to only data5 anonymous events. Export aggregate figures when authorized before rollback.
-- First disable both data5 flags, stop the collector and confirm no in-flight writes.
drop function if exists public.av_data5_report(uuid);
drop function if exists public.av_data5_ingest(date,text,uuid,text,text,text);
drop function if exists public.av_data5_purge();
drop table if exists av_data5.events;
drop table if exists av_data5.config;
drop schema if exists av_data5;
notify pgrst,'reload schema';
