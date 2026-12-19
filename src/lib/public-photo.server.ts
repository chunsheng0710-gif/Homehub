import { cleanWebp } from "@/lib/photo-decoder.server";
import { isCleanJpeg, MAX_PHOTO_BYTES, sourceDimensions } from "@/lib/listing-photo";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const pathPattern = new RegExp(
  "^/api/listing-photos/(" + uuid + ")(?:/(" + uuid + ")/(main|thumb))?$",
);
type Row = {
  id: string;
  listing_id: string;
  object_path: string;
  thumbnail_path: string | null;
  mime_type: string;
};
export type PublicPhotoDependencies = {
  visible(listing: string): Promise<boolean>;
  rows(listing: string, photo?: string): Promise<Row[]>;
  download(path: string): Promise<Blob>;
};

const headers = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function unavailable(status = 404) {
  return new Response(null, { status, headers });
}

function safeRow(row: Row, listing: string) {
  const extension = row.mime_type === "image/webp" ? ".webp" : ".jpg";
  const base = listing + "/" + row.id;
  return (
    row.listing_id === listing &&
    new RegExp("^" + uuid + "$").test(row.id) &&
    ["image/jpeg", "image/webp"].includes(row.mime_type) &&
    row.object_path === base + extension &&
    row.thumbnail_path === base + "-thumb" + extension
  );
}

// Every request checks public eligibility independently of any caller session.
// No signed URLs, storage paths or private metadata are sent to the browser.
export async function servePublicPhoto(request: Request, deps: PublicPhotoDependencies) {
  const match = pathPattern.exec(new URL(request.url).pathname);
  if (request.method !== "GET" || !match) return unavailable();
  const listing = match[1]!;
  const photo = match[2];
  const variant = match[3];
  try {
    if (!(await deps.visible(listing))) return unavailable();
    const rows = (await deps.rows(listing, photo)).filter((row) => safeRow(row, listing));
    if (!photo) {
      if (!(await deps.visible(listing))) return unavailable();
      return Response.json({ ids: rows.slice(0, 30).map((row) => row.id) }, { headers });
    }
    const row = rows.find((candidate) => candidate.id === photo);
    if (!row) return unavailable();
    const path = variant === "thumb" ? row.thumbnail_path! : row.object_path;
    const blob = await deps.download(path);
    if (blob.size === 0 || blob.size > MAX_PHOTO_BYTES) return unavailable();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!(row.mime_type === "image/webp" ? cleanWebp(bytes) : isCleanJpeg(bytes)))
      return unavailable();
    const dimensions = sourceDimensions(bytes);
    const edge = variant === "thumb" ? 640 : 2560;
    if (!dimensions || Math.min(...dimensions) < 1 || Math.max(...dimensions) > edge)
      return unavailable();
    // Recheck both the listing and ready row after Storage read, before emitting bytes.
    if (!(await deps.visible(listing))) return unavailable();
    const current = (await deps.rows(listing, photo)).find((candidate) => candidate.id === photo);
    if (
      !current ||
      !safeRow(current, listing) ||
      current.object_path !== row.object_path ||
      current.thumbnail_path !== row.thumbnail_path ||
      current.mime_type !== row.mime_type
    )
      return unavailable();
    return new Response(bytes, { headers: { ...headers, "Content-Type": row.mime_type } });
  } catch {
    return unavailable(503);
  }
}
