// Disposable loopback database after 0030 and 0031. No production secrets.
const assert = require("node:assert/strict");
const { Client } = require("pg");
const { randomUUID, randomBytes, createHash } = require("node:crypto");
const db = new Client({ host: "127.0.0.1", port: 55874, user: "postgres", database: "postgres" });
const q = async (s, args) => (await db.query(s, args)).rows;
const [founder, agent, other, second] = Array.from({ length: 4 }, () => randomUUID());
const auth = async (id, aal = "aal2") => {
  await q("reset role");
  await q(
    "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [id, JSON.stringify({ aal })],
  );
  await q("set role authenticated");
};
const check = (id, action, permit = "CI-L", employment = true, until = "2099-12-31", rev = null) =>
  q(
    "select review_agent_checked($1,coalesce($2,(select updated_at from agent_applications where id=$1)),$3,'review reason',true,true,true,$4,$5,$6,'CI synthetic only')",
    [id, rev, action, employment, permit, until],
  );
(async () => {
  await db.connect();
  assert.equal((await q("select count(*)::int n from auth.users"))[0].n, 0);
  for (const id of [founder, agent, other, second])
    await q("insert into auth.users(id,email) values ($1,$2)", [id, id + "@example.test"]);
  await q("insert into platform_founder(user_id) values($1)", [founder]);
  const submit = (id, tax, license) =>
    q(
      "insert into agent_applications(user_id,company_tax_id,brokerage_license_number,brokerage_name,branch_name,credential_type,credential_number,contact_email,contact_phone) values($1,$2,$3,'CI','CI','test','cert','contact@example.test','000') returning id",
      [id, tax, license],
    );
  await auth(agent);
  for (const [tax, license] of [
    [null, null],
    ["12345678", "CI-L"],
    ["abc", null],
    [null, "12345678"],
  ])
    await assert.rejects(submit(agent, tax, license));
  const [{ id: app }] = await submit(agent, "01234567", null);
  await assert.rejects(check(app, "approved"));
  await auth(founder, "aal1");
  await assert.rejects(check(app, "record"));
  await auth(founder);
  await assert.rejects(q("select review_agent_application($1,'approved',null)", [app]));
  await assert.rejects(check(app, "approved", "CI-L", false));
  await assert.rejects(check(app, "approved", "CI-L", true, "2001-01-01"));
  await assert.rejects(check(app, "approved", "01234567"));
  await assert.rejects(q("select review_agent_application($1,'needs_revision',$2)", [app, "\t\n"]));
  await check(app, "record");
  const rev = (await q("select updated_at::text rev from agent_applications where id=$1", [app]))[0]
    .rev;
  await check(app, "needs_revision");
  const resubmit = () =>
    q(
      "select resubmit_agent_application_v2('CI','branch','CI-L','type','new','new@example.test','000','')",
    );
  await auth(other);
  await assert.rejects(resubmit());
  await auth(agent);
  await resubmit();
  await assert.rejects(resubmit());
  const row = (
    await q("select company_tax_id,brokerage_license_number from agent_applications where id=$1", [
      app,
    ])
  )[0];
  assert.equal(row.company_tax_id, null);
  assert.equal(row.brokerage_license_number, "CI-L");
  await auth(founder);
  await assert.rejects(check(app, "approved", "wrong"));
  await assert.rejects(check(app, "approved", "CI-L", true, "2099-12-31", rev));
  await assert.rejects(q("select review_agent_application($1,'approved',null)", [app]));
  await check(app, "approved");
  await auth(second);
  const [{ id: secondApp }] = await submit(second, "01234567", null);
  await auth(founder);
  const token = "carina_" + randomBytes(32).toString("hex");
  await q("select carina_control('authorize',$1)", [
    "carina-sha256:" + createHash("sha256").update(token).digest("hex"),
  ]);
  const call = async (body) =>
    fetch("http://127.0.0.1:55875/rpc/carina_review", {
      method: "POST",
      headers: { "content-type": "application/json", "x-arelvoni-carina": token },
      body: JSON.stringify(body),
    });
  const [item] = await (await call({ _action: "pending" })).json();
  assert.equal(item.company_tax_id, "01234567");
  assert.equal(item.official_check_passed, false);
  const approve = {
    _application: item.id,
    _revision: item.revision,
    _action: "approved",
    _reason: "CI registry check",
  };
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await call(approve)).ok, false);
  await check(secondApp, "record");
  assert.equal((await call(approve)).ok, true);
  await q("reset role");
  assert.equal(
    (
      await q(
        "select count(*)::int n from agent_application_reviews where carina_grant_id is not null",
      )
    )[0].n,
    1,
  );
  assert.equal((await q("select count(*)::int n from user_roles where role='agent'"))[0].n, 2);
  console.log(
    "PASS identifier separation, revision, stale, expiry, human and Carina approval guards",
  );
})()
  .catch((e) => {
    console.error(e.message, e.stack.split("\n").slice(1, 4));
    process.exitCode = 1;
  })
  .finally(() => db.end());
