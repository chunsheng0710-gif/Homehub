import { readFileSync } from "node:fs";

const MiB = 1024 * 1024;
const budget = 512 * MiB;
type Codec = "jpeg" | "heif";
// Mirror RLIMIT_AS in each pinned Python decoder. Include additional space for
// Node's multipart buffers, bounded stdout and pending request, never subtract cache.
export function checkHeadroom(used: number, limit: number, codec: Codec) {
  const reserve = (codec === "jpeg" ? 256 + 32 : 384 + 16) * MiB;
  const ceiling = Math.min(limit, budget);
  if (!Number.isSafeInteger(used) || used < 0 || !(ceiling > 0))
    throw new Error("Decoder memory accounting unavailable");
  if (used + reserve > ceiling) {
    console.warn(
      "ARELVONI_PHOTO_HEADROOM",
      codec,
      Math.ceil(used / MiB),
      Math.floor(ceiling / MiB),
      reserve / MiB,
    );
    throw new Error("Decoder memory headroom insufficient");
  }
}

function readCounter(path: string): number {
  const value = readFileSync(path, "utf8").trim();
  if (value === "max") return Infinity;
  if (!/^\d+$/.test(value)) throw new Error("Invalid memory counter");
  return Number(value);
}

// Use cgroup-wide usage, not only Node RSS: child processes and queued inputs count too.
export function requireDecoderHeadroom(codec: Codec = "heif"): void {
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
  checkHeadroom(used, limit, codec);
}

type Waiter = { grant: () => void };

export function createPhotoAdmission(check: (codec: Codec) => void, waitMs = 30000) {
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

  return async function run<T>(
    work: () => Promise<T>,
    queue = true,
    codec: Codec = "heif",
  ): Promise<T> {
    await acquire(queue);
    try {
      check(codec);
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
// One bounded waiter across both formats. A direct single-output call never queues.
export const withPhotoAdmission = createPhotoAdmission(requireDecoderHeadroom);
