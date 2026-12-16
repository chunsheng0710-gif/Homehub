-- Disposable CI database only. No production records or credentials.
INSERT INTO auth.users(id,email) VALUES
('96000000-0000-4000-8000-000000000001','backup-founder@example.test'),
('96000000-0000-4000-8000-000000000002','backup-agent@example.test'),
('96000000-0000-4000-8000-000000000003','backup-member@example.test');
INSERT INTO public.platform_founder(user_id) VALUES('96000000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles(user_id,role) VALUES('96000000-0000-4000-8000-000000000002','agent');
INSERT INTO public.agent_applications(user_id,status) VALUES('96000000-0000-4000-8000-000000000002','approved');
INSERT INTO public.founding_agent_benefits(user_id,founding_slot) VALUES('96000000-0000-4000-8000-000000000002',1);
INSERT INTO public.property_listings(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
VALUES('96000000-0000-4000-8000-000000000004','96000000-0000-4000-8000-000000000002','CI backup','sale','apartment','台中市','西屯區','合成路',1000000,30);
INSERT INTO public.property_listing_addresses(listing_id,exact_address)
VALUES('96000000-0000-4000-8000-000000000004','synthetic backup private address');
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000002',true);
SELECT public.set_listing_publication('96000000-0000-4000-8000-000000000004',true);
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000003',true);
SELECT public.create_listing_inquiry(auth.uid(),'96000000-0000-4000-8000-000000000004','synthetic backup inquiry','inquiry-v1');
SELECT set_config('request.jwt.claim.sub','96000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"aal":"aal2"}',true);
SELECT public.set_founder_listing_block(auth.uid(),'96000000-0000-4000-8000-000000000004',true,'synthetic backup moderation');
COMMIT;
