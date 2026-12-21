// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createPhotoAdmission } from "@/lib/photo-admission.server";

function hold() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

describe("bounded shared photo admission", () => {
  it("serializes one waiter and rejects a third or immediate JPEG contender", async () => {
    const run = createPhotoAdmission(() => {});
    const gate = hold();
    const order: number[] = [];
    const first = run(async () => {
      order.push(1);
      await gate.pending;
      order.push(2);
    });
    const second = run(async () => {
      order.push(3);
    });
    await expect(run(async () => {})).rejects.toThrow("busy");
    await expect(run(async () => {}, false)).rejects.toThrow("busy");
    expect(order).toEqual([1]);
    gate.release();
    await Promise.all([first, second]);
    expect(order).toEqual([1, 2, 3]);
  });

  it("expires only the waiter, never the running slot; accepts a later waiter", async () => {
    const run = createPhotoAdmission(() => {}, 15);
    const gate = hold();
    const first = run(() => gate.pending);
    await expect(run(async () => {})).rejects.toThrow("queue timeout");
    await expect(run(async () => {}, false)).rejects.toThrow("busy");
    const next = run(async () => 42);
    gate.release();
    await first;
    await expect(next).resolves.toBe(42);
  });

  it("rejects low headroom without running work and releases after a failure", async () => {
    let low = true;
    const run = createPhotoAdmission(() => {
      if (low) throw new Error("low memory");
    });
    let called = false;
    await expect(
      run(async () => {
        called = true;
      }),
    ).rejects.toThrow("low memory");
    expect(called).toBe(false);
    low = false;
    await expect(
      run(async () => {
        throw new Error("child terminated");
      }),
    ).rejects.toThrow("child terminated");
    await expect(run(async () => 7)).resolves.toBe(7);
  });
});
