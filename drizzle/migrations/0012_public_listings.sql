-- Explicit public projection independent of owner/admin read privileges.
CREATE VIEW public.public_property_listings WITH (security_invoker=true) AS
SELECT id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping,
 bedrooms,living_rooms,bathrooms,floor,total_floors,building_age_years,has_parking,description,published_at,updated_at
FROM public.property_listings
WHERE status='published' AND public.listing_is_visible(id);
REVOKE ALL ON public.public_property_listings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.public_property_listings TO anon,authenticated;
