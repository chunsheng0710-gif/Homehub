import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(readFileSync("/tmp/homehub-storage-status.json", "utf8"));
assert(["http://127.0.0.1:54321", "http://localhost:54321"].includes(status.API_URL));
assert(status.ANON_KEY && status.SERVICE_ROLE_KEY);
const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};
const make = () => createClient(status.API_URL, status.ANON_KEY, options);
const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, options);
const anon = make();
function ok(result, label) {
  if (result.error) throw new Error(label + ": " + (result.error.code || "failed"));
  return result.data;
}
const sql = (input) =>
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
    { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  ).trim();
async function member() {
  const email = "pro-" + randomUUID() + "@example.test";
  const password = randomBytes(24).toString("hex") + "Aa1!";
  const { user } = ok(
    await admin.auth.admin.createUser({ email, password, email_confirm: true }),
    "create disposable member",
  );
  const c = make();
  ok(await c.auth.signInWithPassword({ email, password }), "sign in disposable member");
  assert(/^[0-9a-f-]{36}$/.test(user.id));
  return { c, id: user.id };
}

const owner = await member();
const other = await member();
sql(`
  INSERT INTO public.user_roles(user_id,role) VALUES ('${owner.id}','agent'),('${other.id}','agent');
  INSERT INTO public.agent_applications(user_id,status,brokerage_name) VALUES
    ('${owner.id}','approved','CI synthetic brokerage'),('${other.id}','approved','CI synthetic other');
`);
const card = ok(
  await owner.c
    .from("agent_pro_cards")
    .insert({
      public_name: "Synthetic agent",
      bio: "Synthetic biography",
      opted_in: true,
      show_listings: true,
    })
    .select("card_id")
    .single(),
  "create card",
);
assert.equal(
  ok(await anon.rpc("get_agent_pro_card", { _card: card.card_id }), "unverified card"),
  null,
);
assert(
  (
    await owner.c.rpc("set_agent_pro_qualification", {
      _expected: owner.id,
      _target: owner.id,
      _valid_until: new Date(Date.now() + 86400000).toISOString(),
      _reason: "CI",
    })
  ).error,
);
sql(
  `INSERT INTO agent_pro_private.verified_qualifications(owner_id,valid_until) VALUES ('${owner.id}',now()+interval '1 day');`,
);
const published = ok(await anon.rpc("get_agent_pro_card", { _card: card.card_id }), "public card");
assert.equal(published.publicName, "Synthetic agent");
assert.deepEqual(
  Object.keys(published).sort(),
  ["bio", "brokerageName", "cardId", "listings", "publicName"].sort(),
);
assert((await anon.from("agent_pro_cards").select("*")).error);
const row = ok(
  await owner.c
    .from("agent_pro_clients")
    .insert({
      client_label: "Synthetic client",
      needs: "Synthetic need",
      stage: "new",
      follow_up_on: "2027-01-01",
      notes: "Synthetic note",
      consent_confirmed: true,
    })
    .select("id")
    .single(),
  "create CRM row",
);
assert(
  (
    await owner.c
      .from("agent_pro_clients")
      .insert({ client_label: "No consent", consent_confirmed: false })
  ).error,
);
assert((await anon.from("agent_pro_clients").select("*")).error);
assert.deepEqual(
  ok(await other.c.from("agent_pro_clients").select("*").eq("id", row.id), "cross-owner read"),
  [],
);
assert.deepEqual(
  ok(
    await other.c
      .from("agent_pro_clients")
      .update({ notes: "Forbidden" })
      .eq("id", row.id)
      .select("id"),
    "cross-owner update",
  ),
  [],
);
assert.deepEqual(
  ok(
    await other.c.from("agent_pro_clients").delete().eq("id", row.id).select("id"),
    "cross-owner delete",
  ),
  [],
);
ok(
  await owner.c
    .from("agent_pro_clients")
    .update({ stage: "contacted" })
    .eq("id", row.id)
    .select("id")
    .single(),
  "own edit",
);
ok(
  await owner.c.from("agent_pro_clients").delete().eq("id", row.id).select("id").single(),
  "own delete",
);
ok(
  await owner.c
    .from("agent_pro_cards")
    .update({ opted_in: false })
    .eq("card_id", card.card_id)
    .select("card_id")
    .single(),
  "revoke consent",
);
assert.equal(
  ok(await anon.rpc("get_agent_pro_card", { _card: card.card_id }), "revoked card"),
  null,
);
assert(
  (
    await owner.c.rpc("save_member_search", {
      _expected: owner.id,
      _label: "CI invalid",
      _mode: "sale",
      _filters: { city: "高雄市", district: "西屯區" },
    })
  ).error,
);
console.log(
  "PASS: actual isolated Supabase Auth and REST card consent, private CRM CRUD, cross-owner denial and area guard",
);
