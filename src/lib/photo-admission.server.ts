import { readFileSync } from "node:fs";

const MiB = 1024 * 1024;
const budget = 512 * MiB;
const reserve = 384 * MiB + 16 * MiB;

function readCounter(path: string): number {
  const value = readFileSync(path, "utf8").trim();
  if (value === "max") return Infinity;
  if (!/^\d+$/.test(value)) throw new Error("Invalid memory counter");
  return Number(value);
}

// Use cgroup-wide usage, not only Node RSS: child processes and queued inputs count too.
export function requireDecoderHeadroom(): void {
  let limit: number;
  let used: number;
  try {
    limit = readCounter("/sys/fs/cgroup/memory.max");
    used = readCounter("/sys/fs/cgroup/memory.current");
  } catch {
    try {
      limit = readCounter("/sys/fs/cgroup/memory/memory.limit_in_bytes");
      used = readCounter("/sys/fs/cgroup/memory/memory.usage_in_bytes");
    } catch {
      if (process.env["RENDER"]) throw new Error("Decoder memory accounting unavailable");
      return;
    }
  }
  // Unconstrained development/CI runners are not representative of the free Render service.
  if (limit > budget && !process.env["RENDER"]) return;
  if (!Number.isFinite(used) || used + reserve > Math.min(limit, budget))
    throw new Error("Decoder memory headroom insufficient");
}

type Waiter = { grant: () => void };

export function createPhotoAdmission(check: () => void, waitMs = 30000) {
  let active = false;
  let waiting: Waiter | undefined;

  async function acquire(queue: boolean): Promise<void> {
    if (!active) {
      active = true;
      return;
    }
    if (!queue || waiting) throw new Error("HEIC decoder busy");
    await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        grant: () => {
          clearTimeout(timer);
          resolve();
        },
      };
      const timer = setTimeout(() => {
        if (waiting === waiter) waiting = undefined;
        reject(new Error("Decoder queue timeout"));
      }, waitMs);
      waiting = waiter;
    });
  }

  return async function run<T>(work: () => Promise<T>, queue = true): Promise<T> {
    await acquire(queue);
    try {
      check();
      return await work();
    } finally {
      const next = waiting;
      waiting = undefined;
      if (next) next.grant();
      else active = false;
    }
  };
}

// One process-wide slot for both HEIF pairs and the existing JPEG subprocess binding.
// One bounded HEIF waiter; JPEG preserves its previous immediate rejection policy.
export const withPhotoAdmission = createPhotoAdmission(requireDecoderHeadroom);
