import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { servePublicPhoto } from "@/lib/public-photo.server";

export async function handlePublicPhoto(request: Request) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key)
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  // This client has no persisted session or caller Authorization header.
  const anon = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_publishable_") && headers.get("Authorization") === "Bearer " + key)
          headers.delete("Authorization");
        return fetch(input, { ...init, headers, cache: "no-store" });
      },
    },
  });
  return servePublicPhoto(request, {
    visible: async (listing) => {
      const result = await anon
        .from("public_property_listings")
        .select("id")
        .eq("id", listing)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data?.id === listing;
    },
    rows: async (listing, photo) => {
      let query = supabaseAdmin
        .from("listing_photos")
        .select("id,listing_id,object_path,thumbnail_path,mime_type")
        .eq("listing_id", listing)
        .eq("ready", true);
      if (photo) query = query.eq("id", photo);
      const result = await query.order("position").limit(30);
      if (result.error) throw result.error;
      return result.data ?? [];
    },
    download: async (path) => {
      const result = await supabaseAdmin.storage.from("listing-photos").download(path);
      if (result.error) throw result.error;
      return result.data;
    },
  });
}
