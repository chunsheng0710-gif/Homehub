import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeHeicVariants } from "../../src/lib/photo-heic-candidate.server";
import { requireDecoderHeadroom } from "../../src/lib/photo-admission.server";
import { createNodePhotoBinding } from "../../src/lib/photo-node-decoder.server";

const read = (name: string) => readFileSync("/sys/fs/cgroup/" + name, "utf8").trim();
const events = () =>
  Object.fromEntries(
    read("memory.events")
      .split("\n")
      .map((line) => line.split(" ")),
  );
const before = events();
assert.equal(Number(read("memory.max")), 512 * 1024 * 1024);
assert.equal(Number(read("memory.swap.max")), 0);
const [quota, period] = read("cpu.max").split(" ").map(Number);
assert.equal(quota! / period!, 0.15);
requireDecoderHeadroom();
const data = new Uint8Array(readFileSync("/fixtures/gps.heic"));
const decode = () =>
  decodeHeicVariants("/usr/local/bin/python", "/app/photo-heic-decode.py", data, true);
const started = Date.now();
const first = decode();
const second = decode();
await assert.rejects(decode(), /busy/);
const jpeg = createNodePhotoBinding("/usr/local/bin/python", "/app/photo-decode.py");
const stream = new ReadableStream<Uint8Array>({
  start(controller) {
    controller.enqueue(new Uint8Array(1));
    controller.close();
  },
});
await assert.rejects(
  jpeg
    .input(stream)
    .transform({ width: 640, height: 640, fit: "scale-down" })
    .output({ format: "image/jpeg", quality: 75 }),
  /busy/,
);
for (const result of await Promise.all([first, second])) {
  assert.equal(result.format, "image/jpeg");
  assert.ok(result.main.length && result.thumbnail.length);
}
// Force actual cgroup pressure after the real decoding tests, without approaching the hard limit.
const pressure = Buffer.alloc(128 * 1024 * 1024, 1);
assert.throws(requireDecoderHeadroom, /headroom insufficient/);
assert.equal(pressure[0], 1);
console.log("PASS: actual cgroup memory pressure rejects admission");
const after = events();
assert.equal(after["oom"], before["oom"]);
assert.equal(after["oom_kill"], before["oom_kill"]);
console.log(
  "PASS: 512 MiB / 0.15 vCPU, two serialized real HEIF pairs, third and JPEG overlap refused; elapsed ms=" +
    (Date.now() - started),
);
console.log("Container memory peak bytes=" + read("memory.peak") + "; OOM counters unchanged");
