import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(readFileSync("/tmp/homehub-storage-status.json", "utf8"));
const url = status.API_URL;
assert(["http://127.0.0.1:54321", "http://localhost:54321"].includes(url));
assert(status.ANON_KEY && status.SERVICE_ROLE_KEY);
const opts = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};
const admin = createClient(url, status.SERVICE_ROLE_KEY, opts);
const client = () => createClient(url, status.ANON_KEY, opts);
const ok = (result, step) => {
  if (result.error)
    throw new Error(step + ": " + (result.error.code || result.error.status || "failed"));
  return result.data;
};
const sql = (query) =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "supabase_db_homehub-photo-storage",
      "psql",
      "-X",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  ).trim();
const log = (step) => console.log("PASS " + step);

async function member() {
  const email = "photo-" + randomUUID() + "@example.com";
  const password = randomBytes(32).toString("hex") + "Aa1!";
  const user = ok(
    await admin.auth.admin.createUser({ email, password, email_confirm: true }),
    "create disposable user",
  ).user;
  const c = client();
  ok(await c.auth.signInWithPassword({ email, password }), "login disposable user");
  assert(/^[0-9a-f-]{36}$/.test(user.id));
  return { c, id: user.id };
}

const owner = await member();
const other = await member();
const listing = randomUUID();
// Seed two approved agents only in the disposable database using real Auth IDs.
sql(`
insert into public.user_roles(user_id,role)
values ('${owner.id}','agent'),('${other.id}','agent');
insert into public.agent_applications(user_id,status)
values ('${owner.id}','approved'),('${other.id}','approved');
insert into public.property_listings
(id,agent_id,title,transaction_type,property_type,city,district,street_label,price_twd,area_ping)
values ('${listing}','${owner.id}','Photo CI','sale','apartment','台中市','西區','測試路段',1000000,20);
`);
const bucket = "listing-photos";
const storage = (c) => c.storage.from(bucket);
const anon = client();
assert.equal(sql("select public from storage.buckets where id='listing-photos';"), "f");

const source = readFileSync("tests/generated-photos/gps.heic");
function encode(edge) {
  return execFileSync(
    "/tmp/homehub-photo-venv/bin/python",
    ["-I", "scripts/photo-heic-decode.py", String(edge), "WEBP", "82"],
    { input: source, timeout: 20000, maxBuffer: 3 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
const main = encode(2560);
const thumb = encode(640);
// Check release lock under real local Auth, without restoring any privileges.
for (const c of [owner.c, other.c, anon, admin]) {
  assert((await c.rpc("reserve_listing_photo", { _listing: listing })).error);
  assert(
    (await c.rpc("reserve_listing_photo_format", { _listing: listing, _mime: "image/webp" }))
      .error,
  );
}
log("both reservation RPCs remain locked for every API role");
// Seed only synthetic pending rows in the disposable postgres instance.
// This is deliberately not the production reservation path.
let position = 0;
const reserve = async () => {
  const id = randomUUID();
  const object_path = listing + "/" + id + ".webp";
  const thumbnail_path = listing + "/" + id + "-thumb.webp";
  sql(`insert into public.listing_photos(id,listing_id,object_path,thumbnail_path,position,mime_type)
    values ('${id}','${listing}','${object_path}','${thumbnail_path}',${position++},'image/webp');`);
  return { id, object_path, thumbnail_path };
};
const p = await reserve();
const paths = [p.object_path, p.thumbnail_path];
assert(paths.every((path) => path.startsWith(listing + "/") && path.endsWith(".webp")));
assert(
  (await other.c.rpc("reserve_listing_photo_format", { _listing: listing, _mime: "image/webp" }))
    .error,
);
assert((await storage(owner.c).upload(paths[0], main, { contentType: "image/webp" })).error);
assert((await storage(other.c).upload(paths[1], thumb, { contentType: "image/webp" })).error);
assert((await storage(anon).upload(paths[0], main, { contentType: "image/webp" })).error);
log("direct upload denied for owner, other agent and anonymous user");
for (const [path, body] of [
  [paths[0], main],
  [paths[1], thumb],
]) {
  ok(await storage(admin).upload(path, body, { contentType: "image/webp", upsert: false }), "put");
  assert((await storage(owner.c).download(path)).error);
  assert((await storage(other.c).download(path)).error);
  assert((await storage(anon).download(path)).error);
}
log("actual uploaded main and thumbnail remain inaccessible while pending");
ok(
  await admin.from("listing_photos").update({ ready: true }).eq("id", p.id).select("id").single(),
  "mark ready",
);
for (const [path, bytes] of [
  [paths[0], main],
  [paths[1], thumb],
]) {
  const downloaded = ok(await storage(owner.c).download(path), "owner read");
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
  assert((await storage(other.c).download(path)).error);
  assert((await storage(anon).download(path)).error);
  assert((await storage(other.c).createSignedUrl(path, 60)).error);
  assert((await storage(anon).createSignedUrl(path, 60)).error);
  assert((await storage(owner.c).update(path, bytes, { contentType: "image/webp" })).error);
}
assert.equal(
  ok(await other.c.from("listing_photos").select("id").eq("id", p.id), "other photo list").length,
  0,
);
log("real ready objects owner-readable, cross-account and anonymous reads/signing/writes denied");

// Exercise the actual compensation helper against real local Storage.
const { storeVariants } = await import("../../src/lib/photo-storage.server.ts");
const failed = await reserve();
const failedPaths = [failed.object_path, failed.thumbnail_path];
await assert.rejects(
  storeVariants(
    {
      put: async (path, body, format) => {
        if (path === failedPaths[1]) throw new Error("synthetic second write failure");
        ok(await storage(admin).upload(path, body, { contentType: format }), "first write");
      },
      remove: async (names) => {
        ok(await storage(admin).remove(names), "compensate");
      },
      finish: async () => {
        throw new Error("unexpected finish");
      },
      release: async () => {
        ok(await admin.from("listing_photos").delete().eq("id", failed.id), "release");
      },
    },
    failedPaths,
    main,
    thumb,
    "image/webp",
  ),
  /synthetic second write failure/,
);
for (const path of failedPaths) assert((await storage(admin).download(path)).error);
assert.equal(sql("select count(*) from public.listing_photos where id='" + failed.id + "';"), "0");
log("real HEIC first object compensated after second write failure");

const second = await reserve();
const secondPaths = [second.object_path, second.thumbnail_path];
ok(
  await storage(admin).upload(secondPaths[0], main, { contentType: "image/webp" }),
  "partial upload",
);
sql(
  "update public.listing_photos set created_at=now()-interval '25 hours' where id='" +
    second.id +
    "';",
);
const claim = ok(await admin.rpc("claim_stale_listing_photo", { _photo: second.id }), "claim");
assert.equal(claim.id, second.id);
assert(claim.recovery_token);
assert(
  (await admin.from("listing_photos").update({ ready: true }).eq("id", second.id)).error,
  "late upload must not revive claim",
);
ok(await storage(admin).remove(secondPaths), "cleanup partial upload");
assert.equal(
  ok(
    await admin.rpc("finish_listing_photo_recovery", {
      _photo: second.id,
      _token: claim.recovery_token,
    }),
    "finish recovery",
  ),
  true,
);
assert((await storage(admin).download(secondPaths[0])).error);
log("actual partial upload recovered, late ready transition denied");

// Load the actual server handler only after configuring the disposable loopback stack.
process.env.SUPABASE_URL = url;
process.env.SUPABASE_PUBLISHABLE_KEY = status.ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
const { default: server } = await import("../../src/server.ts");
const base = "http://127.0.0.1:5173/api/listing-photos/" + listing;
const request = (suffix = "", method = "GET") =>
  server.fetch(new Request(base + suffix, { method }), {}, {});
const mainUrl = "/" + p.id + "/main";
const thumbUrl = "/" + p.id + "/thumb";
async function denied() {
  for (const suffix of ["", mainUrl, thumbUrl]) {
    const response = await request(suffix);
    assert.equal(response.status, 404);
    assert.equal((await response.arrayBuffer()).byteLength, 0);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
}
async function visible() {
  const response = await request();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ids: [p.id] });
  for (const [suffix, bytes] of [
    [mainUrl, main],
    [thumbUrl, thumb],
  ]) {
    const image = await request(suffix);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.match(image.headers.get("cache-control"), /no-store/);
    assert.equal(image.headers.get("location"), null);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
  }
}
await denied();
sql(`
insert into public.founding_agent_benefits(user_id,founding_slot)
values ('${owner.id}',1);
insert into public.property_listing_addresses(listing_id,exact_address)
values ('${listing}','隔離測試地址');
`);
const publish = async (value) =>
  ok(
    await owner.c.rpc("set_listing_publication", { _listing_id: listing, _publish: value }),
    "publication",
  );
await publish(true);
await visible();
assert.equal((await request(mainUrl, "POST")).status, 404);
assert.equal((await request("/" + randomUUID() + "/main")).status, 404);
assert((await storage(anon).download(paths[0])).error);
log("actual public server handler serves ready published images without public bucket or redirect");

await publish(false);
await denied();
await publish(true);
sql("update public.profiles set status='suspended' where id='" + owner.id + "';");
await denied();
sql("update public.profiles set status='active' where id='" + owner.id + "';");
sql(
  "update public.founding_agent_benefits set ends_at=now()-interval '1 second' where user_id='" +
    owner.id +
    "';",
);
await denied();
sql(
  "update public.founding_agent_benefits set ends_at=now()+interval '90 days' where user_id='" +
    owner.id +
    "';",
);
await visible();
await publish(false);
sql("insert into public.listing_moderation_blocks(listing_id) values ('" + listing + "');");
await denied();
assert(
  (await owner.c.rpc("set_listing_publication", { _listing_id: listing, _publish: true })).error,
);
sql("delete from public.listing_moderation_blocks where listing_id='" + listing + "';");
await denied();
log("actual public server handler denies draft, unlisted, suspended, expired and blocked listings");

assert(
  (await other.c.rpc("begin_listing_photo_delete", { _listing: listing, _photo: p.id })).error,
);
ok(
  await owner.c.rpc("begin_listing_photo_delete", { _listing: listing, _photo: p.id }),
  "begin delete",
);
for (const path of paths) assert((await storage(owner.c).download(path)).error);
ok(await storage(admin).remove(paths), "remove both variants");
ok(await admin.from("listing_photos").delete().eq("id", p.id).eq("ready", false), "release");
for (const path of paths) assert((await storage(admin).download(path)).error);
assert.equal(
  sql("select count(*) from public.listing_photos where listing_id='" + listing + "';"),
  "0",
);
assert.equal(sql("select count(*) from storage.objects where bucket_id='listing-photos';"), "0");
log("real two-variant delete and reservation cleanup verified");
sql("delete from public.property_listings where id='" + listing + "';");
ok(await admin.auth.admin.deleteUser(owner.id), "delete disposable owner");
ok(await admin.auth.admin.deleteUser(other.id), "delete disposable other");
log("disposable test data removed");
