import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
// Disposable loopback-only DB, do not pass service URLs or real credentials.
const port = Number(process.env.DATA5_TEST_PG_PORT ?? 55439);
assert.ok(port >= 1024 && port <= 65535);
const db = postgres({
  host: "127.0.0.1",
  port,
  database: "postgres",
  username: "postgres",
  password: "",
  max: 1,
  connect_timeout: 5,
});
const founder = "00000000-0000-4000-8000-000000000001";
const stranger = "00000000-0000-4000-8000-000000000002";
const id = "00000000-0000-4000-8000-000000000010";
const hash = "a".repeat(64);
try {
  await db.unsafe(`create role anon;create role authenticated;create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
  create function public.current_platform_founder() returns boolean language sql stable as $$
    select coalesce(auth.uid()='${founder}'::uuid and current_setting('test.aal',true)='aal2',false)
  $$;`);
  await db.begin(async (tx) => {
    await tx.unsafe(readFileSync("scripts/release/data5-analytics-candidate.sql", "utf8"));
  });
  const today = (
    await db`select ((statement_timestamp() at time zone 'Asia/Taipei')::date)::text as d`
  )[0].d;
  const payload = async (tx) =>
    await tx`select public.av_data5_ingest(${today}::date,${hash},${id}::uuid,'page-home',null,'direct') as ok`;
  await db.begin(async (tx) => {
    await tx.unsafe("set local role service_role");
    assert.equal((await payload(tx))[0].ok, true);
    assert.equal((await payload(tx))[0].ok, true);
  });
  await assert.rejects(
    db.begin(async (tx) => {
      await tx.unsafe("set local role anon");
      await payload(tx);
    }),
    /permission denied/i,
  );
  await assert.rejects(
    db.begin(async (tx) => {
      await tx.unsafe("set local role authenticated");
      await tx`select * from av_data5.events`;
    }),
    /permission denied/i,
  );
  async function report(who, aal) {
    return db.begin(async (tx) => {
      await tx`select set_config('test.uid',${who},true),set_config('test.aal',${aal},true)`;
      await tx.unsafe("set local role authenticated");
      return (await tx`select public.av_data5_report(${who}::uuid) as data`)[0].data;
    });
  }
  await assert.rejects(report(stranger, "aal2"), /insufficient_privilege|permission denied/i);
  await assert.rejects(report(founder, "aal1"), /insufficient_privilege|permission denied/i);
  const stats = await report(founder, "aal2");
  assert.equal(stats.days.length, 1);
  assert.equal(stats.days[0].views, 1);
  assert.equal(stats.days[0].sessions, 1);
  assert.deepEqual(stats.days[0].sources, []);
  assert.equal(JSON.stringify(stats).includes(hash), false);
  await db.begin(async (tx) => {
    await tx.unsafe(readFileSync("scripts/release/data5-analytics-rollback.sql", "utf8"));
  });
  assert.equal((await db`select to_regnamespace('av_data5') is null as removed`)[0].removed, true);
  console.log(
    "PASS data5 candidate: SQL, idempotency, direct read denial, MFA founder guard, aggregate suppression, rollback",
  );
} finally {
  await db.end();
}
