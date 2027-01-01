-- Replace the single validated clause only. Retain function grants and all review checks.
set local lock_timeout='3s';
do $migration$
declare
 d text:=pg_get_functiondef('public.av_ad_case(uuid,text,jsonb)'::regprocedure);
 prev text:=$match$ or exists(select from unnest(array[f->>'permit',f->>'cert']) s where s !~ '^[一-鿿A-Za-z0-9（）() -]{4,48}$' or s !~ '[0-9]' or s !~ '[一-鿿A-Za-z]' or s ~ '[0-9]{9}')$match$;
 replacement text:=$match$ or exists(select from unnest(array[f->>'permit',f->>'cert']) s where s !~ '^[一-鿿A-Za-z0-9（）() -]{4,48}$' or s !~ '[0-9]' or s !~ '[一-鿿A-Za-z]' or (s ~ '[0-9]{9}' and (s=f->>'cert' or s !~ '^[一-鿿]{2,18}字第[1-9][0-9]{8,13}號$')))$match$;
begin
 if array_length(string_to_array(d,prev),1) is distinct from 2 then raise exception 'Review function differs from expected version';end if;
 execute replace(d,prev,replacement);

 d:=pg_get_functiondef('carina_private.require_identifier()'::regprocedure);
 prev:=$match$btrim(new.brokerage_license_number) ~ '^[0-9]{8}$'$match$;
 replacement:=$match$(btrim(new.brokerage_license_number) ~ '^[0-9]{8}$' or (btrim(new.brokerage_license_number) ~ '[0-9]{9}' and btrim(new.brokerage_license_number) !~ '^[一-鿿]{2,18}字第[1-9][0-9]{8,13}號$'))$match$;
 if array_length(string_to_array(d,prev),1) is distinct from 2 then raise exception 'Application function changed';end if;
 execute replace(d,prev,replacement);

 d:=pg_get_functiondef('public.review_agent_checked(uuid,timestamptz,text,text,boolean,boolean,boolean,boolean,text,date,text)'::regprocedure);
 prev:=$match$btrim(_license) ~ '^[0-9]{8}$'$match$;
 replacement:=$match$(btrim(_license) ~ '^[0-9]{8}$' or (btrim(_license) ~ '[0-9]{9}' and btrim(_license) !~ '^[一-鿿]{2,18}字第[1-9][0-9]{8,13}號$'))$match$;
 if array_length(string_to_array(d,prev),1) is distinct from 2 then raise exception 'Application function changed';end if;
 execute replace(d,prev,replacement);
end $migration$;
notify pgrst,'reload schema';
