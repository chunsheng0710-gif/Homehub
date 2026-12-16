import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(readFileSync("/tmp/homehub-recovery-status.json", "utf8"));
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
      "supabase_db_homehub-recovery",
      "psql",
      "-X",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    {
      input: query,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    },
  ).trim();
const log = (step) => console.log("PASS " + step);
const email = "recovery-" + randomUUID() + "@example.com";
let password = randomBytes(32).toString("hex") + "Aa1!";
const user = ok(
  await admin.auth.admin.createUser({ email, password, email_confirm: true }),
  "create disposable user",
).user;
const id = user.id;
assert(/^[0-9a-f-]{36}$/.test(id));
assert.equal(sql("select count(*) from public.platform_founder;"), "0");
const login = async () => {
  const c = client();
  ok(await c.auth.signInWithPassword({ email, password }), "password login");
  return c;
};
const session = async (c) => ok(await c.auth.getSession(), "session").session;
const jwt = (s) => JSON.parse(Buffer.from(s.access_token.split(".")[1], "base64url").toString());
const access = async (s) => {
  const r = await fetch(url + "/rest/v1/rpc/current_platform_founder", {
    method: "POST",
    headers: {
      apikey: status.ANON_KEY,
      Authorization: "Bearer " + s.access_token,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  return { status: r.status, body: await r.text() };
};
const allowed = async (s) => {
  const r = await access(s);
  assert(r.status === 200 || r.status === 401 || r.status === 403, "unexpected RPC status");
  if (r.status === 200) assert(["true", "false"].includes(r.body));
  return r.status === 200 && r.body === "true";
};
function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    value = 0;
  const bytes = [];
  for (const char of secret.toUpperCase().replace(/=+$/, "")) {
    const digit = alphabet.indexOf(char);
    assert(digit >= 0, "invalid test TOTP encoding");
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[19] & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
}
async function verify(c, f) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (Date.now() % 30000 > 28000) await sleep(2200);
    const r = await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.secret) });
    if (!r.error) {
      const s = await session(c);
      assert.equal(jwt(s).aal, "aal2");
      return s;
    }
    if (attempt === 0) await sleep(30000 - (Date.now() % 30000) + 1500);
    else ok(r, "MFA verify");
  }
}
async function enroll(c) {
  const f = ok(
    await c.auth.mfa.enroll({ factorType: "totp", friendlyName: randomUUID() }),
    "enroll",
  );
  const factor = { id: f.id, secret: f.totp.secret };
  await verify(c, factor);
  return factor;
}
const provision = () => sql("insert into public.platform_founder(user_id) values ('" + id + "');");
const suspend = () => sql("delete from public.platform_founder where user_id='" + id + "';");
const a = await login();
const passwordOnly = await session(a);
assert.equal(jwt(passwordOnly).aal, "aal1");
provision();
assert.equal(await allowed(passwordOnly), false);
log("password-only founder RPC denied");
const primary = await enroll(a);
const backup = await enroll(a);
assert.notEqual(primary.id, backup.id);
const aSession = await session(a);
const p = await login();
const pSession = await verify(p, primary);
const b = await login();
const bSession = await verify(b, backup);
assert(await allowed(pSession));
assert(await allowed(bSession));
log("two independent verified factors and real founder RPC");
suspend();
assert.equal(await allowed(pSession), false);
assert.equal(await allowed(bSession), false);
log("privilege suspended before revocation, old AAL2 tokens denied");
const oldSessions = [aSession, pSession, bSession];
ok(await admin.auth.admin.signOut(pSession.access_token, "global"), "admin global sign-out");
log("explicit global session revocation");
ok(await admin.auth.admin.mfa.deleteFactor({ id: primary.id, userId: id }), "admin revoke primary");
ok(await admin.auth.admin.mfa.deleteFactor({ id: backup.id, userId: id }), "admin revoke backup");
const factors = ok(await admin.auth.admin.mfa.listFactors({ userId: id }), "admin list factors");
assert.equal(factors.factors.length, 0);
for (const old of oldSessions) {
  const refresh = await client().auth.refreshSession({ refresh_token: old.refresh_token });
  assert(refresh.error, "revoked refresh token remained usable");
  assert.equal(await allowed(old), false);
}
log("both lost factors removed via real Auth admin API, refresh denied");
const priorPassword = password;
password = randomBytes(32).toString("hex") + "Aa1!";
ok(await admin.auth.admin.updateUserById(id, { password }), "reset disposable password");
const priorLogin = await client().auth.signInWithPassword({ email, password: priorPassword });
assert(priorLogin.error, "old password remained usable");
log("old password rejected after admin reset");
const recovered = await login();
assert.equal(jwt(await session(recovered)).aal, "aal1");
assert.equal(await allowed(await session(recovered)), false);
await enroll(recovered);
await enroll(recovered);
const newSession = await session(recovered);
assert.equal(await allowed(newSession), false);
log("fresh two-factor enrollment, privilege still suspended");
// Access JWTs may survive session revocation; do not restore until every old JWT expires.
const expiry = Math.max(...oldSessions.map((s) => jwt(s).exp), jwt(passwordOnly).exp);
const remaining = Math.max(0, expiry * 1000 - Date.now() + 65000);
assert(remaining <= 190000, "test JWT lifetime is not isolated short duration");
// Refresh during the wait to avoid depending on an expired access token.
await sleep(Math.min(remaining, 60000));
ok(await recovered.auth.refreshSession(), "refresh recovered session during wait");
await sleep(Math.max(0, expiry * 1000 - Date.now() + 65000));
const fresh = ok(await recovered.auth.refreshSession(), "refresh recovered session").session;
assert.equal(jwt(fresh).aal, "aal2");
provision();
assert(await allowed(fresh));
for (const old of oldSessions) {
  assert.equal(await allowed(old), false);
}
log("restore only after old token expiry; new MFA works, old tokens denied");
suspend();
ok(await admin.auth.admin.deleteUser(id), "delete disposable test user");
assert.equal(sql("select count(*) from public.platform_founder;"), "0");
assert.equal(sql("select count(*) from auth.users where id='" + id + "';"), "0");
log("disposable founder and test user cleaned up");
