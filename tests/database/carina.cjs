// Disposable PG + PostgREST only. No live URL or externally supplied credentials.
const assert = require("node:assert/strict"),
  { randomUUID, randomBytes, createHash } = require("node:crypto");
const c = new (require("pg").Client)({
  host: "127.0.0.1",
  port: 55874,
  user: "postgres",
  database: "postgres",
});
const q = async (s, a) => (await c.query(s, a)).rows;
const [founder, member, admin, ...users] = Array.from({ length: 10 }, () => randomUUID());
const token = "carina_" + randomBytes(32).toString("hex");
const fp = "carina-sha256:" + createHash("sha256").update(token).digest("hex");
const call = async (action, fields = {}, secret = token) => {
  const r = await fetch("http://127.0.0.1:55875/rpc/carina_review", {
    method: "POST",
    headers: { "content-type": "application/json", "x-arelvoni-carina": secret },
    body: JSON.stringify({ _action: action, ...fields }),
  });
  const body = await r.json();
  if (r.ok) assert.match(r.headers.get("cache-control"), /no-store/);
  return { ok: r.ok, body };
};
const auth = async (id, aal = "aal2") => {
  await q("reset role");
  await q(
    "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [id, JSON.stringify({ aal })],
  );
  await q("set role authenticated");
};
const control = async (act, k = null) =>
  (await q("select public.carina_control($1,$2) as info", [act, k]))[0].info;
const tick = async () => {
  await q("reset role");
  await q("update carina_private.delegations set last_request=null");
};
(async () => {
  await c.connect();
  assert.equal((await q("select count(*)::int n from auth.users"))[0].n, 0);
  for (const id of [founder, member, admin, ...users]) {
    await q("insert into auth.users(id,email) values ($1,$2)", [id, id + "@invalid.test"]);
  }
  await q("insert into platform_founder(user_id) values($1)", [founder]);
  await q("insert into user_roles(user_id,role) values($1,'admin')", [admin]);
  for (const id of [founder, ...users])
    await q(
      "insert into agent_applications(id,user_id,brokerage_name,branch_name,brokerage_license_number,credential_type,credential_number,contact_email,contact_phone) values($1,$1,'office','branch','L','type','number','secret@invalid.test','99999999')",
      [id],
    );
  await q("update profiles set status='suspended' where id=$1", [users[6]]);
  for (const [id, aal] of [
    [member, "aal2"],
    [admin, "aal2"],
    [founder, "aal1"],
  ]) {
    await auth(id, aal);
    await assert.rejects(control("authorize", fp), { code: "42501" });
    await assert.rejects(q("select * from carina_private.delegations"), { code: "42501" });
    await assert.rejects(q("select carina_review('pending')"), { code: "42501" });
  }
  await auth(founder);
  assert.equal((await control("status")).expires, null);
  assert(!(await call("pending")).ok);
  await control("authorize", fp);
  assert(!(await call("pending", {}, fp)).ok);
  assert(!(await call("pending", {}, "carina_" + randomBytes(32).toString("hex"))).ok);
  const r = await call("pending");
  assert(r.ok);
  assert.equal(r.body.length, 6);
  assert(!JSON.stringify(r.body).match(/secret@|99999999|user_id|contact_phone|contact_email/));
  const row = (i) => ({
    _application: users[i],
    _revision: r.body.find((a) => a.id === users[i]).revision,
    _reason: "review evidence",
  });
  assert(!(await call("pending")).ok);
  await tick();
  await q("set role anon");
  for (const sql of [
    "select * from carina_private.events",
    "select carina_control('status')",
    "select review_agent_application(null,'approved',null)",
    "select carina_private.review(null,'approved',null,null,null,null)",
    "insert into user_roles(role) values('admin')",
    "select * from agent_applications",
  ])
    await assert.rejects(q(sql), { code: "42501" });
  await tick();
  console.log(
    "PASS MFA, founder only, no private/direct access, no PII fields, bad secret and burst blocked",
  );
  for (const [action, fields] of [
    ["admin", row(0)],
    ["approved", { ...row(0), _reason: "  " }],
    ["approved", { ...row(0), _application: founder }],
    ["rejected", { ...row(0), _reason: "a".repeat(1001) }],
  ])
    assert(!(await call(action, fields)).ok);
  await q("update agent_applications set updated_at=clock_timestamp() where id=$1", [users[3]]);
  assert(!(await call("approved", row(3))).ok);
  const both = await Promise.all([call("approved", row(0)), call("approved", row(0))]);
  assert.equal(both.filter((x) => x.ok).length, 1);
  await tick();
  assert(!(await call("approved", row(0))).ok);
  for (const [i, act] of [
    [1, "rejected"],
    [2, "needs_revision"],
  ]) {
    await tick();
    assert((await call(act, row(i))).ok);
  }
  await tick();
  const pending = (await call("pending")).body;
  assert.equal(pending.length, 3);
  const [benefit] = await q("select * from founding_agent_benefits");
  assert.equal(benefit.user_id, users[0]);
  assert.equal(benefit.free_days, 90);
  assert.equal(benefit.max_concurrent_listings, 15);
  assert.equal((await q("select * from user_roles where role='agent'")).length, 1);
  assert.equal((await q("select * from user_roles where role='admin'")).length, 1);
  assert.equal(
    (
      await q(
        "select * from agent_application_reviews where reviewer_id is null and carina_grant_id is not null and note='review evidence'",
      )
    ).length,
    3,
  );
  await auth(founder);
  await q("select review_agent_application($1,'approved','human')", [users[4]]);
  await assert.rejects(q("select review_agent_application($1,'approved','human')", [founder]), {
    code: "42501",
  });
  assert((await control("status")).events.some((e) => e.action === "approved"));
  await tick();
  await q("insert into founding_agent_benefits(user_id,founding_slot) values($1,30)", [member]);
  assert((await call("approved", row(5))).ok);
  assert.equal(
    (await q("select * from founding_agent_benefits where user_id=$1", [users[5]])).length,
    0,
  );
  assert.equal(
    (await q("select * from user_roles where user_id=$1 and role='agent'", [users[5]])).length,
    1,
  );
  await auth(founder);
  await control("revoke");
  await tick();
  assert(!(await call("pending")).ok);
  assert(!(await call("approved", row(5))).ok);
  await auth(founder);
  await assert.rejects(control("authorize", fp), { code: "23505" });
  const { provision, carina } = await import("../../integrations/carina/connector.mjs");
  let vault;
  const pairing = await provision((value) => {
    vault = value;
  });
  await control("authorize", pairing);
  const native = global.fetch;
  const adapter = carina({
    projectRef: "a".repeat(20),
    publishableKey: "sb_publishable_test",
    secret: vault,
  });
  global.fetch = (url, init) => {
    assert.equal(url, "https://" + "a".repeat(20) + ".supabase.co/rest/v1/rpc/carina_review");
    assert.equal(init.redirect, "error");
    return native("http://127.0.0.1:55875/rpc/carina_review", init);
  };
  try {
    const pending = await adapter.pending();
    assert.equal(pending.length, 1);
    assert.throws(() => adapter.decide({ ...pending[0], decision: "admin", reason: "invalid" }));
    await tick();
    await q("update carina_private.delegations set expires_at=now() where revoked_at is null");
    await assert.rejects(adapter.pending());
    await assert.rejects(
      adapter.decide({ ...pending[0], decision: "approved", reason: "expired" }),
    );
  } finally {
    global.fetch = native;
  }
  console.log("PASS connector pairing, expiry, slot 31 no founding benefit");
  console.log(
    "PASS three outcomes, stale/self/replay/race denied, human review, benefits, audit, revocation and key reuse",
  );
})()
  .catch((e) => {
    console.error(e.message, e.stack.split("\n").slice(1, 4));
    process.exitCode = 1;
  })
  .finally(() => c.end());
